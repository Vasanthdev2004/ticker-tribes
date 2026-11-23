import { NextResponse } from "next/server";
import { generateRandomString } from "@/lib/utils";
import { setSession } from "@/lib/session";

// A fresh nonce per request, never one rendered at build time.
export const dynamic = "force-dynamic";

export async function GET() {
  const nonce = generateRandomString(32);
  await setSession({ nonce });
  return NextResponse.json({ nonce });
}
