import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { type ChatInfo, type Deps, handleCommand, postText } from "../src/commands";
import { fileStore, memoryStore } from "../src/store";
import { A1, WAR1, fakeIndexer, finalWar } from "./fixtures";

const links = { app: "https://tickertribes.example" };
const group: ChatInfo = { chatId: "-100", isGroup: true, isAdmin: true };
const groupMember: ChatInfo = { ...group, isAdmin: false };
const dm: ChatInfo = { chatId: "42", isGroup: false, isAdmin: true };

function deps(overrides: Partial<Deps> = {}): Deps {
  return { indexer: fakeIndexer({ now: WAR1, war: finalWar, next: null }), store: memoryStore(), links, ...overrides };
}

describe("handleCommand", () => {
  it("subscribes on /start and unsubscribes on /stop", async () => {
    const d = deps();
    await handleCommand("start", "", dm, d);
    expect(d.store.get().chats["42"]).toEqual({ subscribed: true });
    await handleCommand("stop", "", dm, d);
    expect(d.store.get().chats["42"]!.subscribed).toBe(false);
  });

  it("lets only group admins adopt a known army", async () => {
    const d = deps();
    expect(await handleCommand("adopt", "NVDA", groupMember, d)).toBe("Only group admins can adopt an army.");
    expect(await handleCommand("adopt", "NVDA", dm, d)).toContain("Add me to a group");
    expect(await handleCommand("adopt", "DOGE", group, d)).toContain("Which army?");
    expect(await handleCommand("adopt", "nvda", group, d)).toContain("<b>NVDA Army</b>");
    expect(d.store.get().chats["-100"]).toEqual({ subscribed: true, adopted: "NVDA" });
    await handleCommand("unadopt", "", group, d);
    expect(d.store.get().chats["-100"]!.adopted).toBeUndefined();
  });

  it("uses the adopted army for /army and recruit links", async () => {
    const d = deps();
    await handleCommand("adopt", "TSLA", group, d);
    expect(await handleCommand("army", "", group, d)).toContain("<b>TSLA Army</b> · #2 of the armies");
    expect(await handleCommand("recruit", A1, group, d)).toContain(`/army/TSLA?ref=${A1}`);
  });

  it("validates addresses for /me", async () => {
    const d = deps();
    expect(await handleCommand("me", "bob", dm, d)).toContain("Send your wallet address");
    expect(await handleCommand("me", A1, dm, d)).toContain("NVDA Army · Soldier #1");
    expect(await handleCommand("me", "0x" + "1".repeat(40), dm, d)).toContain("has not enlisted yet");
  });

  it("answers an unknown army", async () => {
    expect(await handleCommand("army", "<x>", dm, deps())).toBe("No &lt;X&gt; Army. Try /armies.");
  });
});

describe("postText", () => {
  it("fetches shared data once for many chats", async () => {
    let calls = 0;
    const d = deps({
      indexer: fakeIndexer({ now: WAR1, war: finalWar, next: null }, {
        armies: async () => {
          calls++;
          return (await fakeIndexer({ now: 0, war: null, next: null }).armies());
        },
      }),
    });
    const cache = new Map();
    const post = { key: "daily:x", kind: "daily" as const, since: 0 };
    await postText(post, "NVDA", d, cache);
    await postText(post, undefined, d, cache);
    expect(calls).toBe(1);
  });

  it("writes the final war table", async () => {
    const text = await postText({ key: "k", kind: "war-final" }, undefined, deps());
    expect(text).toContain("TSLA Army wins.");
  });
});

describe("fileStore", () => {
  it("persists state across restarts", async () => {
    const path = join(await mkdtemp(join(tmpdir(), "bot-")), "state.json");
    const a = await fileStore(path);
    await a.update((s) => {
      s.chats["1"] = { subscribed: true, adopted: "NVDA" };
      s.posted.push("daily:2026-11-25");
    });
    const b = await fileStore(path);
    expect(b.get()).toEqual({ chats: { "1": { subscribed: true, adopted: "NVDA" } }, posted: ["daily:2026-11-25"] });
    expect(JSON.parse(await readFile(path, "utf8")).posted).toEqual(["daily:2026-11-25"]);
  });
});
