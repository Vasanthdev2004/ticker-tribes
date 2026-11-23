import { index, onchainTable, primaryKey } from "ponder";

/** Raw balance of one stock token for one account. Raw amounts never change for splits or dividends. */
export const balance = onchainTable(
  "balance",
  (t) => ({
    token: t.hex().notNull(),
    account: t.hex().notNull(),
    raw: t.bigint().notNull(),
    updatedAt: t.integer().notNull(),
  }),
  (table) => ({
    pk: primaryKey({ columns: [table.token, table.account] }),
    accountIdx: index().on(table.account),
    tokenRawIdx: index().on(table.token, table.raw),
  }),
);

/** Running totals per stock token. */
export const tokenStat = onchainTable("token_stat", (t) => ({
  token: t.hex().primaryKey(),
  ticker: t.text().notNull(),
  /** Accounts with a non-zero raw balance. The $1 army rule is applied by the app, with live prices. */
  holderCount: t.integer().notNull(),
  transferCount: t.integer().notNull(),
}));

/** Every transfer, for the public pages and the stats page (each row links to Basescan). */
export const transfer = onchainTable(
  "transfer",
  (t) => ({
    /** `${txHash}-${logIndex}` */
    id: t.text().primaryKey(),
    token: t.hex().notNull(),
    from: t.hex().notNull(),
    to: t.hex().notNull(),
    raw: t.bigint().notNull(),
    txHash: t.hex().notNull(),
    blockNumber: t.bigint().notNull(),
    timestamp: t.integer().notNull(),
  }),
  (table) => ({
    tokenTimeIdx: index().on(table.token, table.timestamp),
    toIdx: index().on(table.to),
    fromIdx: index().on(table.from),
  }),
);
