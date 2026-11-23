// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {Ownable2StepUpgradeable} from "@openzeppelin/contracts-upgradeable/access/Ownable2StepUpgradeable.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

import {WhoCastedBadges} from "./WhoCastedBadges.sol";

/**
 * @title WhoCastedPot
 * @notice Daily USDC prize pot for the WhoCasted? social guessing game.
 *         Players enter a daily round by paying the entry fee in USDC.
 *         A backend signer commits a Merkle root of winners at midnight UTC,
 *         after which winners can claim their share trustlessly.
 *
 * @dev UUPS upgradeable (ERC-1967). Ownership is via Ownable2Step so that
 *      ownership transfers require an explicit acceptance step, protecting
 *      against fat-finger transfers.
 *
 *      ERC-8021 Builder Code: WhoCasted? appends a Builder Code suffix to
 *      `enterRound` calldata on the client side for onchain attribution.
 *      The contract intentionally ignores trailing calldata — Solidity
 *      discards any bytes beyond the ABI-decoded parameters, so no
 *      on-contract parsing is required.
 */
contract WhoCastedPot is
    UUPSUpgradeable,
    Ownable2StepUpgradeable,
    PausableUpgradeable,
    ReentrancyGuardUpgradeable
{
    using SafeERC20 for IERC20;
    // ─────────────────────────────────────────────────────────────────────────
    // State
    // ─────────────────────────────────────────────────────────────────────────

    /// @notice USDC token contract (Base mainnet: 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913)
    IERC20 public usdc;

    /// @notice Streak badge NFT contract.
    WhoCastedBadges public badges;

    /// @notice Hot wallet that posts Merkle roots and distributes the pot.
    address public backendSigner;

    /// @notice Cost to enter a daily round, in USDC (6-decimal). Default: 1e6 = 1 USDC.
    uint256 public entryPrice;

    /// @notice Maximum total USDC that can be collected in a single day.
    uint256 public dailyCap;

    /// @notice Maximum allowed entry price (10 USDC).
    uint256 public constant MAX_ENTRY_PRICE = 10e6;

    /// @notice dayId → player address → has the player entered for that day?
    mapping(uint256 => mapping(address => bool)) public entered;

    /// @notice dayId → total USDC collected for that day.
    mapping(uint256 => uint256) public dayTotal;

    /// @notice dayId → Merkle root committed by the backend signer after distribution.
    mapping(uint256 => bytes32) public dayMerkleRoot;

    /// @notice dayId → player address → has the player already claimed winnings?
    mapping(uint256 => mapping(address => bool)) public claimed;

    // ─────────────────────────────────────────────────────────────────────────
    // Events
    // ─────────────────────────────────────────────────────────────────────────

    event RoundEntered(uint256 indexed dayId, address indexed player, uint256 amount);
    event PotDistributed(uint256 indexed dayId, bytes32 merkleRoot, uint256 totalAmount);
    event WinningsClaimed(uint256 indexed dayId, address indexed player, uint256 amount);
    event HouseWithdrawn(address indexed to, uint256 amount);
    event BackendSignerUpdated(address indexed oldSigner, address indexed newSigner);
    event EntryPriceUpdated(uint256 oldPrice, uint256 newPrice);
    event DailyCapUpdated(uint256 oldCap, uint256 newCap);

    // ─────────────────────────────────────────────────────────────────────────
    // Errors
    // ─────────────────────────────────────────────────────────────────────────

    error AlreadyEntered();
    error DailyCapExceeded();
    error NotBackendSigner();
    error MerkleRootAlreadySet();
    error MerkleRootNotSet();
    error AlreadyClaimed();
    error InvalidMerkleProof();
    error EntryPriceTooHigh();
    error ZeroAddress();

    // ─────────────────────────────────────────────────────────────────────────
    // Initializer
    // ─────────────────────────────────────────────────────────────────────────

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /**
     * @notice Initialise the proxy. Called once by the deployment script.
     * @param _usdc           USDC token address.
     * @param _badges         WhoCastedBadges contract address.
     * @param _backendSigner  Hot wallet that commits daily Merkle roots.
     * @param _owner          Multisig / EOA that owns protocol settings.
     */
    function initialize(
        address _usdc,
        address _badges,
        address _backendSigner,
        address _owner
    ) external initializer {
        if (_usdc == address(0) || _badges == address(0) || _backendSigner == address(0) || _owner == address(0)) {
            revert ZeroAddress();
        }
        __UUPSUpgradeable_init();
        __Ownable_init(_owner);
        __Pausable_init();
        __ReentrancyGuard_init();

        usdc = IERC20(_usdc);
        badges = WhoCastedBadges(_badges);
        backendSigner = _backendSigner;
        entryPrice = 1e6; // 1 USDC
        dailyCap = 5000e6; // 5,000 USDC
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Core game functions
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * @notice Pay the entry fee and register for a daily round.
     *
     * @dev ERC-8021 Builder Code note: WhoCasted? appends a Builder Code
     *      suffix to the calldata of this function on the client side for
     *      onchain attribution. Solidity ignores any bytes beyond the ABI-
     *      decoded `dayId` parameter, so no special handling is needed here.
     *
     * @param dayId  Numeric day identifier (e.g. days since Unix epoch / 86400).
     */
    function enterRound(uint256 dayId) external nonReentrant whenNotPaused {
        if (entered[dayId][msg.sender]) revert AlreadyEntered();
        if (dayTotal[dayId] + entryPrice > dailyCap) revert DailyCapExceeded();

        entered[dayId][msg.sender] = true;
        dayTotal[dayId] += entryPrice;

        // Pull USDC from the player; requires prior approval.
        usdc.safeTransferFrom(msg.sender, address(this), entryPrice);

        emit RoundEntered(dayId, msg.sender, entryPrice);
    }

    /**
     * @notice Commit the Merkle root of winner allocations for a given day.
     *         Called by the backend signer at midnight UTC after scoring is final.
     *         One-shot per day — the root cannot be overwritten once set.
     *
     * @param dayId       Day to finalise.
     * @param merkleRoot  Root of the tree where each leaf is
     *                    keccak256(abi.encodePacked(winnerAddress, amount)).
     */
    function distributePot(uint256 dayId, bytes32 merkleRoot) external {
        if (msg.sender != backendSigner) revert NotBackendSigner();
        if (dayMerkleRoot[dayId] != bytes32(0)) revert MerkleRootAlreadySet();

        dayMerkleRoot[dayId] = merkleRoot;

        emit PotDistributed(dayId, merkleRoot, dayTotal[dayId]);
    }

    /**
     * @notice Trustlessly claim USDC winnings for a given day using a Merkle proof.
     *
     * @param dayId   Day for which winnings are claimed.
     * @param amount  USDC amount allocated to msg.sender (must match the leaf).
     * @param proof   Merkle inclusion proof.
     */
    function claimWinnings(
        uint256 dayId,
        uint256 amount,
        bytes32[] calldata proof
    ) external nonReentrant whenNotPaused {
        if (dayMerkleRoot[dayId] == bytes32(0)) revert MerkleRootNotSet();
        if (claimed[dayId][msg.sender]) revert AlreadyClaimed();

        bytes32 leaf = keccak256(abi.encodePacked(msg.sender, amount));
        if (!MerkleProof.verify(proof, dayMerkleRoot[dayId], leaf)) revert InvalidMerkleProof();

        claimed[dayId][msg.sender] = true;
        usdc.safeTransfer(msg.sender, amount);

        emit WinningsClaimed(dayId, msg.sender, amount);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Owner functions
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * @notice Withdraw USDC held by the contract (the 5% house cut).
     * @param to      Recipient address.
     * @param amount  Amount of USDC to withdraw.
     */
    function withdrawHouse(address to, uint256 amount) external onlyOwner {
        if (to == address(0)) revert ZeroAddress();
        usdc.safeTransfer(to, amount);
        emit HouseWithdrawn(to, amount);
    }

    /**
     * @notice Replace the backend signer hot wallet.
     */
    function setBackendSigner(address _signer) external onlyOwner {
        if (_signer == address(0)) revert ZeroAddress();
        emit BackendSignerUpdated(backendSigner, _signer);
        backendSigner = _signer;
    }

    /**
     * @notice Update the round entry price.
     * @dev Capped at MAX_ENTRY_PRICE (10 USDC) to protect players.
     */
    function setEntryPrice(uint256 _price) external onlyOwner {
        if (_price > MAX_ENTRY_PRICE) revert EntryPriceTooHigh();
        emit EntryPriceUpdated(entryPrice, _price);
        entryPrice = _price;
    }

    /**
     * @notice Update the daily USDC collection cap.
     */
    function setDailyCap(uint256 _cap) external onlyOwner {
        emit DailyCapUpdated(dailyCap, _cap);
        dailyCap = _cap;
    }

    /**
     * @notice Pause the contract — disables enterRound and claimWinnings.
     */
    function pause() external onlyOwner {
        _pause();
    }

    /**
     * @notice Unpause the contract.
     */
    function unpause() external onlyOwner {
        _unpause();
    }

    // ─────────────────────────────────────────────────────────────────────────
    // UUPS upgrade authorisation
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * @dev Only the owner may authorise an upgrade. A 48-hour timelock should
     *      be enforced off-chain (multisig) per PRD §11 security model.
     */
    function _authorizeUpgrade(address) internal override onlyOwner {}
}
