// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {TribeRegistry} from "../src/TribeRegistry.sol";

/**
 * @notice Read-only end-to-end check of TribeRegistry against the real B20 precompiles and Chainlink feeds.
 *
 * Forge's local EVM cannot run B20 precompiles, so this is run inside a real Base node with eth_call of the
 * creation code (nothing is deployed or sent). The constructor deploys a registry, adds one army, reads a
 * holder's value, and returns the results as ABI-encoded data instead of runtime code:
 *
 *   (uint8 tokenDecimals, uint8 feedDecimals, uint256 rawBalance, uint256 valueUsdMicros, bool wouldPass)
 *
 * Run: see contracts/README.md ("Checking against Base mainnet").
 */
contract RegistryProbe {
    constructor(address token, address feed, address holder) {
        TribeRegistry reg = new TribeRegistry(address(this));
        uint16 id = reg.addTribe("PROBE", token, feed);
        TribeRegistry.Tribe memory t = reg.tribe(id);
        (uint256 raw, uint256 value) = reg.holdingOf(holder, id);
        bytes memory out = abi.encode(t.tokenDecimals, t.feedDecimals, raw, value, value >= reg.minUsdMicros());
        assembly {
            return(add(out, 32), mload(out))
        }
    }
}
