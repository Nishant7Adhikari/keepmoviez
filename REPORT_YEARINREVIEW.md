# KeepMoviEZ — Year in Review (`v6.1.0`) Study & Design Report

## 1. Existing Data Audit

Based on the live KeepMoviEZ codebase (`js/supabase.js`, `js/analysis.js`, `js/ui.js`, `index.html`):

| Field | Format / Source | Year in Review Use |
| --- | --- | --- |
| `Status` | `'Watched'`, `'Continue'`, `'To Watch'`, `'On Hold'`, `'Unwatchable'` | Strictly exclude `'Unwatchable'`; watch logs drive the recap. |
| `Category` | `'Movie'`, `'Series'`, `'Documentary'`, `'Special'`, etc. | Category breakdown, separate movie vs. series handling. |
| `watchHistory` | Array of `{ watchId, date, rating, notes }` | Primary source of truth for **when** a title was watched, watch count, rewatches, streaks, monthly/weekday patterns, ratings. |
| `runtime` | Number (minutes) for movies/docs/specials; object `{ episodes, seasons, episode_run_time, episodes_per_season }` for series | Total watch time and average movie duration, tracked with **explicit coverage counts** (missing runtimes are never treated as zero). |
| `overallRating` / `wh.rating` | Numeric string `'0.5'`–`'5'` | Rating distribution, average rating, year-over-year delta, 5-star Hall of Fame, contrarian gap. |
| `Genre` | Comma-separated string | Genre ranking, unique genres, top genre combination. |
| `Country`, `Language` | Comma-separated strings | Global Passport counts and top entries. |
| `Year` | Release year string/number | Decade distribution, oldest & newest watched films, average release year. |
| `director_info` | `{ name, ... }` | Top Director (shown only when ≥ 2 titles). |
| `full_cast` | Array of `{ name, ... }` | Top Actor (shown only when ≥ 2 titles). |
| `production_companies` | Array of `{ name, ... }` | Top Studio (normalized, shown only when ≥ 2 titles). |
| `tmdb_collection_id`, `tmdb_collection_name` | Number / string | Most-watched franchise (shown only when ≥ 2 titles). |
| `tmdb_vote_average`, `tmdb_vote_count` | Number | Hidden gem detection (`vote_count < 1500` & `vote_average >= 7.0`) and biggest rating disagreement vs. crowd. |
| `poster_url` / `'Poster URL'` | URL string | Story backdrop collage, poster spotlights, and canvas share cards (with CORS-safe gradient fallback). |

### Data Limitations & Integrity Rules
1. **Default midnight timestamps**: `prepareAddWatchInstanceForm()` defaults new watch times to `00:00:00`. Time-of-day stats (Late Night, Morning, Afternoon, Evening) only count logs where the time component is explicitly non-midnight (`!= 00:00:00`).
2. **Missing runtimes**: Some manually added titles lack runtime data. We track `runtimeKnownCount` and `runtimeMissingCount` and display an honest note when coverage is incomplete.
3. **Series rewatches & runtime**: For series, watch history entries may represent episodes or season logs rather than full-series rewatches, so rewatch statistics and average movie duration are strictly computed from non-series entries.
4. **Year-over-year comparison**: Only shown when the user has rated logs in both `reviewYear` and `reviewYear - 1`.
5. **Client-side privacy**: Everything runs 100% locally in memory on the user's already-loaded `movieData` — zero extra Supabase queries, works in Strict Privacy / Guest mode and offline.

## 2. Availability Window & Year Transition

- Controlled by `isYearInReviewAvailable(date)`:
  - **Visible**: December 15 – December 31 (inclusive) and January 1 – January 15 (inclusive), local time.
  - **Hidden**: January 16 – December 14 (inclusive).
- Target year via `getYearInReviewTargetYear(date)`:
  - In December (15–31): `date.getFullYear()` (e.g., Dec 31, 2026 → **2026**).
  - In January (1–15): `date.getFullYear() - 1` (e.g., Jan 10, 2027 → **2026**).
- Sidebar button `#menuYearInReviewBtn` ships hidden in `index.html` and is toggled dynamically by `updateYearInReviewMenuVisibility()` on startup and menu open.

## 3. Storytelling Structure & Conditional Chapters

Chapters are dynamically omitted when underlying data is insufficient (e.g., sparse years or missing metadata):

1. **Intro** — *"Your {Year} in Cinema"* with poster collage backdrop and play trigger.
2. **Headline & Volume** — Total logs, unique titles, category split, watch time (with honest coverage note), average movie length.
3. **Rhythm & Habits** — 12-month bar chart, peak month, busiest day of week, weekend vs. weekday split, longest streak (if ≥ 2 days), time-of-day badge (only if non-midnight timestamps exist).
4. **Cinema Persona** — Playful archetype clearly labeled as an interpretation, with the exact data reason behind it.
5. **Taste Universe (Genres)** — Top genres with proportional bars, unique genre count, signature combo.
6. **World & Time Machine** — Countries, languages, release decades, oldest & newest title watched.
7. **First Watches vs. Rewatches** — New discoveries vs. revisited favorites, most-rewatched movie (if ≥ 1 rewatch).
8. **Critical Eye** — Rating distribution, avg rating (with YoY delta if prior year exists), 5-star spotlight, and biggest disagreement vs. TMDB crowd.
9. **Recurring Creators & Worlds** — Top Director, Actor, Studio, and Franchise (only items with ≥ 2 titles).
10. **Hidden Gems & Unexpected Moments** — First & last watch, busiest single day (mini-marathon), longest & shortest movie, hidden gem pick.
11. **Finale & Share Studio** — Interactive share card generator (9:16 Story, 4:5 Portrait, 1:1 Square), download PNG, native Web Share, copy text summary, replay story, and chapter jump pills.

## 4. Technical Plan

- Create `js/year-in-review.js` (pure analytics + DOM story controller + Canvas card generator, CommonJS/global friendly for Node unit tests).
- Add scoped `.yir-*` styles in `style.css` respecting KeepMoviEZ's palette (`#007b8a`, `#d72462`, `#ffc107`, `#2c3e50`), `Poppins` typography, compositor-only animations, and `prefers-reduced-motion`.
- Add hidden `#menuYearInReviewBtn` and `#yearInReviewOverlay` container to `index.html`, load `js/year-in-review.js?v=6.1.0`.
- Wire startup/menu visibility check and button click in `js/main.js`.
- Bump `VERSION` to `6.1.0`, update `sw.js` cache to `keepmoviez-local-v6.1.0`, and include `year-in-review.js`.
- Add `tests/year_in_review.test.js` covering date window boundaries, year transitions, empty/sparse states, runtime honesty, midnight timestamp filtering, streaks, archetypes, contrarian gap, and slide building.
