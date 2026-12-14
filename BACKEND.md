# Backend plan (Supabase)

The agreed direction, and where it stands.

## Status
- **Project:** `puhigbcjheeadobrwxia` (https://puhigbcjheeadobrwxia.supabase.co), Europe, organisation IreMap. Its publishable key is in `index.html`; the secret key is `SUPABASE_SERVICE_KEY` in `.env` and in the GitHub repo's secrets.
- **Written (step 2, recording games):** `supabase/schema.sql` (tables, Row Level Security, `submit_play`, `day_answers`, `admin_sync`), `tools/sync_days.js` (`npm run sync`), the `Sync content` GitHub workflow, and `record()` in `index.html`, which saves a finished game when the end screen opens.
- **Not built:** streak and one play per day, real rarity in the page, the Sunday game, leagues, logins.
- A change to `supabase/schema.sql` is applied by running the file again in the dashboard's SQL Editor. Nothing deploys it automatically.

## Decisions made
- **Supabase** (Postgres, Auth, Row Level Security), chosen so players can become logged-in users later.
- The game stays a static page with no build step. The browser talks to Supabase directly with `supabase-js`, copied into `vendor/` like MapLibre.
- **Identity:** every browser signs in anonymously on first play (Supabase anonymous sign-in), which gives it a real user id. When logins arrive, the same user links an email or social account and keeps their history. No personal data is held until then.

## What it is for, in build order
1. **Streak and one play per day.** Browser storage only; needs no backend and ships first.
2. **Record each finished game.** Everything after this depends on it.
3. **Real rarity for the final question.** Points come from how many players gave each answer. Until a day has enough answers (start with 20), blend the real counts with the estimates in `days.json` so early players aren't scored on three answers.
4. **Sunday's game:** the five places with the lowest average score from Monday to Saturday. No new research: they are already verified. The content job reads them and assembles the day.
5. **Leagues:** a shareable link and a display name, ranked weekly.
6. **Logins**, then streaks and history that follow the player across devices.

## Tables
- `places`, `final_answers` and `counties`: a copy of `days.json` and `counties.json` (day, round, centrepoint, county outline, accepted final answers). The database needs it to score a guess and to name the most-missed places. `days.json` stays the source of truth; a script copies it across whenever `main` changes.
- `plays`: one row per user per day (primary key `user_id, day`): each round's guess (both guesses where a second was made), hint flag and score, the final answer and its score, the total.
- `profiles`: `user_id`, display name.
- `leagues` and `league_members`.

## Rules
- **Scores are computed in the database, not sent by the browser.** The page calls one function, `submit_play(day, guesses, final)`, which works out the scores from `places` and inserts the row. A player can then lie about where they tapped, or about not using the hint, but not about what a tap scored. The scoring rules live twice, in `index.html` and in `submit_play`: change both together.
- **The first game sent for a day is the one kept.** A game for a day more than one day past (Europe/Dublin) is stored as `late` and left out of counts.
- **Row Level Security on every table.** A user reads and writes only their own `plays` row and cannot change it afterwards. Everything shared (answer counts, most-missed places, league tables) comes from functions that return totals, never other players' rows.
- **Keys:** the anon key is public and goes in `index.html`. The service-role key is used only by the copy script and lives in `.env` and the deploy secrets, never in the page or the repo.
- **If Supabase is down or blocked, the game still plays:** scoring also runs in the page as it does today, and the stored result is a bonus.
- Host the project in an EU region and add a short privacy note to "How to play" when recording starts.

## Still to decide
- How many plays a place needs before it can count as "most missed" (so one bad guess on a quiet day doesn't pick Sunday's game).
- Whether league names need moderating.

## Needed from the owner to start
- A Supabase project (EU region) with anonymous sign-ins switched on.
- Its project URL and anon key. The service-role key goes into `.env` as `SUPABASE_SERVICE_KEY`, not into chat.
