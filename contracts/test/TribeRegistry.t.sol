// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

import {TribeRegistry} from "../src/TribeRegistry.sol";
import {MockB20Stock} from "./mocks/MockB20Stock.sol";
import {MockPriceFeed} from "./mocks/MockPriceFeed.sol";

contract TribeRegistryTest is Test {
    TribeRegistry reg;
    MockB20Stock nvda;
    MockB20Stock tsla;
    MockPriceFeed nvdaFeed;
    MockPriceFeed tslaFeed;

    address owner = makeAddr("owner");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address carol = makeAddr("carol");

    uint16 constant NVDA = 1;
    uint16 constant TSLA = 2;

    // 1 share = 1e8 raw (8 decimals, like the Coinbase stock tokens). Prices use 8 decimals.
    uint256 constant SHARE = 1e8;

    event Enlisted(
        address indexed account,
        uint16 indexed tribeId,
        address indexed referrer,
        uint256 rawBalance,
        uint256 valueUsdMicros
    );
    event Defected(
        address indexed account,
        uint16 indexed fromTribeId,
        uint16 indexed toTribeId,
        uint256 rawBalance,
        uint256 valueUsdMicros
    );
    event Left(address indexed account, uint16 indexed tribeId);

    function setUp() public {
        vm.warp(1_800_000_000);
        reg = new TribeRegistry(owner);
        nvda = new MockB20Stock(8);
        tsla = new MockB20Stock(8);
        nvdaFeed = new MockPriceFeed(8, 100e8); // $100
        tslaFeed = new MockPriceFeed(8, 400e8); // $400
        vm.startPrank(owner);
        reg.addTribe("NVDA", address(nvda), address(nvdaFeed));
        reg.addTribe("TSLA", address(tsla), address(tslaFeed));
        vm.stopPrank();
    }

    /// Gives `who` exactly `usd` dollars of NVDA at $100.
    function _giveNvdaUsd(address who, uint256 usd) internal {
        nvda.setBalance(who, (usd * SHARE) / 100);
    }

    // ─── Setup and owner ──────────────────────────────────────────────────────

    function test_addTribe_storesTribe() public view {
        TribeRegistry.Tribe memory t = reg.tribe(NVDA);
        assertEq(t.token, address(nvda));
        assertEq(t.feed, address(nvdaFeed));
        assertEq(t.tokenDecimals, 8);
        assertEq(t.feedDecimals, 8);
        assertTrue(t.open);
        assertEq(t.ticker, bytes8("NVDA"));
        assertEq(reg.tribeCount(), 2);
        assertEq(reg.tribeOfToken(address(tsla)), TSLA);
    }

    function test_addTribe_onlyOwner() public {
        MockB20Stock x = new MockB20Stock(8);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        reg.addTribe("X", address(x), address(nvdaFeed));
    }

    function test_addTribe_rejectsDuplicateToken() public {
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(TribeRegistry.TokenAlreadyAdded.selector, address(nvda)));
        reg.addTribe("NVDA2", address(nvda), address(nvdaFeed));
    }

    function test_addTribe_rejectsZeroAddress() public {
        MockB20Stock x = new MockB20Stock(8);
        vm.startPrank(owner);
        vm.expectRevert(TribeRegistry.ZeroAddress.selector);
        reg.addTribe("X", address(0), address(nvdaFeed));
        vm.expectRevert(TribeRegistry.ZeroAddress.selector);
        reg.addTribe("X", address(x), address(0));
        vm.stopPrank();
    }

    function test_setMinUsd_boundsAndOwner() public {
        vm.startPrank(owner);
        reg.setMinUsdMicros(5e6);
        assertEq(reg.minUsdMicros(), 5e6);
        vm.expectRevert(abi.encodeWithSelector(TribeRegistry.OutOfRange.selector, 0));
        reg.setMinUsdMicros(0);
        vm.expectRevert(abi.encodeWithSelector(TribeRegistry.OutOfRange.selector, 1_000e6 + 1));
        reg.setMinUsdMicros(1_000e6 + 1);
        vm.stopPrank();
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        reg.setMinUsdMicros(2e6);
    }

    function test_setMaxPriceAge_bounds() public {
        vm.startPrank(owner);
        reg.setMaxPriceAge(2 days);
        assertEq(reg.maxPriceAge(), 2 days);
        vm.expectRevert(abi.encodeWithSelector(TribeRegistry.OutOfRange.selector, 59 minutes));
        reg.setMaxPriceAge(59 minutes);
        vm.expectRevert(abi.encodeWithSelector(TribeRegistry.OutOfRange.selector, 31 days));
        reg.setMaxPriceAge(31 days);
        vm.stopPrank();
    }

    function test_ownershipIsTwoStep() public {
        vm.prank(owner);
        reg.transferOwnership(alice);
        assertEq(reg.owner(), owner);
        vm.prank(alice);
        reg.acceptOwnership();
        assertEq(reg.owner(), alice);
    }

    // ─── Enlisting ────────────────────────────────────────────────────────────

    function test_enlist_recordsMemberAndEmits() public {
        _giveNvdaUsd(alice, 5);
        vm.expectEmit(address(reg));
        emit Enlisted(alice, NVDA, address(0), 5 * SHARE / 100, 5e6);
        vm.prank(alice);
        reg.enlist(NVDA, address(0));

        TribeRegistry.Member memory m = reg.memberOf(alice);
        assertEq(m.tribeId, NVDA);
        assertEq(m.enlistedAt, block.timestamp);
        assertEq(m.firstEnlistedAt, block.timestamp);
        assertEq(reg.tribe(NVDA).members, 1);
        assertTrue(reg.isActive(alice));
    }

    function test_enlist_exactlyOneDollarPasses() public {
        _giveNvdaUsd(alice, 1);
        vm.prank(alice);
        reg.enlist(NVDA, address(0));
        assertEq(reg.memberOf(alice).tribeId, NVDA);
    }

    function test_enlist_belowMinimumReverts() public {
        nvda.setBalance(alice, SHARE / 100 - 1); // just under $1
        (, uint256 value) = reg.holdingOf(alice, NVDA);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(TribeRegistry.HoldingTooSmall.selector, value, 1e6));
        reg.enlist(NVDA, address(0));
    }

    function test_enlist_noBalanceReverts() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(TribeRegistry.HoldingTooSmall.selector, 0, 1e6));
        reg.enlist(NVDA, address(0));
    }

    function test_enlist_appliesSplitMultiplier() public {
        // An 8-for-1 split (like SNDK): raw balance unchanged, multiplier 8, price / 8.
        nvda.setBalance(alice, SHARE / 100); // $1 before the split
        nvda.setMultiplier(8e18);
        nvdaFeed.set(12.5e8, block.timestamp);
        (uint256 raw, uint256 value) = reg.holdingOf(alice, NVDA);
        assertEq(raw, SHARE / 100);
        assertEq(value, 1e6);
    }

    function test_enlist_appliesDividendMultiplier() public {
        _giveNvdaUsd(alice, 100);
        nvda.setMultiplier(1.02e18);
        (, uint256 value) = reg.holdingOf(alice, NVDA);
        assertEq(value, 102e6);
    }

    function test_enlist_unknownTribeReverts() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(TribeRegistry.UnknownTribe.selector, 7));
        reg.enlist(7, address(0));
        vm.expectRevert(abi.encodeWithSelector(TribeRegistry.UnknownTribe.selector, 0));
        reg.enlist(0, address(0));
    }

    function test_enlist_closedTribeReverts() public {
        vm.prank(owner);
        reg.setTribe(NVDA, address(nvdaFeed), false);
        _giveNvdaUsd(alice, 5);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(TribeRegistry.TribeClosed.selector, NVDA));
        reg.enlist(NVDA, address(0));
    }

    function test_enlist_sameTribeTwiceReverts() public {
        _giveNvdaUsd(alice, 5);
        vm.startPrank(alice);
        reg.enlist(NVDA, address(0));
        vm.expectRevert(abi.encodeWithSelector(TribeRegistry.AlreadyInTribe.selector, NVDA));
        reg.enlist(NVDA, address(0));
        vm.stopPrank();
    }

    function test_enlist_stalePriceReverts() public {
        _giveNvdaUsd(alice, 5);
        uint256 updated = block.timestamp - 4 days - 1;
        nvdaFeed.set(100e8, updated);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(TribeRegistry.StalePrice.selector, updated, 4 days));
        reg.enlist(NVDA, address(0));
    }

    function test_enlist_weekendOldPriceAccepted() public {
        // Friday close to Monday morning is about 65 hours.
        _giveNvdaUsd(alice, 5);
        nvdaFeed.set(100e8, block.timestamp - 65 hours);
        vm.prank(alice);
        reg.enlist(NVDA, address(0));
        assertEq(reg.memberOf(alice).tribeId, NVDA);
    }

    function test_enlist_badPriceReverts() public {
        _giveNvdaUsd(alice, 5);
        nvdaFeed.set(0, block.timestamp);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(TribeRegistry.BadPrice.selector, int256(0)));
        reg.enlist(NVDA, address(0));
        nvdaFeed.set(-1, block.timestamp);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(TribeRegistry.BadPrice.selector, int256(-1)));
        reg.enlist(NVDA, address(0));
    }

    // ─── Defecting and leaving ────────────────────────────────────────────────

    function test_defect_movesMemberAndEmits() public {
        _giveNvdaUsd(alice, 5);
        tsla.setBalance(alice, SHARE / 100); // $4
        vm.startPrank(alice);
        reg.enlist(NVDA, address(0));
        vm.expectEmit(address(reg));
        emit Defected(alice, NVDA, TSLA, SHARE / 100, 4e6);
        reg.enlist(TSLA, address(0));
        vm.stopPrank();
        assertEq(reg.memberOf(alice).tribeId, TSLA);
        assertEq(reg.tribe(NVDA).members, 0);
        assertEq(reg.tribe(TSLA).members, 1);
    }

    function test_defect_needsNewTribeHolding() public {
        _giveNvdaUsd(alice, 5);
        vm.startPrank(alice);
        reg.enlist(NVDA, address(0));
        vm.expectRevert(abi.encodeWithSelector(TribeRegistry.HoldingTooSmall.selector, 0, 1e6));
        reg.enlist(TSLA, address(0));
        vm.stopPrank();
        assertEq(reg.memberOf(alice).tribeId, NVDA);
    }

    function test_leave() public {
        _giveNvdaUsd(alice, 5);
        vm.startPrank(alice);
        reg.enlist(NVDA, address(0));
        vm.expectEmit(address(reg));
        emit Left(alice, NVDA);
        reg.leave();
        vm.stopPrank();
        assertEq(reg.memberOf(alice).tribeId, 0);
        assertEq(reg.tribe(NVDA).members, 0);
        assertFalse(reg.isActive(alice));
    }

    function test_leave_notEnlistedReverts() public {
        vm.prank(alice);
        vm.expectRevert(TribeRegistry.NotEnlisted.selector);
        reg.leave();
    }

    function test_closedTribeKeepsMembers() public {
        _giveNvdaUsd(alice, 5);
        vm.prank(alice);
        reg.enlist(NVDA, address(0));
        vm.prank(owner);
        reg.setTribe(NVDA, address(nvdaFeed), false);
        assertEq(reg.memberOf(alice).tribeId, NVDA);
        assertEq(reg.tribe(NVDA).members, 1);
    }

    function test_isActive_dropsAfterSelling() public {
        _giveNvdaUsd(alice, 5);
        vm.prank(alice);
        reg.enlist(NVDA, address(0));
        nvda.setBalance(alice, 0);
        assertFalse(reg.isActive(alice));
        assertEq(reg.memberOf(alice).tribeId, NVDA); // still enlisted, just not active
    }

    // ─── Referrers ────────────────────────────────────────────────────────────

    function test_referrer_recordedWhenEnlisted() public {
        _giveNvdaUsd(alice, 5);
        _giveNvdaUsd(bob, 5);
        vm.prank(alice);
        reg.enlist(NVDA, address(0));
        vm.expectEmit(address(reg));
        emit Enlisted(bob, NVDA, alice, 5 * SHARE / 100, 5e6);
        vm.prank(bob);
        reg.enlist(NVDA, alice);
        assertEq(reg.memberOf(bob).referrer, alice);
    }

    function test_referrer_ignoredIfNeverEnlisted() public {
        _giveNvdaUsd(bob, 5);
        vm.prank(bob);
        reg.enlist(NVDA, carol);
        assertEq(reg.memberOf(bob).referrer, address(0));
    }

    function test_referrer_selfIgnored() public {
        _giveNvdaUsd(alice, 5);
        vm.prank(alice);
        reg.enlist(NVDA, alice);
        assertEq(reg.memberOf(alice).referrer, address(0));
    }

    function test_referrer_sticksAcrossLeaveAndDefect() public {
        _giveNvdaUsd(alice, 5);
        _giveNvdaUsd(carol, 5);
        _giveNvdaUsd(bob, 5);
        tsla.setBalance(bob, SHARE);
        vm.prank(alice);
        reg.enlist(NVDA, address(0));
        vm.prank(carol);
        reg.enlist(NVDA, address(0));

        vm.startPrank(bob);
        reg.enlist(NVDA, alice);
        reg.enlist(TSLA, carol); // defect: referrer unchanged
        reg.leave();
        reg.enlist(NVDA, carol); // re-enlist: referrer unchanged
        vm.stopPrank();

        TribeRegistry.Member memory m = reg.memberOf(bob);
        assertEq(m.referrer, alice);
        assertEq(m.tribeId, NVDA);
    }

    function test_firstEnlistedAtSticks() public {
        _giveNvdaUsd(alice, 5);
        vm.prank(alice);
        reg.enlist(NVDA, address(0));
        uint256 first = block.timestamp;
        vm.warp(block.timestamp + 3 days);
        vm.startPrank(alice);
        reg.leave();
        reg.enlist(NVDA, address(0));
        vm.stopPrank();
        TribeRegistry.Member memory m = reg.memberOf(alice);
        assertEq(m.firstEnlistedAt, first);
        assertEq(m.enlistedAt, block.timestamp);
    }

    // ─── Fuzz ─────────────────────────────────────────────────────────────────

    /// Value matches shares x price, for 8- and 18-decimal tokens and any sane multiplier.
    function testFuzz_valueMatchesReference(uint96 raw, uint64 price, uint64 multiplier, bool eighteen) public {
        price = uint64(bound(price, 1, 1_000_000e8)); // up to $1M per share
        multiplier = uint64(bound(multiplier, 1e15, 100e18)); // 0.001x to 100x
        MockB20Stock token = new MockB20Stock(eighteen ? 18 : 8);
        MockPriceFeed feed = new MockPriceFeed(8, int256(uint256(price)));
        vm.prank(owner);
        uint16 id = reg.addTribe("FUZZ", address(token), address(feed));
        token.setBalance(alice, raw);
        token.setMultiplier(multiplier);

        (, uint256 value) = reg.holdingOf(alice, id);
        uint256 dec = eighteen ? 18 : 8;
        uint256 shares = (uint256(raw) * multiplier) / 1e18;
        uint256 expected = (shares * uint256(price) * 1e6) / (10 ** (dec + 8));
        assertEq(value, expected);
    }
}
