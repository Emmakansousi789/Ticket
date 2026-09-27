# TestFlight runbook

Everything needed to go from "production login is 500" to "testers are using the
app on a real device", in order. No secrets go in this file.

---

## 0. Before anything: Render's Shell is not available on the free tier

Render's docs list Shell and SSH support by service type:

| Service type            | Dashboard shell | SSH |
| ----------------------- | --------------- | --- |
| **Free web service**    | ❌              | ❌  |
| Paid web service        | 🟢              | 🟢  |
| Private service         | 🟢              | 🟢  |
| Background worker       | 🟢              | 🟢  |

So on the free plan there is no Shell tab to type into. Run the four steps below
from your own terminal instead, with the connection string in a local file that
never enters the repo.

### Why a local file, and why `NODE_ENV=production`

`api/src/config/env.ts` calls `dotenv.config({ override: NODE_ENV !== "production" })`.
In development a checked-in `.env` **overrides** your shell. Running
`DATABASE_URL=... npm run migrate` in development mode would therefore silently
migrate the **local Docker database** and leave production just as broken.
`NODE_ENV=production` in the file below is what prevents that — do not drop it.

Node's `--env-file` does **not** override variables already exported in your
shell, hence `env -u PORT` on every command (this Mac leaks `PORT=0`).

---

## 1. Write the env file

Copy the production `DATABASE_URL` from Render → your service → **Environment**.
Keep it in your clipboard; the heredoc below pastes it in without echoing it.

```bash
cat > ~/.ticket-prod.env <<'EOF'
NODE_ENV=production
DATABASE_URL=PASTE_PRODUCTION_DATABASE_URL_HERE
DATABASE_SSL=require
JWT_SECRET=placeholder-not-used-by-migrate-or-seed-000000
DATA_ENCRYPTION_KEY=placeholder-not-used-by-migrate-or-seed-00000
CORS_ORIGINS=http://localhost:8081
EOF
chmod 600 ~/.ticket-prod.env
```

The two placeholder secrets only satisfy config validation. `migrate` and
`seed` never read them and never sign a token, so their values are irrelevant.
Use `DATABASE_SSL=no-verify` instead of `require` for a direct (non-pooler)
connection.

## 2. Check which migrations actually applied

```bash
cd ~/Documents/Ticket/api
env -u PORT node --env-file=$HOME/.ticket-prod.env --import tsx -e "
import('./src/db/client.ts').then(async (m) => {
  const t = await m.pool.query(\"select to_regclass('public.schema_migrations') as t\");
  if (!t.rows[0].t) { console.log('schema_migrations table: MISSING (schema was never tracked)'); }
  else {
    const r = await m.pool.query('select name from schema_migrations order by name');
    console.log('recorded migrations (' + r.rowCount + '):');
    console.log(r.rows.map((x) => '  ' + x.name).join('\n'));
  }
  const c = await m.pool.query(\"select count(*)::int as n from information_schema.columns where table_name = 'users'\");
  console.log('users columns:', c.rows[0].n, '(code expects 23)');
  const u = await m.pool.query('select email from users order by email');
  console.log('demo accounts present:', u.rows.length ? u.rows.map((x) => x.email).join(', ') : 'NONE');
  await m.pool.end();
}).catch((e) => { console.error('ERROR:', e.message); process.exit(1); });
"
```

The failure that started all this is `users columns: 9 (code expects 23)` — the
database stopped at migration 0004 while the code moved on. `/auth/login`
selects every user column, so it returned 500 for every account, verified or not.

## 3. Apply the missing migrations

```bash
env -u PORT node --env-file=$HOME/.ticket-prod.env --import tsx src/db/migrate.ts
```

Expect ~18 `[migrate] applied …` lines ending at `0022_unit_default_imperial.sql`.

**If it stops with `type "user_role" already exists`**, the schema was built
outside this runner and `schema_migrations` has no rows for the early files. Run
this instead, then repeat the command above:

```bash
env -u PORT node --env-file=$HOME/.ticket-prod.env --import tsx src/db/migrate.ts --baseline 0004_email_verification.sql
```

Set the file to the last migration step 2 showed as applied. Baselining *past*
what is really there would mark migrations applied that never ran — the one way
to make this worse.

## 4. Seed the demo accounts

```bash
env -u PORT node --env-file=$HOME/.ticket-prod.env --import tsx src/db/seed.ts
```

