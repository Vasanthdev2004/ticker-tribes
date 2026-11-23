// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console2} from "forge-std/Test.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

import {WhoCastedBadges} from "../src/WhoCastedBadges.sol";
import {MockERC20} from "./mocks/MockERC20.sol";

contract WhoCastedBadgesTest is Test {
    // ─── Actors ───────────────────────────────────────────────────────────────
    address owner = makeAddr("owner");
    uint256 backendSignerPk = 0xBEEF; // known private key for vm.sign
    address backendSigner;
    address player = makeAddr("player");
    address attacker = makeAddr("attacker");
    address potAddr = makeAddr("pot");

    // ─── Contracts ────────────────────────────────────────────────────────────
    MockERC20 usdc;
    WhoCastedBadges badgesImpl;
    WhoCastedBadges badges;

    // ─── Constants ────────────────────────────────────────────────────────────
    uint256 constant MINT_FEE = 0.5e6; // 0.5 USDC
    uint8 constant LEVEL_BRONZE = 1;
    uint8 constant LEVEL_SILVER = 2;
    uint8 constant LEVEL_GOLD = 3;
    uint8 constant LEVEL_PERFECT = 4;
    uint256 constant DAY_ID = 500;

    // ─── Setup ────────────────────────────────────────────────────────────────

    function setUp() public {
        backendSigner = vm.addr(backendSignerPk);

        usdc = new MockERC20("USD Coin", "USDC", 6);

        badgesImpl = new WhoCastedBadges();
        bytes memory initData = abi.encodeCall(
            WhoCastedBadges.initialize,
            (address(usdc), backendSigner, owner)
        );
        badges = WhoCastedBadges(address(new ERC1967Proxy(address(badgesImpl), initData)));

        // Fund player and approve badges contract.
        usdc.mint(player, 10e6);
        vm.prank(player);
        usdc.approve(address(badges), type(uint256).max);

        // Set a level URI.
        vm.prank(owner);
        badges.setLevelURI(LEVEL_BRONZE, "ipfs://QmBronze/");
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Helpers
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * @dev Sign a badge eligibility payload with the test backend signer key.
     */
    function _signBadge(
        uint8 level,
        uint256 dayId,
        address claimant
    ) internal view returns (bytes memory sig) {
        bytes32 structHash = keccak256(abi.encode(address(badges), claimant, level, dayId));
        bytes32 ethHash = MessageHashUtils.toEthSignedMessageHash(structHash);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(backendSignerPk, ethHash);
        sig = abi.encodePacked(r, s, v);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // claimBadge — happy path
    // ─────────────────────────────────────────────────────────────────────────

    function testClaimBadge_validSignature_mints() public {
        bytes memory sig = _signBadge(LEVEL_BRONZE, DAY_ID, player);

        vm.expectEmit(true, true, false, true);
        emit WhoCastedBadges.BadgeMinted(player, LEVEL_BRONZE, 1, DAY_ID);

        vm.prank(player);
        badges.claimBadge(LEVEL_BRONZE, DAY_ID, sig);

        // Player now owns token #1.
        assertEq(badges.ownerOf(1), player);
        // Minted flag set.
        assertTrue(badges.minted(player, LEVEL_BRONZE));
        // Fee deducted.
        assertEq(usdc.balanceOf(player), 10e6 - MINT_FEE);
        // Fee went to owner.
        assertEq(usdc.balanceOf(owner), MINT_FEE);
    }

    function testClaimBadge_allLevels() public {
        for (uint8 lvl = 1; lvl <= 4; lvl++) {
            bytes memory sig = _signBadge(lvl, DAY_ID + lvl, player);
            vm.prank(player);
            badges.claimBadge(lvl, DAY_ID + lvl, sig);
            assertTrue(badges.minted(player, lvl));
        }
        // Player should hold 4 tokens.
        assertEq(badges.balanceOf(player), 4);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // claimBadge — reverts
    // ─────────────────────────────────────────────────────────────────────────

    function testClaimBadge_invalidSignature_reverts() public {
        // Sign with wrong key.
        bytes32 structHash = keccak256(abi.encode(address(badges), player, LEVEL_BRONZE, DAY_ID));
        bytes32 ethHash = MessageHashUtils.toEthSignedMessageHash(structHash);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(0xDEAD, ethHash); // wrong key
        bytes memory badSig = abi.encodePacked(r, s, v);

        vm.prank(player);
        vm.expectRevert(WhoCastedBadges.InvalidSignature.selector);
        badges.claimBadge(LEVEL_BRONZE, DAY_ID, badSig);
    }

    function testClaimBadge_revertsDoubleMint() public {
        bytes memory sig = _signBadge(LEVEL_BRONZE, DAY_ID, player);
        vm.prank(player);
        badges.claimBadge(LEVEL_BRONZE, DAY_ID, sig);

        // Same level again: even with fresh sig, should revert.
        bytes memory sig2 = _signBadge(LEVEL_BRONZE, DAY_ID + 1, player);
        vm.prank(player);
        vm.expectRevert(WhoCastedBadges.AlreadyMinted.selector);
        badges.claimBadge(LEVEL_BRONZE, DAY_ID + 1, sig2);
    }

    function testClaimBadge_invalidLevel_reverts() public {
        bytes memory sig = _signBadge(5, DAY_ID, player); // level 5 is invalid
        vm.prank(player);
        vm.expectRevert(WhoCastedBadges.InvalidLevel.selector);
        badges.claimBadge(5, DAY_ID, sig);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // claimBadge — fee variants
    // ─────────────────────────────────────────────────────────────────────────

    function testClaimBadge_paysFee() public {
        bytes memory sig = _signBadge(LEVEL_BRONZE, DAY_ID, player);

        uint256 playerBefore = usdc.balanceOf(player);
        uint256 ownerBefore = usdc.balanceOf(owner);

        vm.prank(player);
        badges.claimBadge(LEVEL_BRONZE, DAY_ID, sig);

        assertEq(usdc.balanceOf(player), playerBefore - MINT_FEE);
        assertEq(usdc.balanceOf(owner), ownerBefore + MINT_FEE);
    }

    function testClaimBadge_zeroFee_noTransfer() public {
        vm.prank(owner);
        badges.setMintFee(0);

        bytes memory sig = _signBadge(LEVEL_BRONZE, DAY_ID, player);
        uint256 playerBefore = usdc.balanceOf(player);

        vm.prank(player);
        badges.claimBadge(LEVEL_BRONZE, DAY_ID, sig);

        // No USDC moved.
        assertEq(usdc.balanceOf(player), playerBefore);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // tokenURI
    // ─────────────────────────────────────────────────────────────────────────

    function testTokenURI_returnsCorrectURI() public {
        bytes memory sig = _signBadge(LEVEL_BRONZE, DAY_ID, player);
        vm.prank(player);
        badges.claimBadge(LEVEL_BRONZE, DAY_ID, sig);

        // tokenId = 1, level = BRONZE, levelURI = "ipfs://QmBronze/"
        string memory uri = badges.tokenURI(1);
        assertEq(uri, "ipfs://QmBronze/1");
    }

    function testTokenURI_revertsForNonExistentToken() public {
        vm.expectRevert();
        badges.tokenURI(999);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Admin — setPot
    // ─────────────────────────────────────────────────────────────────────────

    function testSetPot_onlyOnce() public {
        vm.prank(owner);
        badges.setPot(potAddr);
        assertEq(badges.pot(), potAddr);

        vm.prank(owner);
        vm.expectRevert(WhoCastedBadges.PotAlreadySet.selector);
        badges.setPot(makeAddr("other"));
    }

    function testSetPot_onlyOwner() public {
        vm.prank(attacker);
        vm.expectRevert();
        badges.setPot(potAddr);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Admin — setLevelURI
    // ─────────────────────────────────────────────────────────────────────────

    function testSetLevelURI_onlyOwner() public {
        vm.prank(attacker);
        vm.expectRevert();
        badges.setLevelURI(LEVEL_BRONZE, "ipfs://hack/");
    }

    function testSetLevelURI_invalidLevel() public {
        vm.prank(owner);
        vm.expectRevert(WhoCastedBadges.InvalidLevel.selector);
        badges.setLevelURI(0, "ipfs://bad/");
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Admin — setBackendSigner
    // ─────────────────────────────────────────────────────────────────────────

    function testSetBackendSigner() public {
        address newSigner = makeAddr("newSigner");
        vm.prank(owner);
        badges.setBackendSigner(newSigner);
        assertEq(badges.backendSigner(), newSigner);
    }

    function testSetBackendSigner_onlyOwner() public {
        vm.prank(attacker);
        vm.expectRevert();
        badges.setBackendSigner(attacker);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Admin — setMintFee
    // ─────────────────────────────────────────────────────────────────────────

    function testSetMintFee() public {
        vm.prank(owner);
        badges.setMintFee(1e6);
        assertEq(badges.mintFee(), 1e6);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Fuzz
    // ─────────────────────────────────────────────────────────────────────────

    function testFuzz_claimBadge_validSignatureAllLevels(uint8 level) public {
        vm.assume(level >= 1 && level <= 4);

        bytes memory sig = _signBadge(level, DAY_ID, player);
        vm.prank(player);
        badges.claimBadge(level, DAY_ID, sig);

        assertTrue(badges.minted(player, level));
    }
}
