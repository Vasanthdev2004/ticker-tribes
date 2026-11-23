/**
 * Pure notification helpers — no DB or HTTP calls so they can be unit-tested.
 */

export interface NotificationUser {
  walletAddress: string;
  timezone: string;
  notificationsEnabled: boolean;
  lastNotifiedDayId: number | null;
  currentStreak: number;
}

/**
 * Returns true when:
 *  - notifications are enabled for the user,
 *  - the user's local hour (derived from nowUtc + timezone) is exactly 9, and
 *  - the user has NOT already been notified today (lastNotifiedDayId < todayDayId).
 */
export function shouldNotifyNow(
  user: Pick<
    NotificationUser,
    "notificationsEnabled" | "timezone" | "lastNotifiedDayId"
  >,
  nowUtc: Date,
  todayDayId: number
): boolean {
  if (!user.notificationsEnabled) return false;

  // Resolve local hour in user's timezone using Intl
  let localHour: number;
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: user.timezone,
      hour: "numeric",
      hour12: false,
    });
    // hour12: false returns "0" – "23"
    const parts = formatter.formatToParts(nowUtc);
    const hourPart = parts.find((p) => p.type === "hour");
    localHour = hourPart ? parseInt(hourPart.value, 10) : -1;
  } catch {
    // Invalid timezone — skip
    return false;
  }

  if (localHour !== 9) return false;

  // Already notified today?
  if (
    user.lastNotifiedDayId !== null &&
    user.lastNotifiedDayId !== undefined &&
    user.lastNotifiedDayId >= todayDayId
  ) {
    return false;
  }

  return true;
}

/**
 * Build the notification title and body for a user.
 */
export function buildNotificationPayload(params: {
  streak: number;
  potUsdc: string;
  deepLink: string;
}): { title: string; body: string } {
  const { streak, potUsdc, deepLink: _deepLink } = params;
  const streakLabel = streak > 0 ? `Streak: ${streak} day${streak !== 1 ? "s" : ""} · ` : "";
  return {
    title: "Today's WhoCasted? round is live",
    body: `${streakLabel}Pot: ${potUsdc} USDC`,
  };
}
