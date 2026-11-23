import { NextResponse } from "next/server";
import { generateRandomString } from "@/lib/utils";
import { setSession } from "@/lib/session";

export async function GET() {
  const nonce = generateRandomString(32);
  await setSession({ nonce });
  return NextResponse.json({ nonce });
}
