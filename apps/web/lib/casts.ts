import { NeynarCast } from "./neynar";

const SIGNATURE_PATTERNS = [
  /\bgm\b/i,
  /\bwagmi\b/i,
  /\blfg\b/i,
  /\bngmi\b/i,
  /^[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}\u{2702}-\u{27B0}\u{24C2}-\u{1F251}\s]*$/u,
];

const MIN_CAST_LENGTH = 30;
const MAX_CAST_LENGTH = 300;

export function filterCasts(casts: NeynarCast[]): NeynarCast[] {
  return casts.filter((cast) => {
    if (!cast.text || cast.text.length < MIN_CAST_LENGTH) return false;
    if (cast.text.length > MAX_CAST_LENGTH) return false;
    if (cast.text.startsWith("@")) return false;

    for (const pattern of SIGNATURE_PATTERNS) {
      if (pattern.test(cast.text)) return false;
    }

    const alphaChars = cast.text.replace(/[^a-zA-Z]/g, "");
    if (alphaChars.length < 15) return false;

    return true;
  });
}

export function selectRandomCasts(
  casts: NeynarCast[],
  count: number
): NeynarCast[] {
  const shuffled = [...casts].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

export function pickDecoys(
  allCasts: NeynarCast[],
  correctCast: NeynarCast,
  count: number = 3
): { fids: number[]; usernames: string[] } {
  const otherAuthors = allCasts
    .filter((c) => c.authorFid !== correctCast.authorFid)
    .reduce(
      (acc, cast) => {
        if (!acc.some((a) => a.fid === cast.authorFid)) {
          acc.push({
            fid: cast.authorFid,
            username: cast.authorUsername,
          });
        }
        return acc;
      },
      [] as { fid: number; username: string }[]
    );

  const shuffled = otherAuthors.sort(() => Math.random() - 0.5);
  const decoys = shuffled.slice(0, count);

  return {
    fids: decoys.map((d) => d.fid),
    usernames: decoys.map((d) => d.username),
  };
}
