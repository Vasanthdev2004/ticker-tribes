// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @notice The parts of a B20 stock token the registry reads (docs.base.org/specifications/b20).
interface IB20Stock {
    function balanceOf(address account) external view returns (uint256);
    function decimals() external view returns (uint8);
}

/// @notice Chainlink-style price feed (the Coinbase stock feeds on Base use 8 decimals).
interface IPriceFeed {
    function decimals() external view returns (uint8);
    function latestRoundData()
        external
        view
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound);
}

/**
 * @title TribeRegistry
 * @notice Ticker Tribes: join a stock's army by holding at least `minUsdMicros` of that tokenized stock.
 *
 * - `enlist` checks the caller's own balance of the army's stock (raw balance x feed price) and records the
 *   army. The Coinbase feeds price the raw token, so splits and dividends are already in the price and the
 *   B20 UI multiplier must not be applied (SNDK after its 8-for-1 split: feed $663, one wallet share $83). Joining another army is a public defection.
 * - The registry never holds or moves tokens. Users keep their stock in their own wallet.
 * - Being enlisted is not the same as being active: a member can sell after enlisting. The app decides who is
 *   active from daily balance snapshots, so a buy-enlist-sell in one transaction gains nothing lasting.
 * - The first referrer sticks: it is set on a wallet's first enlistment only, and only to a wallet that has
 *   enlisted before. Recruit credit itself is decided off-chain (after 24 hours active).
 * - The owner can add armies, change an army's feed, open or close an army, and set the minimum value and the
 *   maximum price age. It cannot move funds or change anyone's membership.
 */
