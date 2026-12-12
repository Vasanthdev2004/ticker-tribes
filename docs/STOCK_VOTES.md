# Upcoming army votes

Anyone can choose one upcoming stock in the directory, change that choice or withdraw it. Each browser cookie represents a single ballot. Voting is advisory. It never sends a transaction, grants membership or adds a stock to the registry.

## Deployment

Apply [stock-votes.sql](../apps/web/lib/db/stock-votes.sql) once to the **web app's Postgres database** before rolling out the directory. The script only creates two tables and an index. Running it again preserves existing ballots. The web app uses the same server-side `DATABASE_URL` and `SESSION_SECRET` (at least 32 characters) as the rest of the site. The server does not run migrations on requests.

When the database, secret or migration is missing, voting returns an unavailable response. Production never falls back to local files. In development without a database, the server stores ballots under the ignored `apps/web/data/stock-votes/` directory. Use `STOCK_VOTES_DIR` to isolate a local test run. Development without a secret uses a random cookie key without a seal.

## API

- `GET /api/stocks/votes` sets a browser cookie if needed and returns `{ counts, choice }`. Counts use lowercase token contract addresses. An omitted address has zero votes. The caller's choice is an address or `null`.
- `POST /api/stocks/votes` accepts same-origin JSON with exactly one field, `choice`. Send an upcoming token's contract address to select it, or `null` to withdraw. The response has the same shape as GET. Both responses are private and uncached.
- A stock must be eligible when a vote is cast. The API rejects unlisted or already active choices with HTTP 409 and returns 503 if eligibility cannot be verified. Withdrawal still works during a catalog outage. Old choices stay in storage when a stock activates. Only upcoming stocks participate in the poll.
- A missing or invalid cookie returns 428. Load the ballot again before retrying. Error responses contain `{ error }`.

## Privacy and limits

The HTTP-only, same-site cookie expires after a year. Production seals it with the session secret. Postgres stores a digest of the random voter key and a stock address. Overwriting a choice updates that row and withdrawal deletes it. Clearing cookies, switching browsers or rotating the secret can orphan a ballot. Counts measure browser preferences and cannot establish a number of people or verified holders.

On Vercel, the Postgres limit allows 20 eligible submissions or withdrawals per minute per network address. The app stores a keyed digest that changes every minute, with no raw IP in the voting tables. The next submission cleans up buckets older than ten minutes. Outside Vercel the database limit uses the browser key. Exceeding the limit returns 429 without changing the ballot. Local file storage is for development and has no network limit.
