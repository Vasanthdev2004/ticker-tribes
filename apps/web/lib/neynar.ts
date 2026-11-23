import { NeynarAPIClient } from "@neynar/nodejs-sdk";

let client: NeynarAPIClient | undefined;

/** Created on first use, so the build needs no NEYNAR_API_KEY; only the calls below do. */
export const neynar = new Proxy({} as NeynarAPIClient, {
  get(_, key) {
    if (!client) {
      if (!process.env.NEYNAR_API_KEY) throw new Error("NEYNAR_API_KEY is not set");
      client = new NeynarAPIClient(process.env.NEYNAR_API_KEY);
    }
    const value = Reflect.get(client, key);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

export interface NeynarUser {
  fid: number;
  username: string;
  displayName: string;
  pfpUrl: string;
  followerCount: number;
  followingCount: number;
}

export interface NeynarCast {
  hash: string;
  text: string;
  authorFid: number;
  authorUsername: string;
  authorDisplayName: string;
  authorPfpUrl: string;
  reactions: {
    likesCount: number;
    recastsCount: number;
    repliesCount: number;
  };
  timestamp: Date;
}

export async function getUserByWallet(
  walletAddress: string
): Promise<NeynarUser | null> {
  try {
    const response = await neynar.fetchBulkUsersByEthereumAddress([
      walletAddress,
    ]);
    const users = Object.values(response)[0];
    if (!users || users.length === 0) return null;
    const user = users[0];
    return {
      fid: user.fid,
      username: user.username,
      displayName: user.display_name || user.username,
      pfpUrl: user.pfp_url || "",
      followerCount: user.follower_count,
      followingCount: user.following_count,
    };
  } catch {
    return null;
  }
}

export async function getFollowingFids(fid: number): Promise<number[]> {
  try {
    const response = await neynar.fetchUserFollowing(fid, { limit: 1000 });
    return response.result.users.map((u) => u.fid);
  } catch {
    return [];
  }
}

/**
 * Fetch casts from popular channels using Neynar's fetchFeedByChannelIds.
 * Returns casts in NeynarCast format, sorted by likes descending so the
 * most-reacted content is available for game use.
 */
export async function fetchChannelCasts(
  channelIds: string[],
  options: {
    limit?: number;
    minReactions?: number;
    minAgeDays?: number;
  } = {}
): Promise<NeynarCast[]> {
  const { limit = 100, minReactions = 10, minAgeDays = 7 } = options;

  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - minAgeDays);

  try {
    const response = await neynar.fetchFeedByChannelIds(channelIds, {
      withRecasts: false,
      withReplies: false,
      limit: Math.min(limit, 100),
    });

    const allCasts: NeynarCast[] = [];
    for (const cast of response.casts) {
      const likesCount = cast.reactions?.likes_count ?? 0;
      const castDate = new Date(cast.timestamp);

      if (
        likesCount >= minReactions &&
        castDate <= cutoffDate && // must be at least minAgeDays old
        cast.text &&
        cast.text.length > 20 &&
        !cast.text.startsWith("@")
      ) {
        allCasts.push({
          hash: cast.hash,
          text: cast.text,
          authorFid: cast.author.fid,
          authorUsername: cast.author.username,
          authorDisplayName: cast.author.display_name || cast.author.username,
          authorPfpUrl: cast.author.pfp_url || "",
          reactions: {
            likesCount,
            recastsCount: cast.reactions?.recasts_count ?? 0,
            repliesCount: cast.replies?.count ?? 0,
          },
          timestamp: castDate,
        });
      }
    }

    // Sort by reaction count descending (weighted by reactions per PRD §8)
    allCasts.sort((a, b) => b.reactions.likesCount - a.reactions.likesCount);

    return allCasts;
  } catch {
    return [];
  }
}

export async function getCastsByFids(
  fids: number[],
  options: {
    limit?: number;
    minReactions?: number;
    maxAgeDays?: number;
  } = {}
): Promise<NeynarCast[]> {
  const { limit = 100, minReactions = 5, maxAgeDays = 30 } = options;
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - maxAgeDays);

  try {
    const allCasts: NeynarCast[] = [];

    for (const fid of fids.slice(0, 20)) {
      try {
        const resp = await neynar.fetchCastsForUser(fid, { limit: 50 });
        for (const cast of resp.casts) {
          const totalReactions = cast.reactions?.likes_count || 0;
          const castDate = new Date(cast.timestamp);

          if (
            totalReactions >= minReactions &&
            castDate >= cutoffDate &&
            cast.text.length > 20 &&
            !cast.text.startsWith("@")
          ) {
            allCasts.push({
              hash: cast.hash,
              text: cast.text,
              authorFid: cast.author.fid,
              authorUsername: cast.author.username,
              authorDisplayName:
                cast.author.display_name || cast.author.username,
              authorPfpUrl: cast.author.pfp_url || "",
              reactions: {
                likesCount: totalReactions,
                recastsCount: cast.reactions?.recasts_count || 0,
                repliesCount: cast.replies?.count || 0,
              },
              timestamp: castDate,
            });
          }
        }
      } catch {
        continue;
      }
    }

    return allCasts;
  } catch {
    return [];
  }
}
