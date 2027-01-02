# Date or Die

Sign-up site, Phase 1. Static pages on GitHub Pages, data in Supabase (Frankfurt). No build step.

| Change | Where |
| --- | --- |
| Question and answer wording | `js/questions.js` (keep the keys) |
| Payment links, terms version | `js/config.js` |
| Landing copy, screens | `js/app.js` |
| QR codes | `vendor/qr/`: qrcode-generator 2.0.4 (MIT), jsQR 1.4.0 (Apache 2.0) |
| Selfie check (one clear, live face that blinks) | `js/face.js`, tool and model in `vendor/face/` (MediaPipe tasks-vision 1.5.0, Apache 2.0) |
| Legal text | `privacy.html`, `terms.html` |
| Prices, early bird places, open/close sign-ups | `nights` table in Supabase |
| Mailing lists | Export buttons on `/organiser.html`. Name any new mail service in `privacy.html` before uploading a list to it |
| Bans | `bans` table (lowercase email) |
| Door check-in | `/checkin.html`, for organisers and door staff |
| Door staff | `door_staff` table, see below |
| The night: Bobby's bell, couples, guests without a phone | `/crew.html`, for organisers and the gatekeeper |
| The guest's ticket and game page | `/night.html` |
| Screen in the hut | `/screen.html`, on a laptop that is logged in. F = full screen |
| One prompt per round | `js/prompts.js` |
| Length of each part of the night | `private.stages` table in Supabase |

Door staff sign up on the site once with their own email. Then: `insert into door_staff select id, '2027-02-15 00:00+01' from auth.users where email = '...';`. Their access ends at that time. They see name, age, selfie, number, ticket status and photo answer, no emails or answers. For the gatekeeper, also `update door_staff set gate = true where user_id = ...`, which opens `/crew.html` without the buttons that move the night.

To pass a ticket to a friend: once the friend has signed up, press "Undo paid" for the first guest, then "Mark paid" for the friend.

## The night

- Bobby presses two buttons on `/crew.html`: "Start the intro" and "Open the garden". After that the clock runs by itself. Every open page keeps it running, so leave at least the hut screen open.
- A hunt ends after 30 (second: 20) minutes, or earlier once enough couples are made. Over both hunts at most 40% of the players end in a couple: 125 guests is 25 couples, of which at most 18 (30%) in the first hunt. The cutoffs are in `private.early_bell`.
- If phones or signal fail: `/organiser.html` shows every guest's status and matches, and "Save a copy" downloads them as one file that opens without internet. Save it when check-in closes and again when the hunt starts. Delete it within 30 days.
- Rehearsal: mark friends as paid, check them in, play, then "Clear a rehearsal" on `/crew.html`. That also checks everyone out.
- Lists, taps and couples are erased 30 days after the night (pg_cron, `erase-old-nights`). Totals and unnamed feedback stay.

## Before launch

1. Apply `supabase/migrations/` to the Supabase project.
2. Supabase, Authentication: set Site URL and redirect URL to `https://dateordie.org`, connect an email provider (custom SMTP), and add `{{ .Token }}` next to `{{ .ConfirmationURL }}` in both the "Magic link" and "Confirm signup" templates, so emails carry the code and the link. Set the minimum password length to 10 (same as `minPassword` in `js/app.js`).
3. Bobby logs in once, then add the organiser: `insert into organisers select id from auth.users where email = '...';`. Guest list: `/organiser.html`.
4. Paste both payment links in `js/config.js`. Payments are ticked off by hand in the guest list.
5. Before selling tickets: add the business address, VAT number, date and door time to the terms, and set `nightDate` in `js/config.js`. When a text changes, set a new `termsVersion`: guests are then asked for consent again.
6. Remove the `noindex` line in the HTML files.

The privacy text promises deletion after 24 months without a login. That is not automated yet; it needs a scheduled job before the first accounts reach that age.

## Tests

- `tests/run-db.sh`: access rules, on a throwaway local Postgres.
- `tests/night.sql` (part of `run-db.sh`): a whole made-up night with 125 guests.
- `node tests/night.mjs`: the pages of the night.
- `node tests/browser.mjs`: full sign-up on a phone-sized screen, with a stand-in for Supabase (needs `playwright-core`).
