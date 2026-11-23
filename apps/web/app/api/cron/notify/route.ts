/**
 * GET /api/cron/notify
 *
 * Hourly cron — catches the 9am local window for every timezone globally.
 * For each user whose local clock reads 9:xx and hasn't been notified today,
 * POST a wallet-address notification to the configured external Notifications API.
 *
 * Environment variables:
 *   CRON_SECRET             — shared bearer secret (required)
 *   NOTIFICATIONS_API_URL   — base URL of the wallet-address notifications endpoint
 *                             If unset → dry-run: log but don't HTTP-call.
 *   NOTIFICATIONS_API_KEY   — bearer key for the notifications API
 *   NEXT_PUBLIC_APP_URL     — deep link base (e.g. https://whocasted.app)
 */

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users, dailyPots } from "@/lib/db/schema";
import { eq, and, isNull, or, lt, sql } from "drizzle-orm";
import { getDayId } from "@/lib/utils";
import { shouldNotifyNow, buildNotificationPayload } from "@/lib/notifications";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  // ── 1. Auth ────────────────────────────────────────────────────────────────
  const secret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization");
  if (!secret || authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const nowUtc = new Date();
  const todayDayId = getDayId();

  // ── 2. Read today's pot total ──────────────────────────────────────────────
  let potUsdc = "1.00";
  try {
    const [pot] = await db
      .select({ totalUsdc: dailyPots.totalUsdc })
      .from(dailyPots)
      .where(eq(dailyPots.dayId, todayDayId))
      .limit(1);
    if (pot) potUsdc = parseFloat(pot.totalUsdc).toFixed(2);
  } catch {
    // non-fatal — use default
  }

  // ── 3. Fetch candidates: notifications_enabled = true and not yet notified today ──
  const candidates = await db
    .select({
      walletAddress: users.walletAddress,
      timezone: users.timezone,
      notificationsEnabled: users.notificationsEnabled,
      lastNotifiedDayId: users.lastNotifiedDayId,
      currentStreak: users.currentStreak,
    })
    .from(users)
    .where(
      and(
        eq(users.notificationsEnabled, true),
        or(
          isNull(users.lastNotifiedDayId),
          lt(users.lastNotifiedDayId, todayDayId)
        )
      )
    );

  const apiUrl = process.env.NOTIFICATIONS_API_URL;
  const apiKey = process.env.NOTIFICATIONS_API_KEY;
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL || "https://whocasted.app";
  const deepLink = `${appUrl}/play`;

  let notified = 0;
  const errors: string[] = [];

  for (const user of candidates) {
    if (!shouldNotifyNow(user, nowUtc, todayDayId)) continue;

    const { title, body } = buildNotificationPayload({
      streak: user.currentStreak,
      potUsdc,
      deepLink,
    });

    if (!apiUrl) {
      // Dry-run: log only
      console.log(`[notify][dry-run] wallet=${user.walletAddress} title="${title}" body="${body}"`);
      notified++;
    } else {
      try {
        const res = await fetch(apiUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey ?? ""}`,
          },
          body: JSON.stringify({
            wallet: user.walletAddress,
            title,
            body,
            deepLink,
          }),
        });

        if (!res.ok) {
          errors.push(
            `wallet=${user.walletAddress} status=${res.status}`
          );
          continue;
        }

        notified++;
      } catch (err) {
        errors.push(`wallet=${user.walletAddress} error=${String(err)}`);
        continue;
      }
    }

    // Mark notified for today
    await db
      .update(users)
      .set({ lastNotifiedDayId: todayDayId })
      .where(eq(users.walletAddress, user.walletAddress));
  }

  return NextResponse.json({
    candidates: candidates.length,
    notified,
    errors: errors.length > 0 ? errors : undefined,
    dryRun: !apiUrl,
  });
}
