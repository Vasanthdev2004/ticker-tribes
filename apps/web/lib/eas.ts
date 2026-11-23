import { EAS, SchemaEncoder } from "@ethereum-attestation-service/eas-sdk";

const EAS_CONTRACT = "0x4200000000000000000000000000000000000021"; // Base
const SCHEMA_UID = process.env.EAS_SCHEMA_UID || "";

const schemaEncoder = new SchemaEncoder(
  "address wallet,uint256 dayId,uint8 score,uint256 timestamp,bytes32 roundHash"
);

export interface RoundAttestationData {
  wallet: string;
  dayId: number;
  score: number;
  timestamp: number;
  roundHash: string;
}

export function encodeAttestationData(data: RoundAttestationData): string {
  return schemaEncoder.encodeData([
    { name: "wallet", value: data.wallet, type: "address" },
    { name: "dayId", value: data.dayId, type: "uint256" },
    { name: "score", value: data.score, type: "uint8" },
    { name: "timestamp", value: data.timestamp, type: "uint256" },
    { name: "roundHash", value: data.roundHash, type: "bytes32" },
  ]);
}

export async function issueRoundAttestation(
  data: RoundAttestationData
): Promise<string | null> {
  if (!process.env.ATTESTER_PRIVATE_KEY || !SCHEMA_UID) {
    console.warn("EAS not configured — skipping attestation");
    return null;
  }

  try {
    const eas = new EAS(EAS_CONTRACT);
    const encoded = encodeAttestationData(data);

    const tx = await eas.attest({
      schema: SCHEMA_UID,
      data: {
        recipient: data.wallet,
        expirationTime: BigInt(0),
        revocable: false,
        data: encoded,
      },
    });

    const result = await tx.wait();
    return result;
  } catch (error) {
    console.error("EAS attestation error:", error);
    return null;
  }
}
