# Email setup (Resend)

Ticket sends a 6-digit verification code at signup. Delivery is pluggable via
`EMAIL_PROVIDER`:

- **`console`** (default) — the code is logged to the server console only, never
  returned in an API response. This is the safe dev/test default and is what
  `api/.env` is currently set to.
- **`resend`** — sends a real email through the [Resend](https://resend.com)
  HTTP API using `RESEND_API_KEY`.

The Resend code path is fully implemented (see `api/src/services/mailer.ts`):
it POSTs to `https://api.resend.com/emails` with a branded subject, a plain-text
body, and a minimal HTML body containing the code and an expiry notice matching
`OTP_TTL_MINUTES`. Switching providers is a config-only change — no code edits.

## Env vars

| Var | Purpose | Where to get it |
|---|---|---|
| `EMAIL_PROVIDER` | `console` or `resend` | set to `resend` to go live |
| `RESEND_API_KEY` | Resend API key (server-only) | resend.com → **API Keys** |
| `EMAIL_FROM` | verified "from" address | a domain you've verified in Resend |
| `OTP_TTL_MINUTES` | code lifetime | default `10` |

## How to activate (4 steps)

1. **Get an API key** — resend.com → **API Keys** → **Create API Key**. Copy it.

2. **Verify a domain** — resend.com → **Domains** → **Add Domain**, then add the
   DNS records it shows you (SPF + DKIM). Until your domain verifies, Resend can
   only send from `onboarding@resend.dev` to **your own account email** — fine
   for testing, but you need a real verified domain before signups from real
   users receive email.

3. **Set 2 env vars** in `api/.env` (plus the from address if it's not the
   default):

   ```env
   EMAIL_PROVIDER=resend
   RESEND_API_KEY=re_xxxxxxxxxxxxxxxxxxxxxxxx
   EMAIL_FROM=Ticket <no-reply@yourdomain.com>
   ```

   `RESEND_API_KEY` and `EMAIL_FROM` are already listed (empty/default) in
   `api/.env.example`.

4. **Restart the API** so it picks up the new values.

That's it — no other code changes are required.

## Testing it yourself (before opening up to real users)

Run the bundled smoke test, which sends one fixed test code through the real
mailer path (no DB writes, safe to run against yourself):

```bash
cd api
npx tsx scripts/test-email.ts you@example.com
```

Expected: a Ticket email with a 6-digit code, an expiry notice
("This code expires in 10 minutes"), and Ticket branding.

To test the full signup flow end-to-end instead:

```bash
curl -s -X POST http://localhost:4000/auth/signup \
  -H 'Content-Type: application/json' \
  -d '{"email":"you@example.com","password":"a-strong-password","role":"personal"}'
# -> status "pending_verification", then check your inbox for the code
```

then:

```bash
curl -s -X POST http://localhost:4000/auth/verify \
  -H 'Content-Type: application/json' \
  -d '{"email":"you@example.com","code":"123456"}'
# -> accessToken + refreshToken on success
```

## Troubleshooting

- **`EMAIL_PROVIDER is 'resend' but RESEND_API_KEY is not set`** — you switched
  the provider but the key is empty.
- **`Could not send verification email (HTTP 4xx: …)`** — the mailer now
  surfaces Resend's own error message; common causes are an invalid API key or
  sending from an unverified domain.
- **Email lands in spam** — make sure the `EMAIL_FROM` domain is fully verified
  (SPF/DKIM green) in Resend.
