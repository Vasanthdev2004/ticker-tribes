import { describe, it, expect } from "vitest";
import { shouldNotifyNow, buildNotificationPayload } from "../notifications";

// All tests use a fixed UTC timestamp: 2026-05-16T09:00:00Z
// (9am UTC = 9am UTC, 2am LA, 18:00 Tokyo)
const BASE_UTC = new Date("2026-05-16T09:00:00Z");
const TODAY_DAY_ID = 135; // arbitrary

// ─── shouldNotifyNow ──────────────────────────────────────────────────────────

describe("shouldNotifyNow", () => {
  it("returns true for UTC user at 9am who has not been notified today", () => {
    expect(
      shouldNotifyNow(
        {
          notificationsEnabled: true,
          timezone: "UTC",
          lastNotifiedDayId: null,
        },
        BASE_UTC,
        TODAY_DAY_ID
      )
    ).toBe(true);
  });

  it("returns false when notifications are disabled", () => {
    expect(
      shouldNotifyNow(
        {
          notificationsEnabled: false,
          timezone: "UTC",
          lastNotifiedDayId: null,
        },
        BASE_UTC,
        TODAY_DAY_ID
      )
    ).toBe(false);
  });

  it("returns false when the user was already notified today", () => {
    expect(
      shouldNotifyNow(
        {
          notificationsEnabled: true,
          timezone: "UTC",
          lastNotifiedDayId: TODAY_DAY_ID, // already notified today
        },
        BASE_UTC,
        TODAY_DAY_ID
      )
    ).toBe(false);
  });

  it("returns true when lastNotifiedDayId is yesterday (one day earlier)", () => {
    expect(
      shouldNotifyNow(
        {
          notificationsEnabled: true,
          timezone: "UTC",
          lastNotifiedDayId: TODAY_DAY_ID - 1, // notified yesterday
        },
        BASE_UTC,
        TODAY_DAY_ID
      )
    ).toBe(true);
  });

  it("returns false at 8am UTC for UTC user", () => {
    const at8am = new Date("2026-05-16T08:00:00Z");
    expect(
      shouldNotifyNow(
        {
          notificationsEnabled: true,
          timezone: "UTC",
          lastNotifiedDayId: null,
        },
        at8am,
        TODAY_DAY_ID
      )
    ).toBe(false);
  });

  it("returns false at 10am UTC for UTC user", () => {
    const at10am = new Date("2026-05-16T10:00:00Z");
    expect(
      shouldNotifyNow(
        {
          notificationsEnabled: true,
          timezone: "UTC",
          lastNotifiedDayId: null,
        },
        at10am,
        TODAY_DAY_ID
      )
    ).toBe(false);
  });

  it("returns true for America/New_York user at 14:00 UTC (9am ET)", () => {
    // America/New_York in May 2026 is UTC-4 (EDT)
    const at14UTC = new Date("2026-05-16T13:00:00Z");
    expect(
      shouldNotifyNow(
        {
          notificationsEnabled: true,
          timezone: "America/New_York",
          lastNotifiedDayId: null,
        },
        at14UTC,
        TODAY_DAY_ID
      )
    ).toBe(true);
  });

  it("returns false for America/New_York user at 09:00 UTC (5am ET)", () => {
    expect(
      shouldNotifyNow(
        {
          notificationsEnabled: true,
          timezone: "America/New_York",
          lastNotifiedDayId: null,
        },
        BASE_UTC, // 09:00 UTC = 05:00 ET in May
        TODAY_DAY_ID
      )
    ).toBe(false);
  });

  it("returns false for an invalid timezone", () => {
    expect(
      shouldNotifyNow(
        {
          notificationsEnabled: true,
          timezone: "Invalid/Timezone_XYZ",
          lastNotifiedDayId: null,
        },
        BASE_UTC,
        TODAY_DAY_ID
      )
    ).toBe(false);
  });
});

// ─── buildNotificationPayload ─────────────────────────────────────────────────

describe("buildNotificationPayload", () => {
  it("includes streak count when streak > 0", () => {
    const { title, body } = buildNotificationPayload({
      streak: 5,
      potUsdc: "12.50",
      deepLink: "https://whocasted.app/play",
    });
    expect(title).toBe("Today's WhoCasted? round is live");
    expect(body).toContain("Streak: 5 days");
    expect(body).toContain("12.50 USDC");
  });

  it("omits streak text when streak is 0", () => {
    const { body } = buildNotificationPayload({
      streak: 0,
      potUsdc: "3.00",
      deepLink: "https://whocasted.app/play",
    });
    expect(body).not.toContain("Streak");
    expect(body).toContain("3.00 USDC");
  });

  it("uses singular 'day' when streak is 1", () => {
    const { body } = buildNotificationPayload({
      streak: 1,
      potUsdc: "1.00",
      deepLink: "https://whocasted.app/play",
    });
    expect(body).toContain("Streak: 1 day ·");
    expect(body).not.toContain("days");
  });
});
