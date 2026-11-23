/**
 * Bot state: which chats get posts, which army each group adopted, and which scheduled posts went out.
 * Kept in one JSON file (BOT_STATE_FILE). Fine for one bot process with a persistent disk; writes go to a temp file
 * and are renamed into place so a crash cannot leave half a file.
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export interface ChatState {
  /** Ticker the group adopted, if any. */
  adopted?: string;
  /** Scheduled posts on. Off after /stop or when Telegram says the bot was removed. */
  subscribed: boolean;
}

export interface State {
  chats: Record<string, ChatState>;
  /** Keys of scheduled posts already sent (see schedule.ts). Pruned to the last 200. */
  posted: string[];
}

export interface Store {
  get(): State;
  update(fn: (s: State) => void): Promise<void>;
}

export const emptyState = (): State => ({ chats: {}, posted: [] });

export function memoryStore(initial: State = emptyState()): Store {
  const s = structuredClone(initial);
  return { get: () => s, update: async (fn) => fn(s) };
}

export async function fileStore(path: string): Promise<Store> {
  let s: State;
  try {
    s = { ...emptyState(), ...JSON.parse(await readFile(path, "utf8")) };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    s = emptyState();
  }
  await mkdir(dirname(path), { recursive: true });
  let writing = Promise.resolve();
  return {
    get: () => s,
    update: (fn) => {
      fn(s);
      s.posted = s.posted.slice(-200);
      const data = JSON.stringify(s, null, 2);
      writing = writing.then(async () => {
        await writeFile(`${path}.tmp`, data);
        await rename(`${path}.tmp`, path);
      });
      return writing;
    },
  };
}
