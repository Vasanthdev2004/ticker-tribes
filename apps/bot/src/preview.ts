/**
 * Prints what the bot would say, from a live indexer, without Telegram. For checking posts before they go out.
 *   INDEXER_URL=http://localhost:42069 APP_URL=https://… pnpm --filter bot preview [0xWallet] [TICKER]
 */
import { type ChatInfo, type Deps, handleCommand, postText } from "./commands";
import { httpIndexer } from "./indexer";
import { memoryStore } from "./store";

const [wallet, ticker] = process.argv.slice(2);
const deps: Deps = {
  indexer: httpIndexer(process.env.INDEXER_URL ?? "http://localhost:42069"),
  store: memoryStore(),
  links: { app: (process.env.APP_URL ?? "https://tickertribes.example").replace(/\/$/, "") },
};
const group: ChatInfo = { chatId: "preview-group", isGroup: true, isAdmin: true };
const show = (title: string, text: string | null) => console.log(`\n───── ${title} ─────\n${text ?? "(nothing to post)"}`);

if (ticker) show(`/adopt ${ticker}`, await handleCommand("adopt", ticker, group, deps));
for (const c of ["armies", "army", "war", "stats"]) show(`/${c}`, await handleCommand(c, c === "army" ? (ticker ?? "NVDA") : "", group, deps));
if (wallet) {
  show(`/me ${wallet}`, await handleCommand("me", wallet, group, deps));
  show(`/recruit ${wallet}`, await handleCommand("recruit", wallet, group, deps));
}
const now = Math.floor(Date.now() / 1000);
show("daily report", await postText({ key: "preview", kind: "daily", since: now - 86_400 }, ticker, deps));
show("war post", await postText({ key: "preview", kind: "war-final" }, ticker, deps));
