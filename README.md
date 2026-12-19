# Volvemos?

Friends rate the places they go to, then use the ratings to decide where to go next.

- **All places** (public): average scores per place, only for places rated by 2 or more people, filtered by city. No names are shown or loaded.
- **Rate** (public): after a meal, the organizer gives a 60-minute code. Friends enter it, tap their name from that table's guest list, and give overall, food (optional) and drinks (optional) scores.
- **Admin** (password + authenticator app code): generate codes and pick who's at the table, add late arrivals, see each visit's group, and use **Decide**: pick a city and who's going to see places you all loved and places your friends loved that you haven't tried.

## How it's built

- Static vanilla HTML, CSS and JS, hosted on GitHub Pages. No build step.
- [Supabase](https://supabase.com) for the database. The public key can only read the name-free views `place_scores` and `visit_scores`, plus `places`.
- One Supabase Edge Function (`supabase/functions/api/index.ts`) does every write and every admin read. It checks a valid meal code, or admin login: password (PBKDF2-SHA256, salt and pepper) plus a 6-digit authenticator code (TOTP), all secrets stored in Supabase. Login returns a 12-hour session token. Wrong logins are limited: 5 from one IP, or 10 in total from any IPs, within 15 minutes blocks login until they age out (unlock early with `delete from login_failures;` in the SQL Editor).

```
index.html, app.js      public page
admin.html, admin.js    admin page
api.js                  shared helpers and Supabase client
config.js               Supabase project URL and public key
style.css
schema*.sql             database setup, run in order (below)
supabase/functions/api/   Edge Function
```

`scripts/hash_password.py` (admin password hash and pepper) and `scripts/setup_mfa.py` (authenticator QR and session key) are kept locally and not committed.

## Setup

1. Create a Supabase project. Put its Project URL and publishable (anon) key in `config.js`. The key is meant to be public; access is controlled by the database.
2. In the Supabase dashboard, open **SQL Editor** and run these files in order:
   1. `schema.sql`
   2. `schema-admin.sql`
   3. `schema-food-price.sql`
   4. `schema-grants.sql`
   5. `schema-privacy.sql`
   6. `schema-visits.sql`
   7. `schema-group-stats.sql`
   8. `schema-cities.sql`
   9. `schema-guests.sql`
   10. `schema-drinks.sql`
   11. `schema-login-limits.sql`
3. Make the admin secrets. Each script prints a `supabase secrets set ...` command; keep them for the next step.
   - `uv run scripts/hash_password.py`: password hash and pepper.
   - `uv run scripts/setup_mfa.py`: shows a QR to scan with your authenticator app, checks a code from it, and makes the session key.
4. Deploy the Edge Function:
   ```
   bunx supabase login
   bunx supabase link --project-ref <your-project-ref>
   bunx supabase secrets set ADMIN_PASSWORD_HASH='...' ADMIN_PEPPER='...'
   bunx supabase secrets set ADMIN_TOTP_SECRET='...' ADMIN_SESSION_KEY='...'
   bunx supabase functions deploy api --no-verify-jwt
   ```
   `--no-verify-jwt` is needed because the function does its own password and code checks.

## Run locally

```
bunx serve
```

Then open the URL it prints. The page talks to your Supabase project, so steps 1 and 2 are needed first; steps 3 and 4 are needed for the admin page and rating.

## Deploy to GitHub Pages

Push this folder to a GitHub repository, then in **Settings → Pages** choose **Deploy from a branch**, branch `main`, folder `/ (root)`.

After changing `supabase/functions/api/index.ts`, redeploy it with `bunx supabase functions deploy api --no-verify-jwt`. The page itself updates when you push.
