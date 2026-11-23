// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Minimal stand-in for a B20 stock token: raw balances, 8 decimals and a settable UI multiplier.
contract MockB20Stock {
    mapping(address => uint256) public balanceOf;
    uint8 public immutable decimals;
    uint256 public uiMultiplier = 1e18;

    constructor(uint8 decimals_) {
        decimals = decimals_;
    }

    function setBalance(address account, uint256 raw) external {
        balanceOf[account] = raw;
    }

    function setMultiplier(uint256 m) external {
        uiMultiplier = m;
    }
}
