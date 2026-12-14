# Backend plan (Supabase)

Nothing here is built yet. The game stores nothing today: no accounts, no scores, no streaks. This is the agreed direction, written down so work can start from it.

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
- `places` and `days`: a copy of `days.json` (place id, day, round, centrepoint, final answers). The database needs it to score a guess and to name the most-missed places. `days.json` stays the source of truth; a script copies it across whenever `main` changes.
- `plays`: one row per user per day (primary key `user_id, day`): each round's guess, hint flag and score, the final answer and its score, the total.
- `profiles`: `user_id`, display name.
- `leagues` and `league_members`.

## Rules
- **Scores are computed in the database, not sent by the browser.** The page calls one function, `submit_play(day, guesses, hints, final_answer)`, which works out the scores from `places` and inserts the row. A player can then lie about where they tapped but not about what it scored.
- **Row Level Security on every table.** A user reads and writes only their own `plays` row and cannot change it afterwards. Everything shared (answer counts, most-missed places, league tables) comes from functions that return totals, never other players' rows.
- **Keys:** the anon key is public and goes in `index.html`. The service-role key is used only by the copy script and lives in `.env` and the deploy secrets, never in the page or the repo.
- **If Supabase is down or blocked, the game still plays:** scoring also runs in the page as it does today, and the stored result is a bonus.
- Host the project in an EU region and add a short privacy note to "How to play" when recording starts.

## Still to decide
- Where the copy script runs (a GitHub Action on push to `main` is the likely answer).
- How many plays a place needs before it can count as "most missed" (so one bad guess on a quiet day doesn't pick Sunday's game).
- Whether league names need moderating.

## Needed from the owner to start
- A Supabase project (EU region) with anonymous sign-ins switched on.
- Its project URL and anon key. The service-role key goes into `.env` as `SUPABASE_SERVICE_KEY`, not into chat.
