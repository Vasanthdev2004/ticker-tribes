import { NeynarCast } from "./neynar";
import { selectRandomCasts, pickDecoys } from "./casts";
import { getDayId } from "./utils";

export interface Question {
  castHash: string;
  castText: string;
  correctFid: number;
  correctUsername: string;
  options: {
    fid: number;
    username: string;
  }[];
}

export interface GeneratedRound {
  dayId: number;
  questions: Question[];
}

export function generateRound(
  allCasts: NeynarCast[],
  questionCount: number = 10
): GeneratedRound {
  const selectedCasts = selectRandomCasts(allCasts, questionCount);

  const questions: Question[] = selectedCasts.map((cast) => {
    const decoys = pickDecoys(allCasts, cast, 3);

    const options = [
      { fid: cast.authorFid, username: cast.authorUsername },
      ...decoys.fids.map((fid, i) => ({
        fid,
        username: decoys.usernames[i],
      })),
    ];

    const shuffled = options.sort(() => Math.random() - 0.5);

    return {
      castHash: cast.hash,
      castText: cast.text,
      correctFid: cast.authorFid,
      correctUsername: cast.authorUsername,
      options: shuffled,
    };
  });

  return {
    dayId: getDayId(),
    questions,
  };
}
