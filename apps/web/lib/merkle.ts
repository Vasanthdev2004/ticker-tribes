/**
 * Custom Merkle tree implementation for WhoCasted? prize distribution.
 *
 * ## Leaf format decision
 *
 * The WhoCastedPot contract (contracts/src/WhoCastedPot.sol, line 195) computes:
 *
 *   bytes32 leaf = keccak256(abi.encodePacked(msg.sender, amount));
 *
 * This is a SINGLE keccak256 of a tightly packed (address ++ uint256) encoding.
 *
 * The OpenZeppelin JS `StandardMerkleTree` uses a DOUBLE-hash:
 *   keccak256(bytes.concat(keccak256(abi.encode(addr, amount))))
 * which is NOT compatible with the contract.
 *
 * ## Solution
 *
 * We build a custom tree that:
 * 1. Hashes leaves as `keccak256(encodePacked(['address','uint256'], [wallet, amount]))`.
 *    This uses viem's encodePacked, which mirrors Solidity's `abi.encodePacked`.
 * 2. Hashes internal nodes with OZ's "sorted-pair" algorithm:
 *    `keccak256(sort(a, b).concat())` — this is exactly what OZ's `MerkleProof.verify`
 *    on-chain expects.
 *
 * ## Compatibility verification
 *
 * The Solidity `MerkleProof.verify(proof, root, leaf)` (OpenZeppelin v5) recomputes the
 * root by iterating over proof elements and at each step computing:
 *   node = keccak256(sorted_concat(current, proofElement))
 * where sorted_concat puts the smaller bytes32 first (by value comparison).
 * Our `computeRoot` function replicates this exactly.
 *
 * See `lib/__tests__/merkle.test.ts` for a self-contained byte-level verification.
 */

import { keccak256, encodePacked, concat, toBytes, toHex } from "viem";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface WinnerLeafInput {
  wallet: `0x${string}`;
  amount: bigint;
}

export interface MerkleTree {
  /** Merkle root (bytes32 hex). */
  root: `0x${string}`;
  /**
   * Sorted leaf hashes (in tree order — leaves appear at the end, sorted by
   * hash value so the tree is deterministic regardless of input order).
   */
  _leaves: `0x${string}`[];
  /** The original inputs, kept for proof generation. */
  _inputs: WinnerLeafInput[];
}

// ─── Leaf hashing ─────────────────────────────────────────────────────────────

/**
 * Compute the leaf hash exactly as the contract does:
 *   keccak256(abi.encodePacked(address, uint256))
 */
export function leafHash(wallet: `0x${string}`, amount: bigint): `0x${string}` {
  return keccak256(encodePacked(["address", "uint256"], [wallet, amount]));
}

// ─── Internal node hashing (mirrors OZ MerkleProof) ─────────────────────────

/**
 * Hash two child nodes together using OZ's sorted-pair algorithm.
 * This matches what `MerkleProof.verify` does on-chain.
 *
 *   keccak256(abi.encodePacked(sort(a, b)))
 *
 * "sort" here means lexicographic comparison of the bytes32 values, smaller first.
 */
function nodeHash(a: `0x${string}`, b: `0x${string}`): `0x${string}` {
  const aBuf = toBytes(a);
  const bBuf = toBytes(b);
  // Lexicographic comparison — identical to OZ's bytes32 sort in Solidity
  let cmp = 0;
  for (let i = 0; i < 32; i++) {
    cmp = aBuf[i] - bBuf[i];
    if (cmp !== 0) break;
  }
  const [first, second] = cmp <= 0 ? [aBuf, bBuf] : [bBuf, aBuf];
  return keccak256(toHex(concat([first, second])));
}

// ─── Tree construction ────────────────────────────────────────────────────────

/**
 * Build a Merkle tree from winner leaf inputs.
 *
 * Leaves are sorted by their hash value before building so the tree is
 * deterministic regardless of the input order.
 *
 * @param inputs  Array of { wallet, amount } pairs (no duplicates expected).
 * @returns       { root, _leaves, _inputs } — root is the bytes32 merkle root.
 */
