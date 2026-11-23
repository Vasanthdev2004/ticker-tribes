// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

import {WhoCastedBadges} from "../src/WhoCastedBadges.sol";
import {WhoCastedPot} from "../src/WhoCastedPot.sol";

/**
 * @title Deploy
 * @notice Deployment script for WhoCasted? contracts on Base Sepolia (or mainnet).
 *
 * ## Required environment variables
 *
 *   PRIVATE_KEY       — hex private key of the deployer / owner EOA
 *   BACKEND_SIGNER    — address of the backend hot wallet (signs Merkle roots & badges)
 *   OWNER_ADDRESS     — address that will own the contracts (use a multisig on mainnet)
 *
 * ## USDC addresses
 *   Base Sepolia mainnet: 0x036CbD53842c5426634e7929541eC2318f3dCF7e
 *   Base mainnet:         0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913
 *
 * ## Example invocation
 *
 *   forge script script/Deploy.s.sol \
 *     --rpc-url base_sepolia \
 *     --broadcast \
 *     --verify \
 *     -vvvv
 *
 * ## WARNING — mainnet
 *   Before deploying to Base mainnet, transfer ownership to a 3-of-5 Safe
 *   multisig as specified in PRD §11. Never use an EOA as the owner in
 *   production; single-key ownership defeats the security model.
 */
contract Deploy is Script {
    // ─── USDC addresses ───────────────────────────────────────────────────────
    /// @dev Base Sepolia USDC (CCTP-issued test USDC).
    address constant USDC_BASE_SEPOLIA = 0x036CbD53842c5426634e7929541eC2318f3dCF7e;
    /// @dev Base mainnet USDC.
    address constant USDC_BASE_MAINNET = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;

    function run() external {
        uint256 deployerKey = vm.envUint("PRIVATE_KEY");
        address backendSigner = vm.envAddress("BACKEND_SIGNER");
        address ownerAddress = vm.envAddress("OWNER_ADDRESS");

        // Detect whether we're on mainnet or testnet by chain ID.
        address usdcAddress;
        if (block.chainid == 8453) {
            usdcAddress = USDC_BASE_MAINNET;
            console2.log("=== DEPLOYING TO BASE MAINNET ===");
            console2.log("WARNING: Ensure OWNER_ADDRESS is a Safe multisig!");
        } else if (block.chainid == 84532) {
            usdcAddress = USDC_BASE_SEPOLIA;
            console2.log("=== Deploying to Base Sepolia testnet ===");
        } else {
            revert("Unsupported chain. Use Base (8453) or Base Sepolia (84532).");
        }

        vm.startBroadcast(deployerKey);

        // ── 1. Deploy WhoCastedBadges implementation + proxy ─────────────────
        WhoCastedBadges badgesImpl = new WhoCastedBadges();
        console2.log("WhoCastedBadges implementation:", address(badgesImpl));

        bytes memory badgesInit = abi.encodeCall(
            WhoCastedBadges.initialize,
            (usdcAddress, backendSigner, ownerAddress)
        );
        ERC1967Proxy badgesProxy = new ERC1967Proxy(address(badgesImpl), badgesInit);
        WhoCastedBadges badges = WhoCastedBadges(address(badgesProxy));
        console2.log("WhoCastedBadges proxy (use this address):", address(badges));

        // ── 2. Deploy WhoCastedPot implementation + proxy ─────────────────────
        WhoCastedPot potImpl = new WhoCastedPot();
        console2.log("WhoCastedPot implementation:", address(potImpl));

        bytes memory potInit = abi.encodeCall(
            WhoCastedPot.initialize,
            (usdcAddress, address(badges), backendSigner, ownerAddress)
        );
        ERC1967Proxy potProxy = new ERC1967Proxy(address(potImpl), potInit);
        WhoCastedPot pot = WhoCastedPot(address(potProxy));
        console2.log("WhoCastedPot proxy (use this address):", address(pot));

        // ── 3. Link badges → pot ──────────────────────────────────────────────
        // Deployer must be the owner to call setPot; ownership was granted to
        // ownerAddress in initialize. If ownerAddress != deployer, this call
        // must be issued separately from the owner wallet.
        //
        // If deployer == ownerAddress this works directly:
        if (vm.addr(deployerKey) == ownerAddress) {
            badges.setPot(address(pot));
            console2.log("badges.setPot() called. Pot linked to badges.");
        } else {
            console2.log("MANUAL STEP REQUIRED: call badges.setPot(", address(pot), ")");
            console2.log("  from owner address:", ownerAddress);
        }

        vm.stopBroadcast();

        // ── Summary ────────────────────────────────────────────────────────────
        console2.log("");
        console2.log("=== Deployment summary ===");
        console2.log("Chain ID:            ", block.chainid);
        console2.log("USDC:                ", usdcAddress);
        console2.log("Backend signer:      ", backendSigner);
        console2.log("Owner:               ", ownerAddress);
        console2.log("BadgesImpl:          ", address(badgesImpl));
        console2.log("BadgesProxy:         ", address(badges));
        console2.log("PotImpl:             ", address(potImpl));
        console2.log("PotProxy:            ", address(pot));
    }
}
