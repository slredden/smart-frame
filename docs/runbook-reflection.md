# Runbook: publish the monthly reflection (Chief)

The frame shows the current week's theme and short practice. The text is private: it lives in
Stephen's notes, is sent only to `PUT /api/publish/reflection`, is stored encrypted in D1, and is
never written to this repo, logs, commits or chat.

## Each month, when a new guide is ready

1. Dry run. This parses locally and prints week numbers, dates and text lengths, never the text:
   ```sh
   node tools/publish-reflection.mjs <path-to-guide.html> --dry-run
   ```
   Check that the dates match the guide's range. If headings include dates (`Week N · Mon D–D · Theme`),
   those dates are used; the text after the date span is the theme, weeks must tile the range with no
   gaps, and the last week always ends on the guide's end date. Without heading dates, weeks are 7-day
   blocks from the start and the last ends on the guide's end date.
2. Publish. The token comes from the environment, never from an argument:
   ```sh
   SMART_FRAME_PUBLISH_TOKEN=… node tools/publish-reflection.mjs <path-to-guide.html>
   ```
   You should see `published: N weeks, <start> → <end>`.
3. The frame picks it up on its next `/api/state` poll (within about a minute).

## If the extractor refuses

- `date_range_unparsed`: neither a `div.date` nor a `p.meta` line with a parseable range was found. Pass `--start YYYY-MM-DD --end YYYY-MM-DD`.
- `week_N_heading`: an `<h3>` isn't `Week N · theme`.
- `week_N_dates`: dated headings do not tile the range; `week_dates_mixed`: only some headings have dates.
- `week_N_start` / `week_N_end` / `week_N_length`: the weeks don't tile the range (the last week
  can be at most 14 days).
- `week_N_theme` / `week_N_practice`: empty theme, theme over 160 characters, or practice over 1,200.

Fix the guide or pass dates. Don't hand-edit the JSON into the repo.

## Expected guide structure

`<h1>` title, an overall date range (e.g. "October 21 – November 25, 2026" or "December 1–31, 2026"), and one `<div class="week">` per week holding `<h3>Week N · Theme</h3>` and `<p class="practice">`.
For guides with variable week lengths, use `<h3>Week N · Mon D–D · Theme</h3>` (or `Mon D–Mon D`); the dates are used and the theme follows the date span. Non-week blocks such as `<div class="bridge">` are ignored.
The date range is read from either layout, so both files work without `--start/--end`:
- Sage's draft: `<div class="date">` (other text around the range, separated by `·`, is fine).
- The copy published to the private hub: `<p class="meta">` with one `<span>` per item, one of which
  is the range.

Synthetic examples: `test/fixtures/guide-synthetic.html` (draft) and
`test/fixtures/guide-synthetic-published.html` (published).

## Reflection screen (P1b)

Tapping Home's reflection opens the Reflection screen: this week's theme and full practice, this
guide's weeks (past weeks open; future weeks show the theme only) and up to 5 earlier guides. The Worker
keeps the 6 newest guides by start date and prunes older ones on publish. The frame reads them with its
device token from `GET /api/reflection`; nothing is fetched for unpublished guides.

## Gaps

If today is outside every published week, the frame leaves the slot empty and `/api/health` reports
`reflection_no_current_week`. That is a soft problem and does not trigger an email.

## Writing JSON to a file (optional)

`node tools/reflection-extract.mjs <guide.html> --out <private path>/guide.json` writes mode 600.
Keep that file outside the repo.
