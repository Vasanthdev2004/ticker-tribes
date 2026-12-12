import { randomBytes } from "node:crypto";
import { BASE_CHAIN_ID, MIN_ACTIVE_USD_MICROS } from "@ticker-tribes/shared";
import { isAddress, type Address, type Hex } from "viem";
import { cupClient, checkStockAt, CUP_PUBLIC_RPC, holdingAt, type CupClient } from "../cups/chain";
import { RaceError } from "../race/rules";
import { VERSION } from "../../public/race/relay-core.js";
import { code, digest, finish, leg, message, nextWeekend, publicName, reference, ticketValid, type Ticket } from "./rules";
import { invitation, put, read } from "./store";

const client = () => cupClient(process.env.CUP_BASE_RPC_URL || CUP_PUBLIC_RPC);
type Body = Record<string, unknown>;

async function eligibility(rpc: CupClient, wallet: Address, block: bigint, timestamp: bigint) {
  await checkStockAt(rpc, reference, block, timestamp);
  const [raw, value] = await holdingAt(rpc, reference, wallet, block);
  if (value < MIN_ACTIVE_USD_MICROS) throw new RaceError("This wallet did not hold $1 of NVDAc at the finalized block. Your drive is still saved on this device.", 403);
  return { raw: raw.toString(), valueUsdMicros: value.toString() };
}

export async function prepare(origin: string, input: Body, rpc = client()) {
  const name = publicName(input.name);
  if (typeof input.wallet !== "string" || !isAddress(input.wallet, { strict: false })) throw new RaceError("Connect your Base wallet.");
  const wallet = input.wallet.toLowerCase() as Address;
  const inputs = input.inputs;
  leg(inputs);
  const [chain, block] = await Promise.all([rpc.getChainId(), rpc.getBlock({ blockTag: "finalized" })]);
  if (chain !== BASE_CHAIN_ID || !block.hash) throw new RaceError("Waiting for Base finality.", 503);
  await eligibility(rpc, wallet, block.number, block.timestamp);
  const issued = Date.now();
  const ticket: Ticket = {
    origin, name, wallet, version: VERSION, nonce: randomBytes(12).toString("hex"), issued, expires: issued + 600_000,
    registry: reference.registry, hash: block.hash, block: String(block.number), digest: digest(inputs as string),
  };
  await put("tickets", ticket.nonce, ticket);
  return { nonce: ticket.nonce, message: message(ticket) };
}

export async function publish(origin: string, input: Body, rpc = client()) {
  const id = code(input.nonce);
  const t = await read("tickets", id);
  if (!t) throw new RaceError("Request a fresh captain signature.", 410);
  if (typeof input.signature !== "string" || !/^0x(?:[a-f0-9]{2}){1,4096}$/i.test(input.signature)) throw new RaceError("Missing captain signature.");
  const signature = input.signature as Hex;
  const inputs = input.inputs;
  if (typeof inputs !== "string") throw new RaceError("Missing drive.");
  ticketValid(t, origin, inputs, Date.now());
  const existing = await read("passes", id);
  if (existing?.proof.signature === signature) return { id };
  const blockNumber = BigInt(t.block);
  const [chain, head, block] = await Promise.all([
    rpc.getChainId(), rpc.getBlock({ blockTag: "finalized" }), rpc.getBlock({ blockNumber }),
  ]);
  if (chain !== BASE_CHAIN_ID || head.number < blockNumber || block.hash !== t.hash)
    throw new RaceError("Waiting for the same finalized Base block.", 503);
  const text = message(t);
  if (!await rpc.verifyMessage({ address: t.wallet, message: text, signature, blockNumber }))
    throw new RaceError("The signature does not match this captain and drive.", 403);
  const balance = await eligibility(rpc, t.wallet, blockNumber, block.timestamp);
  ticketValid(t, origin, inputs, Date.now());
  await put("passes", id, {
    id, inputs, leg: leg(inputs), proof: { ...t, ...balance, signature, message: text }, until: nextWeekend(Date.now()),
  });
  return { id };
}

export async function complete(origin: string, input: Body) {
  const pass = await invitation(code(input.id), origin);
  if (typeof input.inputs !== "string") throw new RaceError("Missing second leg.");
  const result = finish(pass, publicName(input.name), input.inputs);
  return put("results", result.id, result);
}

export async function view(origin: string, id: string, run?: string | null) {
  const pass = await invitation(code(id), origin);
  const result = run ? await read("results", code(run)) : null;
  if (run && (!result || result.pass !== pass.id || result.version !== VERSION)) throw new RaceError("That finish does not belong to this handoff.", 404);
  return { pass, result };
}
