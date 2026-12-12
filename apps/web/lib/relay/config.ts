/** A local server can persist files. Vercel functions must share Postgres. */
export function relayEnabled() {
  return !!process.env.DATABASE_URL || !process.env.VERCEL;
}