Look for `demo coach created` / `demo athlete created` (or `marked verified` if
they already exist). Both are created with `emailVerified: true`, so they can
log in without an email round-trip. It also seeds movements and benchmarks.

## 5. Confirm login works

```bash
for who in coach@ticket.app athlete@ticket.app; do
  echo -n "$who -> "
  curl -s -o /dev/null -w "%{http_code}\n" -X POST https://ticket-kiff.onrender.com/auth/login \
    -H 'Content-Type: application/json' -d "{\"email\":\"$who\",\"password\":\"password123\"}"
done
echo -n "wrong password -> "
curl -s -o /dev/null -w "%{http_code}\n" -X POST https://ticket-kiff.onrender.com/auth/login \
  -H 'Content-Type: application/json' -d '{"email":"coach@ticket.app","password":"nope"}'
```

You want **200, 200, 401**. A slow first call is the free plan's cold start, not
a failure.

## 6. Delete the env file

```bash
rm -f ~/.ticket-prod.env
```

It is a live production credential. It was never in the repo and never in chat.

---

## Keeping the schema from drifting again

Two separate things, and the first one is the trap:

**`render.yaml` is inert until Render applies it.** A file in the repo does
nothing for a service created from the dashboard. Check by looking for a
**Blueprint** entry under Infrastructure, or a Blueprint tab on the service.
Creating a *new* service from the blueprint would make a **second** service, not
convert the existing one.

**Even once synced, `preDeployCommand` does not run on the free tier.** Render's
docs: *"The pre-deploy command is available for paid web services, private
services, and background workers."* So the `preDeployCommand: npm run migrate`
line in `render.yaml` is currently decorative.

**Do not sync the blueprint until email is set up.** It declares
`EMAIL_PROVIDER: resend` and asks for `RESEND_API_KEY`. Syncing before that key
exists makes signup return 500 instead of quietly failing, which is worse.

Three ways to stop the drift, cheapest first:

1. **Manual (free).** Run step 3 before every deploy. Works today, costs nothing,
   depends on you remembering.
2. **GitHub Actions (free).** A workflow that runs `npm run migrate` against a
   `DATABASE_URL` stored as a repository secret whenever `api/migrations/**`
   changes. This is the real fix if the service stays on the free plan.
3. **Upgrade to Starter ($7/month).** Unlocks both the pre-deploy command and
   the Shell tab, and removes the 15-minute cold start.

---

## Build and submit

Prerequisites, all outside the codebase:

- An active **Apple Developer Program** membership (paid, annual). TestFlight is
  unavailable without it.
- An app record in App Store Connect for bundle ID `com.emmakansousi.ticket`
  (My Apps → + → New App).
- Being logged into EAS with the Expo account that **owns** the project
  (`emmakansousi` in `app.json`). A different Expo account cannot build it.

```bash
cd ~/Documents/Ticket/mobile

# 1. Authenticate with the owning Expo account.
npx eas-cli@latest login

# 2. Build. First run is interactive: it creates the Apple distribution
#    certificate, so you type yes and let it generate a CSR. ~15-25 min.
npx eas-cli@latest build --profile production
```

**That is the whole upload.** EAS Build uploads the finished `.ipa` to App Store
Connect by itself when the build succeeds — there is no separate submit step for
iOS, and `eas submit` is not needed here. (It would also fail, since
`eas.json` has no `submit` block; EAS rejects comment keys inside that block.)

Then:

1. **appstoreconnect.apple.com** → your app → **TestFlight**. The build appears
   after a few minutes of processing. Apple allows **internal** testers
   immediately (up to 100, needs no review — they just need to be App Store
   Connect users). **External** testers need a Beta Review submission first.
2. If you skipped a build number, fix it and rebuild: the production profile
   uses `appVersionSource: remote` with `autoIncrement`, so EAS handles it.

### What testers can and cannot do today

- **Can** sign in with `coach@ticket.app` / `password123` or
  `athlete@ticket.app` / `password123`.
- **Cannot** create their own account. Signup is gated on an emailed code and
  `EMAIL_PROVIDER` is still `console`, so the code only reaches the Render log.
  A tester who taps "Create an account" will reach the code screen and never
  receive a code. Either point them at the demo accounts, or set up Resend
  (see `docs/EMAIL_SETUP.md`).

### Also on the checklist

- The demo accounts are publicly guessable credentials on a public API. Delete
  them, or change the password, before any App Review submission.
- Push notifications and HealthKit need a physical device; the simulator cannot
  receive remote push.
