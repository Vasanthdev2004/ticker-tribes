import { cookies } from "next/headers";
import { sealData, unsealData } from "iron-session";

/** Read on use, so the build needs no SESSION_SECRET; signing in does. */
function password(): string {
  if (!process.env.SESSION_SECRET) throw new Error("SESSION_SECRET is not set");
  return process.env.SESSION_SECRET;
}

const SESSION_OPTIONS = {
  cookieName: "tickertribes-session",
  cookieOptions: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
  },
};

export interface SessionData {
  address?: string;
  nonce?: string;
}

export async function getSession(): Promise<SessionData> {
  const cookieStore = cookies();
  const encrypted = cookieStore.get(SESSION_OPTIONS.cookieName)?.value;
  if (!encrypted) return {};
  const data = await unsealData<SessionData>(encrypted, {
    password: password(),
  });
  return data;
}

export async function setSession(data: SessionData) {
  const encrypted = await sealData(data, {
    password: password(),
  });
  const cookieStore = cookies();
  cookieStore.set(SESSION_OPTIONS.cookieName, encrypted, {
    ...SESSION_OPTIONS.cookieOptions,
    maxAge: 60 * 60 * 24 * 7, // 7 days
  });
}

export async function destroySession() {
  const cookieStore = cookies();
  cookieStore.delete(SESSION_OPTIONS.cookieName);
}
