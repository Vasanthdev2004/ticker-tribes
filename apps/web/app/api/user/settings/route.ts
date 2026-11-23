import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session.address) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  let body: { timezone?: string; notificationsEnabled?: boolean };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { timezone, notificationsEnabled } = body;

  // Validate timezone if provided
  if (timezone !== undefined) {
    try {
      Intl.DateTimeFormat(undefined, { timeZone: timezone });
    } catch {
      return NextResponse.json(
        { error: "Invalid timezone" },
        { status: 400 }
      );
    }
  }

  const updates: Partial<{ timezone: string; notificationsEnabled: boolean }> =
    {};
  if (timezone !== undefined) updates.timezone = timezone;
  if (notificationsEnabled !== undefined)
    updates.notificationsEnabled = notificationsEnabled;

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  await db
    .update(users)
    .set(updates)
    .where(eq(users.walletAddress, session.address));

  return NextResponse.json({ ok: true });
}
