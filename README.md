# Date or Die

Sign-up site, Phase 1. Static pages on GitHub Pages, data in Supabase (Frankfurt). No build step.

| Change | Where |
| --- | --- |
| Question and answer wording | `js/questions.js` (keep the keys) |
| Payment links, terms version | `js/config.js` |
| Landing copy, screens | `js/app.js` |
| Legal text | `privacy.html`, `terms.html` |
| Prices, early bird places, open/close sign-ups | `nights` table in Supabase |
| Bans | `bans` table (lowercase email) |

## Before launch

1. Apply `supabase/migrations/` to the Supabase project.
2. Supabase, Authentication: set Site URL and redirect URL to `https://dateordie.org`, connect an email provider (custom SMTP), and add `{{ .Token }}` next to `{{ .ConfirmationURL }}` in both the "Magic link" and "Confirm signup" templates, so emails carry the code and the link.
3. Bobby logs in once, then add the organiser: `insert into organisers select id from auth.users where email = '...';`. Guest list: `/organiser.html`.
4. Paste both payment links in `js/config.js`. Payments are ticked off by hand in the guest list.
5. Lawyer review. Fill the `[placeholders]` in the legal pages, remove the draft notes, set a new `termsVersion`.
6. Remove the `noindex` line in the HTML files.

The privacy text promises deletion after 24 months without a login. That is not automated yet; it needs a scheduled job before the first accounts reach that age.

## Matching (built, not connected to the site or the guest data yet)

- `matching/rules.js`: who can't be paired, how much each question counts, first matches, the one re-match.
- `matching/pairing.js`: finds the best set of pairs for the whole crowd.
- To run on a server function with the secret key, so answers never reach an organiser's browser.

## Tests

- `node tests/matching.mjs`: matching rules, and pairing checked against every possible outcome on small crowds.

- `tests/run-db.sh`: access rules, on a throwaway local Postgres.
- `node tests/browser.mjs`: full sign-up on a phone-sized screen, with a stand-in for Supabase (needs `playwright-core`).
