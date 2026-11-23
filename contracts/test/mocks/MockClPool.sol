// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Stand-in for a concentrated-liquidity pool's TWAP oracle: `observe` with a settable current tick.
/// Tick cumulatives grow by `tick` per second, so the average tick over any window after the last `setTick` is
/// exactly `tick`. Used by the local end-to-end run of the indexer.
contract MockClPool {
    int24 public tick;
    int56 private _cumulative;
    uint32 private _updatedAt;

    constructor(int24 tick_) {
        tick = tick_;
        _updatedAt = uint32(block.timestamp);
    }

    function setTick(int24 tick_) external {
        _cumulative = _cumulativeAt(uint32(block.timestamp));
        _updatedAt = uint32(block.timestamp);
        tick = tick_;
    }

    function observe(uint32[] calldata secondsAgos)
        external
        view
        returns (int56[] memory tickCumulatives, uint160[] memory secondsPerLiquidityCumulativeX128s)
    {
        tickCumulatives = new int56[](secondsAgos.length);
        secondsPerLiquidityCumulativeX128s = new uint160[](secondsAgos.length);
        for (uint256 i; i < secondsAgos.length; ++i) {
            tickCumulatives[i] = _cumulativeAt(uint32(block.timestamp) - secondsAgos[i]);
        }
    }

    function _cumulativeAt(uint32 time) private view returns (int56) {
        return _cumulative + int56(tick) * (int56(uint56(time)) - int56(uint56(_updatedAt)));
    }
}
