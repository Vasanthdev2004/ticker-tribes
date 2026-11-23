// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console2} from "forge-std/Test.sol";

import {IB20Stock, TribeRegistry} from "../src/TribeRegistry.sol";

/**
 * Against the real NVDAc token and Chainlink feed on a Base mainnet fork. Skipped unless BASE_RPC_URL is set:
 *
 *   BASE_RPC_URL=https://base-rpc.publicnode.com forge test --match-contract Fork -vv
 *
 * FORK_HOLDER can name a current NVDAc holder (default: a large holder seen on 2026-11-23). B20 tokens are native
 * precompiles; on 2026-11-23 forge 1.8.3 could not run them, so this test skips with a message. It starts passing
 * on its own once Foundry supports them.
 */
contract TribeRegistryForkTest is Test {
    address constant NVDA = 0xb20000000000000000000078ee7ce2fE4908108C;
    address constant NVDA_FEED = 0x04689a41629776563E6822F76f2e57D148d28513;
    address constant DEFAULT_HOLDER = 0x51C72848c68a965f66FA7a88855F9f7784502a7F;

    bool forked;

    function setUp() public {
        string memory rpc = vm.envOr("BASE_RPC_URL", string(""));
        if (bytes(rpc).length == 0) return;
        vm.createSelectFork(rpc);
        forked = true;
    }

    function test_fork_enlistWithRealToken() public {
        if (!forked) {
            vm.skip(true);
            return;
        }
        address holder = vm.envOr("FORK_HOLDER", DEFAULT_HOLDER);
        // Foundry's EVM (revm) does not implement Base's B20 precompiles as of forge 1.8.3: the 1-byte stub at the
        // token address just reverts. Skip with a clear message instead of failing. Test on mainnet instead.
        try this.readBalance(holder) returns (uint256) {}
        catch {
            console2.log("SKIP: this EVM cannot run B20 precompiles; test TribeRegistry on Base mainnet instead");
            vm.skip(true);
            return;
        }
        uint256 raw = IB20Stock(NVDA).balanceOf(holder);
        uint256 multiplier = IB20Stock(NVDA).uiMultiplier();
        console2.log("holder raw balance", raw);
        console2.log("uiMultiplier", multiplier);
        assertGt(raw, 0, "FORK_HOLDER holds no NVDAc; pass a current holder");
        assertGe(multiplier, 1e18);

        TribeRegistry reg = new TribeRegistry(address(this));
        uint16 id = reg.addTribe("NVDA", NVDA, NVDA_FEED);
        assertEq(reg.tribe(id).tokenDecimals, 8);
        assertEq(reg.tribe(id).feedDecimals, 8);

        (, uint256 value) = reg.holdingOf(holder, id);
        console2.log("holder value (USD micros)", value);
        assertGt(value, 1e6);

        vm.prank(holder);
        reg.enlist(id, address(0));
        assertEq(reg.memberOf(holder).tribeId, id);
        assertTrue(reg.isActive(holder));
    }

    function readBalance(address holder) external view returns (uint256) {
        return IB20Stock(NVDA).balanceOf{gas: 200_000}(holder);
    }
}