export function buildMerkleTree(inputs: WinnerLeafInput[]): MerkleTree {
  if (inputs.length === 0) {
    throw new Error("buildMerkleTree: cannot build tree from empty input");
  }

  // Compute all leaf hashes
  const hashed = inputs.map((inp) => ({
    input: inp,
    hash: leafHash(inp.wallet, inp.amount),
  }));

  // Sort leaves by hash value (deterministic ordering)
  hashed.sort((a, b) => {
    const aBuf = toBytes(a.hash);
    const bBuf = toBytes(b.hash);
    for (let i = 0; i < 32; i++) {
      if (aBuf[i] !== bBuf[i]) return aBuf[i] - bBuf[i];
    }
    return 0;
  });

  const sortedLeafHashes = hashed.map((h) => h.hash);
  const sortedInputs = hashed.map((h) => h.input);

  // Build binary tree bottom-up (same structure as OZ's core makeMerkleTree)
  // Tree array: index 0 is root, leaves are at the end.
  const n = sortedLeafHashes.length;
  const tree: `0x${string}`[] = new Array(2 * n - 1);

  // Place leaves at the end of the array (right-to-left)
  for (let i = 0; i < n; i++) {
    tree[tree.length - 1 - i] = sortedLeafHashes[i];
  }

  // Build internal nodes bottom-up
  for (let i = tree.length - 1 - n; i >= 0; i--) {
    const left = 2 * i + 1;
    const right = 2 * i + 2;
    tree[i] = nodeHash(tree[left], tree[right]);
  }

  return {
    root: tree[0],
    _leaves: sortedLeafHashes,
    _inputs: sortedInputs,
  };
}

// ─── Proof generation ─────────────────────────────────────────────────────────

/**
 * Generate a Merkle proof for a specific wallet+amount pair.
 *
 * @param tree    The tree returned by buildMerkleTree.
 * @param wallet  The wallet address to generate a proof for.
 * @param amount  The USDC amount allocated to that wallet.
 * @returns       Array of bytes32 sibling hashes (the proof).
 * @throws        If the wallet/amount pair is not in the tree.
 */
export function getProof(
  tree: MerkleTree,
  wallet: `0x${string}`,
  amount: bigint
): `0x${string}`[] {
  const target = leafHash(wallet, amount);

  // Find the leaf index in sorted order
  const leafIdx = tree._leaves.findIndex((h) => h === target);
  if (leafIdx === -1) {
    throw new Error(
      `getProof: wallet ${wallet} with amount ${amount} not found in tree`
    );
  }

  // Reconstruct the tree array for proof traversal
  const n = tree._leaves.length;
  const treeArr: `0x${string}`[] = new Array(2 * n - 1);
  for (let i = 0; i < n; i++) {
    treeArr[treeArr.length - 1 - i] = tree._leaves[i];
  }
  for (let i = treeArr.length - 1 - n; i >= 0; i--) {
    treeArr[i] = nodeHash(treeArr[2 * i + 1], treeArr[2 * i + 2]);
  }

  // The leaf's position in treeArr: leaves are placed right-to-left at the end
  // leaf at sortedIndex leafIdx → treeArr position = treeArr.length - 1 - leafIdx
  let idx = treeArr.length - 1 - leafIdx;

  const proof: `0x${string}`[] = [];
  while (idx > 0) {
    // Sibling index: if idx is odd → sibling is idx+1; if even → idx-1
    const siblingIdx = idx % 2 === 1 ? idx + 1 : idx - 1;
    proof.push(treeArr[siblingIdx]);
    // Move to parent
    idx = Math.floor((idx - 1) / 2);
  }

  return proof;
}

// ─── Proof verification (TypeScript port for testing) ─────────────────────────

/**
 * Verify a Merkle proof — mirrors OZ's MerkleProof.verify on-chain.
 * Use this in tests and in proof-lookup routes to validate without a contract call.
 *
 * @param proof   The proof array from getProof.
 * @param root    The merkle root.
 * @param wallet  The claimant wallet.
 * @param amount  The claimed amount.
 * @returns       true if the proof is valid.
 */
export function verifyProof(
  proof: `0x${string}`[],
  root: `0x${string}`,
  wallet: `0x${string}`,
  amount: bigint
): boolean {
  let current = leafHash(wallet, amount);
  for (const sibling of proof) {
    current = nodeHash(current, sibling);
  }
  return current === root;
}

// ─── Serialisation helpers (for DB storage) ───────────────────────────────────

export interface SerializedLeaf {
  wallet: string;
  amount: string; // bigint serialised as decimal string
}

export function serializeLeaves(inputs: WinnerLeafInput[]): SerializedLeaf[] {
  return inputs.map((inp) => ({
    wallet: inp.wallet,
    amount: inp.amount.toString(),
  }));
}

export function deserializeLeaves(leaves: SerializedLeaf[]): WinnerLeafInput[] {
  return leaves.map((l) => ({
    wallet: l.wallet as `0x${string}`,
    amount: BigInt(l.amount),
  }));
}
