// A host's release page for one Drop. Run it on a server the host controls:
//
//   DROP_PROOF_URL=https://ticker-tribes.vercel.app/api/drops/<id>   the Drop's public proof
//   DROP_RULES_HASH=0x...                                            the fingerprint the host agreed to (pin it)
//   RELEASE_FILE=./release.md                                        what to serve once both groups show up
//   BASE_RPC_URL=https://...                                         the host's own Base RPC (default: publicnode)
//   HOST_ROLE=cohost                                                 only for the second host of a co-hosted Drop
//   PORT=8787
//
// The release file never leaves this server until this server's own check of the proof clears. /status.json says
// "serving" only when the check has cleared and the release file can be read, so a Drop page never shows a release
// as delivered while this page would fail to serve it.
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { baseClient, verifyDrop } from "./verify.mjs";

const { DROP_PROOF_URL, DROP_RULES_HASH, RELEASE_FILE } = process.env;
const RPC = process.env.BASE_RPC_URL || "https://base-rpc.publicnode.com";
const PORT = Number(process.env.PORT || 8787);
if (!DROP_PROOF_URL || !DROP_RULES_HASH || !RELEASE_FILE) {
  console.error("Set DROP_PROOF_URL, DROP_RULES_HASH and RELEASE_FILE.");
  process.exit(1);
}

// a page that could never serve its release should not start at all
try {
  await readFile(RELEASE_FILE, "utf8");
} catch (error) {
  console.error("RELEASE_FILE cannot be read: " + (error instanceof Error ? error.message : String(error)));
  process.exit(1);
}

/** The release as it is now, or null when the file cannot be read (moved, deleted, permissions). */
const readRelease = () => readFile(RELEASE_FILE, "utf8").catch(() => null);

const client = baseClient(RPC);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
let cached = { at: 0, value: null };

/** One check at a time, kept 20 seconds; once cleared it stays cleared (the snapshot is fixed, entries only grow). */
async function check() {
  if (cached.value?.verdict.cleared || (cached.value && Date.now() - cached.at < 20_000)) return cached.value;
  const response = await fetch(DROP_PROOF_URL, { signal: AbortSignal.timeout(15_000), headers: { accept: "application/json" } });
  if (!response.ok) throw new Error("The proof could not be fetched (" + response.status + ").");
  const proof = await response.json();
  const verdict = await verifyDrop(proof, { client, pinnedRulesHash: DROP_RULES_HASH });
  cached = { at: Date.now(), value: { proof, verdict } };
  return cached.value;
}

const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#fff;color:#0a0b0d}main{max-width:720px;margin:0 auto;padding:64px 24px}
h1{font-size:40px;line-height:1.05;letter-spacing:-.03em;margin:8px 0 16px}.k{font:13px ui-monospace,monospace;color:#5b616e}
.box{padding:24px;border-radius:20px;background:#eef0f3;margin:24px 0}.open{background:#66c800}.n{font:600 28px system-ui}pre{white-space:pre-wrap;font:15px/1.6 ui-monospace,monospace}
a{color:#0000ff}</style></head><body><main>${body}</main></body></html>`;

createServer(async (req, res) => {
  // /status.json is public and readable from any page, so the Drop page can show "Delivered" from the host's own word
  const send = (status, type, body) => { res.writeHead(status, { "content-type": type, "cache-control": "no-store", "access-control-allow-origin": "*" }); res.end(body); };
  try {
    const { proof, verdict } = await check();
    const rules = proof.rules;
    // a co-hosted Drop has two hosts on one proof; this page shows the one it is run by
    const me = process.env.HOST_ROLE === "cohost" && rules.coHost ? { name: rules.coHost.name, title: rules.coHost.release.title } : { name: rules.host.name, title: rules.release.title };
    if (new URL(req.url, "http://x").pathname === "/status.json") {
      const serving = verdict.cleared && (await readRelease()) !== null;
      return send(200, "application/json", JSON.stringify({ cleared: verdict.cleared, serving, counts: verdict.counts, targets: verdict.targets, problems: verdict.problems }));
    }
    const lanes = ["a", "b"].map((k) => `<p class="n">${esc(rules.lanes[k].name)}: ${verdict.counts[k]} of ${verdict.targets[k]} <span class="k">${esc(rules.lanes[k].symbol)} holders, checked by this server</span></p>`).join("");
    const head = `<p class="k">${esc(me.name)} · release page</p><h1>${esc(me.title)}</h1>`;
    const foot = `<p class="k">Checked against Base block #${rules.snapshotBlock} through this server's own RPC. <a href="${esc(rules.origin)}/drops/${esc(rules.id)}">The Drop</a></p>`;
    if (!verdict.cleared) {
      return send(200, "text/html; charset=utf-8", page("Locked: " + me.title, `${head}<div class="box"><p><b>Locked.</b> This opens when both groups reach their target.</p>${lanes}${verdict.problems.map((p) => `<p class="k">${esc(p)}</p>`).join("")}</div>${foot}`));
    }
    const release = await readRelease();
    if (release === null) {
      console.error("Cleared, but RELEASE_FILE cannot be read: " + RELEASE_FILE);
      throw new Error("Both groups showed up, but this page cannot read its release file right now.");
    }
    send(200, "text/html; charset=utf-8", page(me.title, `${head}<div class="box open"><p><b>Released.</b> Both groups showed up.</p>${lanes}</div><pre>${esc(release)}</pre>${foot}`));
  } catch (error) {
    send(503, "text/html; charset=utf-8", page("Unavailable", `<h1>The release check is unavailable</h1><p>${esc(error instanceof Error ? error.message : "Try again shortly.")}</p><p>The release stays locked until the check runs.</p>`));
  }
}).listen(PORT, () => console.log("Drop host page on http://localhost:" + PORT));
