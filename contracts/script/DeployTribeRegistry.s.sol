// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";

import {TribeRegistry} from "../src/TribeRegistry.sol";

/**
 * @notice Deploys TribeRegistry on Base mainnet and adds the ten Coinbase stock armies.
 *
 * Token and feed addresses must match packages/shared/src/tokens.ts (from base.org/stocks and docs.base.org).
 * The deployer adds the armies, then hands ownership to OWNER_ADDRESS (two-step: the owner must accept).
 *
 *   PRIVATE_KEY     deployer key (use a fresh deploy wallet, never commit it)
 *   OWNER_ADDRESS   final owner (a Safe multisig is better than an EOA)
 *
 *   forge script script/DeployTribeRegistry.s.sol --rpc-url base --broadcast --verify -vvvv
 */
contract DeployTribeRegistry is Script {
    struct Army {
        bytes8 ticker;
        address token;
        address feed;
    }

    function armies() internal pure returns (Army[10] memory a) {
        a[0] = Army("NVDA", 0xb20000000000000000000078ee7ce2fE4908108C, 0x04689a41629776563E6822F76f2e57D148d28513);
        a[1] = Army("META", 0xb2000000000000000000008bC8786B856E61707C, 0x6526aE6797A76123638b863AeE4dD27Ba4E4b27D);
        a[2] = Army("AAPL", 0xb200000000000000000000C2e324d24d7eEcd1fb, 0x787f13dEa48Db0897CbCDD985de77809D837F988);
        a[3] = Army("GOOGL", 0xb2000000000000000000002D0BA3164cc74f58B7, 0x5bF49E0ffA937CE2FfF033c739aD7C634c4D34F2);
        a[4] = Army("AMZN", 0xb200000000000000000000d9192b6B456483C2E8, 0x06A8E4b3aBB3B7543d8396FB2B763d22820cB295);
        a[5] = Army("MSFT", 0xB200000000000000000000Ab99cFa739E253872B, 0xeB10A6c9aa7E537aEd766C08c35Dae35B321b18c);
        a[6] = Army("MSTR", 0xb2000000000000000000004884b426556b92883d, 0xB3cE282CD188b35DA0E38D8Bc7d58e33173D202a);
        a[7] = Army("SNDK", 0xb200000000000000000000397293Cb8cda9a10c5, 0x388b0dC46C0Fb05A74BeE0994fa5b02c6Fcca2eA);
        a[8] = Army("SPCX", 0xb2000000000000000000007b9fcbd005511aCBd5, 0x6A634B235903C4ad6376892180d6fF8612e3Fa68);
        a[9] = Army("TSLA", 0xb2000000000000000000001e800a7f5189430cD0, 0xFaf869185383a24F8cb00e27BdA6b63B9905DCb4);
    }

    function run() external returns (TribeRegistry reg) {
        require(block.chainid == 8453, "Base mainnet only: the stock tokens exist only there");
        uint256 deployerKey = vm.envUint("PRIVATE_KEY");
        address finalOwner = vm.envAddress("OWNER_ADDRESS");
        address deployer = vm.addr(deployerKey);

        vm.startBroadcast(deployerKey);
        reg = new TribeRegistry(deployer);
        Army[10] memory a = armies();
        for (uint256 i = 0; i < a.length; i++) {
            uint16 id = reg.addTribe(a[i].ticker, a[i].token, a[i].feed);
            console2.log("army", id, a[i].token);
        }
        if (finalOwner != deployer) reg.transferOwnership(finalOwner);
        vm.stopBroadcast();

        console2.log("TribeRegistry:", address(reg));
        if (finalOwner != deployer) console2.log("Owner must call acceptOwnership() from", finalOwner);
    }
}
