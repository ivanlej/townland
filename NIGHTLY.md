# Nightly content job

Instructions for the scheduled agent that writes new days. Whatever runs the job should be told only: "Follow NIGHTLY.md in the townland repo." Change the job by editing this file.

## Goal
The owner checks games three at a time, three days before the first of them is played. The job runs every evening and most evenings does nothing.

Get today's date with `TZ=Europe/Dublin date +%F`. Stop without changing anything if either is true:
- the last date in `days.json` is today + 3 or later;
- a pull request from a `content/` branch is still open (the owner hasn't merged the last batch).

Otherwise write the next three days after the last date in `days.json`, in one pull request.

If `LOGAINM_API_KEY` is not set, or the Logainm API can't be reached, stop and say so: never write days that haven't been checked against it.

## Steps
1. Read `CLAUDE.md`. Its file layout and content rules apply to everything below.
2. For each of the three days, in date order, write five places:
   - Easiest first: round 1 a city of over 50,000 people, round 5 an ordinary townland.
   - Natural features (`mountain`, `cliff`, `beach`, `lake`) only in rounds 2 to 4, at most two a day.
   - Prefer places from `pool.json` where `status` is `"ready"` (natural features and others), and delete each one from the pool when it goes into a day. Never use a `"draft"` place.
   - No place already used in `days.json` or earlier in the batch. No two places in the same county on one day.
3. For every place, look up its Logainm record through the API (`LOGAINM_API_KEY` is in the environment) and take the English name, Irish name, county and centrepoint from it. Put `logainm.ie/en/<id>` in `src`.
4. The meaning (`m`) follows the content rules in `CLAUDE.md`: a stated meaning from a cited source, never one built from the name's words. If no source states a meaning, or sources disagree, choose a different place.
5. Write the fun fact (`f`), the short history (`h`, at most 360 characters) and its sources (`hs`), then the day's final question.
6. Write the story card extras for every place, as "Story card extras" in `CLAUDE.md` describes: the figures its kind takes (`fig`), a timeline for a city or town (`tl`, `ts`), and the name word (`w`). Every item needs a source that states it; leave an item out sooner than guess. Do not set `ok`: only the owner approves.
7. Run `npm install`, then `npm run photo -- <date> <place number> <page url>` for each place with a good photo on Wikimedia Commons or Geograph Ireland: one that plainly shows the place, wider than it is tall, no close-ups of people. The tool refuses a licence that can't be used. A place with no suitable photo goes without.
8. Run `npm run shape -- <date>` for each new day to fetch the places' outlines. Where it lists candidates without saving, choose one with `--pick` only if it plainly is the place (the right kind of thing, at the centrepoint); otherwise leave the place without an outline and say so in the pull request.
9. Run `npm run check`. Fix every error. Do not go on while it reports errors.
10. Commit on a branch named `content/<first new date>` and open a pull request titled `Days <first date> to <last date>`. Put the output of `npm run review -- <date>` for each new day in the description, so the owner can read each meaning against its Logainm page. List anything you were unsure of, place by place: the owner sees it when Claude refreshes the review page.

## Limits
- Never push to `main`: a push there goes live. The owner merges the pull request.
- Never print, commit or log the API key.
- Change only `days.json`, `pool.json` and files in `shapes/` and `photos/`.
