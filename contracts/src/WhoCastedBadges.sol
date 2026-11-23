// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721Upgradeable} from "@openzeppelin/contracts-upgradeable/token/ERC721/ERC721Upgradeable.sol";
import {OwnableUpgradeable} from "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/**
 * @title WhoCastedBadges
 * @notice ERC-721 streak badge NFTs for the WhoCasted? game.
 *
 *         Streak levels:
 *           1 = Bronze  (3-day streak)
 *           2 = Silver  (7-day streak)
 *           3 = Gold    (30-day streak)
 *           4 = Perfect (10/10 score in a round)
 *
 *         Each wallet can hold at most one badge per level. Minting requires
 *         a backend signature proving eligibility, plus an optional USDC fee.
 *
 * @dev Not UUPS-upgraded (separate, simpler contract). Owner can replace
 *      the whole contract and update the `pot` pointer on WhoCastedPot.
 */
contract WhoCastedBadges is
    Initializable,
    ERC721Upgradeable,
    OwnableUpgradeable,
    ReentrancyGuardUpgradeable
{
    using Strings for uint256;
    using SafeERC20 for IERC20;

    // ─────────────────────────────────────────────────────────────────────────
    // State
    // ─────────────────────────────────────────────────────────────────────────

    /// @notice WhoCastedPot contract address (set once after pot is deployed).
    address public pot;

    /// @notice Hot wallet that signs badge eligibility proofs.
    address public backendSigner;

    /// @notice Optional USDC fee to mint a badge (default 0.5 USDC = 0.5e6).
    uint256 public mintFee;

    /// @notice USDC token contract.
    IERC20 public usdc;

    /// @notice wallet → level → has a badge at this level been minted?
    mapping(address => mapping(uint8 => bool)) public minted;

    /// @notice level (1-4) → base URI prefix for that badge type.
    mapping(uint8 => string) public levelURI;

    /// @notice tokenId → badge level (1-4).
    mapping(uint256 => uint8) private _tokenLevel;

    /// @notice Auto-incrementing token ID counter (starts at 1 after first mint).
    uint256 private _tokenIdCounter;

    // ─────────────────────────────────────────────────────────────────────────
    // Events
    // ─────────────────────────────────────────────────────────────────────────

    event BadgeMinted(address indexed player, uint8 indexed level, uint256 tokenId, uint256 dayId);
    event PotUpdated(address indexed oldPot, address indexed newPot);
    event MintFeeUpdated(uint256 oldFee, uint256 newFee);
    event LevelURIUpdated(uint8 indexed level, string uri);
    event BackendSignerUpdated(address indexed oldSigner, address indexed newSigner);

    // ─────────────────────────────────────────────────────────────────────────
    // Errors
    // ─────────────────────────────────────────────────────────────────────────

    error InvalidLevel();
    error AlreadyMinted();
    error InvalidSignature();
    error PotAlreadySet();
    error ZeroAddress();

    // ─────────────────────────────────────────────────────────────────────────
    // Initializer
    // ─────────────────────────────────────────────────────────────────────────

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /**
     * @notice Initialise the contract.
     * @param _usdc           USDC token address.
     * @param _backendSigner  Hot wallet that signs badge eligibility proofs.
     * @param _owner          Protocol owner (multisig).
     */
    function initialize(
        address _usdc,
        address _backendSigner,
        address _owner
    ) external initializer {
        if (_usdc == address(0) || _backendSigner == address(0) || _owner == address(0)) {
            revert ZeroAddress();
        }
        __ERC721_init("WhoCasted Badges", "WCB");
        __Ownable_init(_owner);
        __ReentrancyGuard_init();

        usdc = IERC20(_usdc);
        backendSigner = _backendSigner;
        mintFee = 0.5e6; // 0.5 USDC default
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Badge minting
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * @notice Claim a streak badge.
     *
     * @param level      Badge level: 1=Bronze, 2=Silver, 3=Gold, 4=Perfect.
     * @param dayId      The game day on which the streak/score was achieved.
     * @param signature  ECDSA signature from backendSigner over the EIP-191
     *                   hash of keccak256(abi.encode(address(this), msg.sender, level, dayId)).
     */
    function claimBadge(
        uint8 level,
        uint256 dayId,
        bytes calldata signature
    ) external nonReentrant {
        if (level < 1 || level > 4) revert InvalidLevel();
        if (minted[msg.sender][level]) revert AlreadyMinted();

        // Verify backend signature.
        bytes32 structHash = keccak256(abi.encode(address(this), msg.sender, level, dayId));
        bytes32 ethHash = MessageHashUtils.toEthSignedMessageHash(structHash);
        address recovered = ECDSA.recover(ethHash, signature);
        if (recovered != backendSigner) revert InvalidSignature();

        // Optional mint fee — sent directly to the owner (treasury/multisig).
        if (mintFee > 0) {
            usdc.safeTransferFrom(msg.sender, owner(), mintFee);
        }

        // Mark minted before external call (reentrancy safety, CEI pattern).
        minted[msg.sender][level] = true;

        uint256 tokenId = ++_tokenIdCounter;
        _tokenLevel[tokenId] = level;
        _safeMint(msg.sender, tokenId);

        emit BadgeMinted(msg.sender, level, tokenId, dayId);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // ERC-721 overrides
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * @notice Returns the token URI for a given token.
     *         Format: `<levelURI[level]><tokenId>`.
     *         The frontend / CDN serves metadata JSON at this path.
     */
    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        uint8 lvl = _tokenLevel[tokenId];
        return string.concat(levelURI[lvl], tokenId.toString());
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Owner functions
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * @notice Set the WhoCastedPot address. Can only be called once.
     */
    function setPot(address _pot) external onlyOwner {
        if (_pot == address(0)) revert ZeroAddress();
        if (pot != address(0)) revert PotAlreadySet();
        emit PotUpdated(pot, _pot);
        pot = _pot;
    }

    /**
     * @notice Update the base URI for a badge level.
     * @param level  Badge level (1-4).
     * @param uri    Base URI string (e.g. "ipfs://Qm.../bronze/").
     */
    function setLevelURI(uint8 level, string calldata uri) external onlyOwner {
        if (level < 1 || level > 4) revert InvalidLevel();
        levelURI[level] = uri;
        emit LevelURIUpdated(level, uri);
    }

    /**
     * @notice Update the USDC mint fee.
     * @param _fee  Fee in USDC (6 decimals). Set to 0 to disable fee.
     */
    function setMintFee(uint256 _fee) external onlyOwner {
        emit MintFeeUpdated(mintFee, _fee);
        mintFee = _fee;
    }

    /**
     * @notice Replace the backend signer.
     */
    function setBackendSigner(address _signer) external onlyOwner {
        if (_signer == address(0)) revert ZeroAddress();
        emit BackendSignerUpdated(backendSigner, _signer);
        backendSigner = _signer;
    }
}