contract TribeRegistry is Ownable2Step {
    struct Tribe {
        address token;
        address feed;
        uint8 tokenDecimals;
        uint8 feedDecimals;
        bool open;
        bytes8 ticker;
        uint32 members;
    }

    struct Member {
        uint16 tribeId;
        uint40 enlistedAt;
        uint40 firstEnlistedAt;
        address referrer;
    }

    /// @notice Upper bound for `minUsdMicros` ($1,000).
    uint256 public constant MAX_MIN_USD_MICROS = 1_000e6;
    uint256 public constant MIN_PRICE_AGE = 1 hours;
    uint256 public constant MAX_PRICE_AGE = 30 days;

    /// @notice Number of armies. Ids run from 1 to tribeCount; 0 means "no army".
    uint16 public tribeCount;
    /// @notice Minimum holding to enlist, in 1e-6 dollars.
    uint256 public minUsdMicros = 1e6;
    /// @notice Oldest feed answer accepted. Stock feeds do not move on weekends and holidays, so this is days.
    uint256 public maxPriceAge = 4 days;

    mapping(uint16 tribeId => Tribe) private _tribes;
    mapping(address token => uint16 tribeId) public tribeOfToken;
    mapping(address account => Member) private _members;

    event TribeAdded(uint16 indexed tribeId, bytes8 ticker, address token, address feed);
    event TribeUpdated(uint16 indexed tribeId, address feed, bool open);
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
    event MinUsdUpdated(uint256 oldValue, uint256 newValue);
    event MaxPriceAgeUpdated(uint256 oldValue, uint256 newValue);

    error ZeroAddress();
    error TokenAlreadyAdded(address token);
    error TooManyTribes();
    error UnknownTribe(uint16 tribeId);
    error TribeClosed(uint16 tribeId);
    error AlreadyInTribe(uint16 tribeId);
    error NotEnlisted();
    error HoldingTooSmall(uint256 valueUsdMicros, uint256 minUsdMicros);
    error BadPrice(int256 answer);
    error StalePrice(uint256 updatedAt, uint256 maxAge);
    error OutOfRange(uint256 value);

    constructor(address initialOwner) Ownable(initialOwner) {}

    // ─── Members ──────────────────────────────────────────────────────────────

    /// @notice Join `tribeId`, or move to it from your current army. Needs at least `minUsdMicros` of its stock.
    /// @param referrer Wallet that recruited you. Only used on your first enlistment, and only if it has enlisted.
    function enlist(uint16 tribeId, address referrer) external {
        Tribe storage t = _tribes[tribeId];
        if (t.token == address(0)) revert UnknownTribe(tribeId);
        if (!t.open) revert TribeClosed(tribeId);

        Member storage m = _members[msg.sender];
        uint16 fromTribeId = m.tribeId;
        if (fromTribeId == tribeId) revert AlreadyInTribe(tribeId);

        (uint256 raw, uint256 value) = _holding(msg.sender, t);
        if (value < minUsdMicros) revert HoldingTooSmall(value, minUsdMicros);

        if (m.firstEnlistedAt == 0) {
            m.firstEnlistedAt = uint40(block.timestamp);
            if (referrer != msg.sender && referrer != address(0) && _members[referrer].firstEnlistedAt != 0) {
                m.referrer = referrer;
            }
        }

        m.tribeId = tribeId;
        m.enlistedAt = uint40(block.timestamp);
        t.members += 1;

        if (fromTribeId == 0) {
            emit Enlisted(msg.sender, tribeId, m.referrer, raw, value);
        } else {
            _tribes[fromTribeId].members -= 1;
            emit Defected(msg.sender, fromTribeId, tribeId, raw, value);
        }
    }

    /// @notice Leave your army. Your first referrer stays recorded.
    function leave() external {
        Member storage m = _members[msg.sender];
        uint16 tribeId = m.tribeId;
        if (tribeId == 0) revert NotEnlisted();
        _tribes[tribeId].members -= 1;
        m.tribeId = 0;
        m.enlistedAt = 0;
        emit Left(msg.sender, tribeId);
    }

    // ─── Views ────────────────────────────────────────────────────────────────

    function tribe(uint16 tribeId) external view returns (Tribe memory) {
        return _tribes[tribeId];
    }

    function memberOf(address account) external view returns (Member memory) {
        return _members[account];
    }

    /// @notice Raw balance and dollar value (1e-6 dollars) of `account`'s holding of an army's stock.
    function holdingOf(address account, uint16 tribeId)
        external
        view
        returns (uint256 rawBalance, uint256 valueUsdMicros)
    {
        Tribe storage t = _tribes[tribeId];
        if (t.token == address(0)) revert UnknownTribe(tribeId);
        return _holding(account, t);
    }

    /// @notice Whether `account` holds enough of its own army's stock right now.
    function isActive(address account) external view returns (bool) {
        uint16 tribeId = _members[account].tribeId;
        if (tribeId == 0) return false;
        (, uint256 value) = _holding(account, _tribes[tribeId]);
        return value >= minUsdMicros;
    }

    // ─── Owner ────────────────────────────────────────────────────────────────

    function addTribe(bytes8 ticker, address token, address feed) external onlyOwner returns (uint16 tribeId) {
        if (token == address(0) || feed == address(0)) revert ZeroAddress();
        if (tribeOfToken[token] != 0) revert TokenAlreadyAdded(token);
        if (tribeCount == type(uint16).max) revert TooManyTribes();
        tribeId = ++tribeCount;
        _tribes[tribeId] = Tribe({
            token: token,
            feed: feed,
            tokenDecimals: IB20Stock(token).decimals(),
            feedDecimals: IPriceFeed(feed).decimals(),
            open: true,
            ticker: ticker,
            members: 0
        });
        tribeOfToken[token] = tribeId;
        emit TribeAdded(tribeId, ticker, token, feed);
    }

    /// @notice Change an army's price feed, or open / close it to new members. Existing members stay.
    function setTribe(uint16 tribeId, address feed, bool open) external onlyOwner {
        Tribe storage t = _tribes[tribeId];
        if (t.token == address(0)) revert UnknownTribe(tribeId);
        if (feed == address(0)) revert ZeroAddress();
        if (feed != t.feed) {
            t.feed = feed;
            t.feedDecimals = IPriceFeed(feed).decimals();
        }
        t.open = open;
        emit TribeUpdated(tribeId, feed, open);
    }

    function setMinUsdMicros(uint256 value) external onlyOwner {
        if (value == 0 || value > MAX_MIN_USD_MICROS) revert OutOfRange(value);
        emit MinUsdUpdated(minUsdMicros, value);
        minUsdMicros = value;
    }

    function setMaxPriceAge(uint256 value) external onlyOwner {
        if (value < MIN_PRICE_AGE || value > MAX_PRICE_AGE) revert OutOfRange(value);
        emit MaxPriceAgeUpdated(maxPriceAge, value);
        maxPriceAge = value;
    }

    // ─── Internal ─────────────────────────────────────────────────────────────

    /// @dev value = raw * price * 1e6 / (10^tokenDecimals * 10^feedDecimals), rounded down. The feed prices one
    ///      raw token; the UI multiplier only changes how many shares a wallet displays.
    function _holding(address account, Tribe storage t) private view returns (uint256 raw, uint256 value) {
        raw = IB20Stock(t.token).balanceOf(account);
        if (raw == 0) return (0, 0);
        uint256 price = _price(t.feed);
        value = Math.mulDiv(raw, price * 1e6, 10 ** (uint256(t.tokenDecimals) + uint256(t.feedDecimals)));
    }

    function _price(address feed) private view returns (uint256) {
        (, int256 answer,, uint256 updatedAt,) = IPriceFeed(feed).latestRoundData();
        if (answer <= 0) revert BadPrice(answer);
        if (updatedAt + maxPriceAge < block.timestamp) revert StalePrice(updatedAt, maxPriceAge);
        return uint256(answer);
    }
}
