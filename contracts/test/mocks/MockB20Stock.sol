// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Minimal stand-in for a B20 stock token: raw balances, 8 decimals and a settable UI multiplier.
contract MockB20Stock {
    mapping(address => uint256) public balanceOf;
    uint8 public immutable decimals;
    uint256 public uiMultiplier = 1e18;

    event Transfer(address indexed from, address indexed to, uint256 amount);

    constructor(uint8 decimals_) {
        decimals = decimals_;
    }

    function setBalance(address account, uint256 raw) external {
        balanceOf[account] = raw;
    }

    /// @dev Adds to a balance and emits Transfer like a real mint, so an indexer can follow it (local end-to-end runs).
    function mint(address to, uint256 raw) external {
        balanceOf[to] += raw;
        emit Transfer(address(0), to, raw);
    }

    function transfer(address to, uint256 raw) external returns (bool) {
        balanceOf[msg.sender] -= raw;
        balanceOf[to] += raw;
        emit Transfer(msg.sender, to, raw);
        return true;
    }

    function setMultiplier(uint256 m) external {
        uiMultiplier = m;
    }
}
