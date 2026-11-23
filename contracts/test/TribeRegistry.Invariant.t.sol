// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";

import {TribeRegistry} from "../src/TribeRegistry.sol";
import {MockB20Stock} from "./mocks/MockB20Stock.sol";
import {MockPriceFeed} from "./mocks/MockPriceFeed.sol";

/// Drives random enlist / defect / leave / balance changes from a fixed set of actors.
contract RegistryHandler is Test {
    TribeRegistry public reg;
    MockB20Stock[] public tokens;
    address[] public actors;

    constructor(TribeRegistry reg_, MockB20Stock[] memory tokens_) {
        reg = reg_;
        tokens = tokens_;
        for (uint256 i = 0; i < 6; i++) {
            actors.push(address(uint160(0x1000 + i)));
        }
    }

    function actorCount() external view returns (uint256) {
        return actors.length;
    }

    function tokenCount() external view returns (uint256) {
        return tokens.length;
    }

    function setBalance(uint256 actorSeed, uint256 tokenSeed, uint96 raw) external {
        tokens[tokenSeed % tokens.length].setBalance(actors[actorSeed % actors.length], raw);
    }

    function enlist(uint256 actorSeed, uint256 tribeSeed, uint256 referrerSeed) external {
        address actor = actors[actorSeed % actors.length];
        uint16 tribeId = uint16(tribeSeed % tokens.length) + 1;
        address referrer = actors[referrerSeed % actors.length];
        vm.prank(actor);
        try reg.enlist(tribeId, referrer) {} catch {}
    }

    function leave(uint256 actorSeed) external {
        vm.prank(actors[actorSeed % actors.length]);
        try reg.leave() {} catch {}
    }
}

contract TribeRegistryInvariantTest is Test {
    TribeRegistry reg;
    RegistryHandler handler;

    function setUp() public {
        vm.warp(1_800_000_000);
        reg = new TribeRegistry(address(this));
        MockB20Stock[] memory tokens = new MockB20Stock[](3);
        for (uint256 i = 0; i < 3; i++) {
            tokens[i] = new MockB20Stock(8);
            MockPriceFeed feed = new MockPriceFeed(8, int256(50e8 * (i + 1)));
            reg.addTribe(bytes8(uint64(i + 1)), address(tokens[i]), address(feed));
        }
        handler = new RegistryHandler(reg, tokens);
        targetContract(address(handler));
    }

    /// The member count of every army equals the number of wallets whose army it is.
    function invariant_memberCountsMatchMembers() public view {
        uint256 n = handler.actorCount();
        for (uint16 id = 1; id <= reg.tribeCount(); id++) {
            uint256 counted;
            for (uint256 i = 0; i < n; i++) {
                if (reg.memberOf(handler.actors(i)).tribeId == id) counted++;
            }
            assertEq(reg.tribe(id).members, counted);
        }
    }

    /// Nobody refers themselves, and a referrer has always enlisted at some point before.
    function invariant_referrersAreRealMembers() public view {
        uint256 n = handler.actorCount();
        for (uint256 i = 0; i < n; i++) {
            TribeRegistry.Member memory m = reg.memberOf(handler.actors(i));
            if (m.referrer != address(0)) {
                assertTrue(m.referrer != handler.actors(i));
                assertGt(reg.memberOf(m.referrer).firstEnlistedAt, 0);
                assertLe(reg.memberOf(m.referrer).firstEnlistedAt, m.firstEnlistedAt);
            }
        }
    }

    /// An enlisted wallet always has an enlistment time; a wallet out of every army has none.
    function invariant_enlistedAtConsistent() public view {
        uint256 n = handler.actorCount();
        for (uint256 i = 0; i < n; i++) {
            TribeRegistry.Member memory m = reg.memberOf(handler.actors(i));
            if (m.tribeId == 0) assertEq(m.enlistedAt, 0);
            else assertGt(m.enlistedAt, 0);
        }
    }
}
