import { link, mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { RaceError } from "../race/rules";
import { VERSION } from "../../public/race/relay-core.js";
import { code, type Pass, type Result, type Ticket } from "./rules";

type Records = { tickets: Ticket; passes: Pass; results: Result };
type Kind = keyof Records;

// Local pilot only. A serverless temporary directory cannot host durable invitations.
export function relayRoot() {
  if (process.env.VERCEL) throw new RaceError("Relay invitations need the local pilot server.", 503);
  return process.env.RELAY_DATA_DIR || join(process.cwd(), ".relay-data");
}
export async function read<K extends Kind>(kind: K, id: string): Promise<Records[K] | null> {
  try {
    return JSON.parse(await readFile(join(relayRoot(), kind, code(id) + ".json"), "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

/** Publish a fully written file exactly once, including across concurrent Next workers. */
export async function put<K extends Kind>(kind: K, id: string, record: Records[K]) {
  const dir = join(relayRoot(), kind);
  const path = join(dir, code(id) + ".json");
  const tmp = join(dir, randomUUID() + ".tmp");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await writeFile(tmp, JSON.stringify(record), { flag: "wx", mode: 0o600 });
  try {
    await link(tmp, path);
    return record;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    const saved = await read(kind, id);
    if (!saved) throw e;
    return saved;
  } finally {
    await unlink(tmp);
  }
}

export async function invitation(id: string, origin: string) {
  const pass = await read("passes", id);
  if (!pass || pass.proof.origin !== origin) throw new RaceError("No invitation here. Check the link with your captain.", 404);
  if (pass.proof.version !== VERSION) throw new RaceError("This course version has retired.", 410);
  return pass;
}

export async function fastest(origin: string, now = Date.now()) {
  const files = await readdir(join(relayRoot(), "results")).catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") return [];
    throw e;
  });
  let best: { pass: Pass; result: Result } | null = null;
  for (const file of files.sort()) {
    if (!file.endsWith(".json")) continue;
    const result = await read("results", file.slice(0, -5));
    if (!result || result.version !== VERSION || (best && best.result.ms <= result.ms)) continue;
    const pass = await read("passes", result.pass);
    if (pass && pass.proof.origin === origin && pass.proof.version === VERSION && pass.until > now) best = { pass, result };
  }
  return best && { captain: best.pass.proof.name, guest: best.result.name, ms: best.result.ms, id: best.pass.id, result: best.result.id };
}
