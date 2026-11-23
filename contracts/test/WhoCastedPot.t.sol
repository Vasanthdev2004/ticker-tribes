// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console2} from "forge-std/Test.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

import {WhoCastedPot} from "../src/WhoCastedPot.sol";
import {WhoCastedBadges} from "../src/WhoCastedBadges.sol";
import {MockERC20} from "./mocks/MockERC20.sol";

contract WhoCastedPotTest is Test {
    // ─── Actors ───────────────────────────────────────────────────────────────
    address owner = makeAddr("owner");
    address backendSigner = makeAddr("backendSigner");
    address player1 = makeAddr("player1");
    address player2 = makeAddr("player2");
    address player3 = makeAddr("player3");
    address attacker = makeAddr("attacker");

    // ─── Contracts ────────────────────────────────────────────────────────────
    MockERC20 usdc;
    WhoCastedBadges badgesImpl;
    WhoCastedBadges badges;
    WhoCastedPot potImpl;
    WhoCastedPot pot;

    // ─── Constants ────────────────────────────────────────────────────────────
    uint256 constant ENTRY_PRICE = 1e6; // 1 USDC
    uint256 constant DAILY_CAP = 5000e6; // 5,000 USDC
    uint256 constant DAY_ID = 1000;

    // ─── Setup ────────────────────────────────────────────────────────────────

    function setUp() public {
        usdc = new MockERC20("USD Coin", "USDC", 6);

        // Deploy badges (proxy).
        badgesImpl = new WhoCastedBadges();
        bytes memory badgesInit = abi.encodeCall(
            WhoCastedBadges.initialize,
            (address(usdc), backendSigner, owner)
        );
        badges = WhoCastedBadges(address(new ERC1967Proxy(address(badgesImpl), badgesInit)));

        // Deploy pot (proxy).
        potImpl = new WhoCastedPot();
        bytes memory potInit = abi.encodeCall(
            WhoCastedPot.initialize,
            (address(usdc), address(badges), backendSigner, owner)
        );
        pot = WhoCastedPot(address(new ERC1967Proxy(address(potImpl), potInit)));

        // Fund players with USDC and approve pot.
        usdc.mint(player1, 100e6);
        usdc.mint(player2, 100e6);
        usdc.mint(player3, 100e6);
        usdc.mint(attacker, 100e6);

        vm.prank(player1);
        usdc.approve(address(pot), type(uint256).max);
        vm.prank(player2);
        usdc.approve(address(pot), type(uint256).max);
        vm.prank(player3);
        usdc.approve(address(pot), type(uint256).max);
        vm.prank(attacker);
        usdc.approve(address(pot), type(uint256).max);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // enterRound — happy path
    // ─────────────────────────────────────────────────────────────────────────

    function testEnterRound_happyPath() public {
        uint256 beforeBalance = usdc.balanceOf(address(pot));

        vm.expectEmit(true, true, false, true);
        emit WhoCastedPot.RoundEntered(DAY_ID, player1, ENTRY_PRICE);

        vm.prank(player1);
        pot.enterRound(DAY_ID);

        // USDC pulled from player.
        assertEq(usdc.balanceOf(player1), 100e6 - ENTRY_PRICE);
        // USDC deposited in pot.
        assertEq(usdc.balanceOf(address(pot)), beforeBalance + ENTRY_PRICE);
        // Entered flag set.
        assertTrue(pot.entered(DAY_ID, player1));
        // dayTotal updated.
        assertEq(pot.dayTotal(DAY_ID), ENTRY_PRICE);
    }

    function testEnterRound_multiplePlayers() public {
        vm.prank(player1);
        pot.enterRound(DAY_ID);
        vm.prank(player2);
        pot.enterRound(DAY_ID);

        assertEq(pot.dayTotal(DAY_ID), ENTRY_PRICE * 2);
        assertTrue(pot.entered(DAY_ID, player2));
    }

    // ─────────────────────────────────────────────────────────────────────────
    // enterRound — reverts
    // ─────────────────────────────────────────────────────────────────────────

    function testEnterRound_revertsDoubleEntry() public {
        vm.startPrank(player1);
        pot.enterRound(DAY_ID);

        vm.expectRevert(WhoCastedPot.AlreadyEntered.selector);
        pot.enterRound(DAY_ID);
        vm.stopPrank();
    }

    function testEnterRound_revertsWhenCapReached() public {
        // Set a tiny daily cap.
        vm.prank(owner);
        pot.setDailyCap(ENTRY_PRICE); // cap = 1 USDC

        // player1 fills the cap.
        vm.prank(player1);
        pot.enterRound(DAY_ID);

        // player2 should be blocked.
        vm.prank(player2);
        vm.expectRevert(WhoCastedPot.DailyCapExceeded.selector);
        pot.enterRound(DAY_ID);
    }

    function testEnterRound_revertsWhenPaused() public {
        vm.prank(owner);
        pot.pause();

        vm.prank(player1);
        vm.expectRevert();
        pot.enterRound(DAY_ID);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // distributePot
    // ─────────────────────────────────────────────────────────────────────────

    function testDistributePot_onlyBackendSigner() public {
        // Fill pot first.
        vm.prank(player1);
        pot.enterRound(DAY_ID);

        bytes32 root = keccak256("some_root");

        // Attacker should fail.
        vm.prank(attacker);
        vm.expectRevert(WhoCastedPot.NotBackendSigner.selector);
        pot.distributePot(DAY_ID, root);

        // Backend signer succeeds.
        vm.expectEmit(true, false, false, true);
        emit WhoCastedPot.PotDistributed(DAY_ID, root, ENTRY_PRICE);

        vm.prank(backendSigner);
        pot.distributePot(DAY_ID, root);

        assertEq(pot.dayMerkleRoot(DAY_ID), root);
    }

    function testDistributePot_revertsIfAlreadySet() public {
        bytes32 root = keccak256("root");

        vm.prank(backendSigner);
        pot.distributePot(DAY_ID, root);

        vm.prank(backendSigner);
        vm.expectRevert(WhoCastedPot.MerkleRootAlreadySet.selector);
        pot.distributePot(DAY_ID, root);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // claimWinnings
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * @dev Helper: build a two-leaf Merkle tree for player1 and player2,
     *      return (root, proof for player1).
     *
     * Leaf encoding: keccak256(abi.encodePacked(address, amount))
     * Tree: root = keccak256(sort(leaf0, leaf1))
     */
    function _buildMerkleRoot(
        address winner1,
        uint256 amount1,
        address winner2,
        uint256 amount2
    ) internal pure returns (bytes32 root, bytes32[] memory proof1, bytes32[] memory proof2) {
        bytes32 leaf1 = keccak256(abi.encodePacked(winner1, amount1));
        bytes32 leaf2 = keccak256(abi.encodePacked(winner2, amount2));

        // Canonical sort for Merkle tree.
        bytes32 left;
        bytes32 right;
        if (leaf1 <= leaf2) {
            left = leaf1;
            right = leaf2;
        } else {
            left = leaf2;
            right = leaf1;
        }
        root = keccak256(abi.encodePacked(left, right));

        proof1 = new bytes32[](1);
        proof1[0] = leaf2; // sibling is leaf2

        proof2 = new bytes32[](1);
        proof2[0] = leaf1; // sibling is leaf1
    }

    function testClaimWinnings_validProof() public {
        // Two players enter.
        vm.prank(player1);
        pot.enterRound(DAY_ID);
        vm.prank(player2);
        pot.enterRound(DAY_ID);

        uint256 winAmount1 = 1.2e6; // player1 wins 1.2 USDC
        uint256 winAmount2 = 0.7e6; // player2 wins 0.7 USDC (rest is house cut)

        (bytes32 root, bytes32[] memory proof1,) = _buildMerkleRoot(
            player1, winAmount1, player2, winAmount2
        );

        // Commit root.
        vm.prank(backendSigner);
        pot.distributePot(DAY_ID, root);

        uint256 beforeBalance = usdc.balanceOf(player1);

        vm.expectEmit(true, true, false, true);
        emit WhoCastedPot.WinningsClaimed(DAY_ID, player1, winAmount1);

        vm.prank(player1);
        pot.claimWinnings(DAY_ID, winAmount1, proof1);

        assertEq(usdc.balanceOf(player1), beforeBalance + winAmount1);
        assertTrue(pot.claimed(DAY_ID, player1));

        // Pot still has funds for player2 and house.
        assertTrue(usdc.balanceOf(address(pot)) >= winAmount2);
    }

    function testClaimWinnings_revertsBadProof() public {
        vm.prank(player1);
        pot.enterRound(DAY_ID);

        bytes32 root = keccak256(abi.encodePacked(player1, uint256(1e6)));
        vm.prank(backendSigner);
        pot.distributePot(DAY_ID, root);

        // Wrong amount in proof → invalid.
        bytes32[] memory fakeProof = new bytes32[](0);
        vm.prank(player1);
        vm.expectRevert(WhoCastedPot.InvalidMerkleProof.selector);
        pot.claimWinnings(DAY_ID, 2e6, fakeProof); // wrong amount
    }

    function testClaimWinnings_revertsDoubleClaim() public {
        vm.prank(player1);
        pot.enterRound(DAY_ID);

        uint256 amount = ENTRY_PRICE;
        // Single-leaf tree: root = leaf.
        bytes32 leaf = keccak256(abi.encodePacked(player1, amount));
        bytes32[] memory proof = new bytes32[](0);

        vm.prank(backendSigner);
        pot.distributePot(DAY_ID, leaf);

        vm.prank(player1);
        pot.claimWinnings(DAY_ID, amount, proof);

        vm.prank(player1);
        vm.expectRevert(WhoCastedPot.AlreadyClaimed.selector);
        pot.claimWinnings(DAY_ID, amount, proof);
    }

    function testClaimWinnings_revertsNoRoot() public {
        bytes32[] memory proof = new bytes32[](0);
        vm.prank(player1);
        vm.expectRevert(WhoCastedPot.MerkleRootNotSet.selector);
        pot.claimWinnings(DAY_ID, 1e6, proof);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // withdrawHouse
    // ─────────────────────────────────────────────────────────────────────────

    function testWithdrawHouse_onlyOwner() public {
        vm.prank(player1);
        pot.enterRound(DAY_ID);

        uint256 houseBalance = usdc.balanceOf(address(pot));
        address treasury = makeAddr("treasury");

        // Non-owner fails.
        vm.prank(attacker);
        vm.expectRevert();
        pot.withdrawHouse(treasury, houseBalance);

        // Owner succeeds.
        vm.expectEmit(true, false, false, true);
        emit WhoCastedPot.HouseWithdrawn(treasury, houseBalance);

        vm.prank(owner);
        pot.withdrawHouse(treasury, houseBalance);

        assertEq(usdc.balanceOf(treasury), houseBalance);
        assertEq(usdc.balanceOf(address(pot)), 0);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Admin setters
    // ─────────────────────────────────────────────────────────────────────────

    function testSetEntryPrice_capped() public {
        vm.startPrank(owner);
        pot.setEntryPrice(5e6);
        assertEq(pot.entryPrice(), 5e6);

        vm.expectRevert(WhoCastedPot.EntryPriceTooHigh.selector);
        pot.setEntryPrice(11e6);
        vm.stopPrank();
    }

    function testSetDailyCap() public {
        vm.prank(owner);
        pot.setDailyCap(10_000e6);
        assertEq(pot.dailyCap(), 10_000e6);
    }

    function testSetBackendSigner() public {
        address newSigner = makeAddr("newSigner");
        vm.prank(owner);
        pot.setBackendSigner(newSigner);
        assertEq(pot.backendSigner(), newSigner);
    }

    function testPauseUnpause() public {
        vm.prank(owner);
        pot.pause();
        assertTrue(pot.paused());

        vm.prank(owner);
        pot.unpause();
        assertFalse(pot.paused());
    }

    // ─────────────────────────────────────────────────────────────────────────
    // UUPS upgrade — only owner
    // ─────────────────────────────────────────────────────────────────────────

    function testUpgrade_onlyOwner() public {
        // Deploy a new implementation (same contract is fine for testing upgrade auth).
        WhoCastedPot potV2Impl = new WhoCastedPot();

        // Non-owner cannot upgrade.
        vm.prank(attacker);
        vm.expectRevert();
        pot.upgradeToAndCall(address(potV2Impl), "");

        // Owner can upgrade.
        vm.prank(owner);
        pot.upgradeToAndCall(address(potV2Impl), "");

        // State is preserved after upgrade.
        assertEq(pot.entryPrice(), ENTRY_PRICE);
        assertEq(pot.dailyCap(), DAILY_CAP);
        assertEq(pot.backendSigner(), backendSigner);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Fuzz tests
    // ─────────────────────────────────────────────────────────────────────────

    function testFuzz_enterRound_differentDays(uint256 dayId) public {
        vm.assume(dayId < type(uint128).max); // keep reasonable
        vm.prank(player1);
        pot.enterRound(dayId);
        assertTrue(pot.entered(dayId, player1));
        assertEq(pot.dayTotal(dayId), ENTRY_PRICE);
    }
}
