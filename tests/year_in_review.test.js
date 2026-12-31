const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const yir = require('../js/year-in-review.js');

test('isYearInReviewAvailable enforces Dec 15 - Jan 15 inclusive window', () => {
  assert.equal(yir.isYearInReviewAvailable(new Date(2026, 11, 14)), false); // Dec 14
  assert.equal(yir.isYearInReviewAvailable(new Date(2026, 11, 15)), true);  // Dec 15
  assert.equal(yir.isYearInReviewAvailable(new Date(2026, 11, 31)), true);  // Dec 31
  assert.equal(yir.isYearInReviewAvailable(new Date(2027, 0, 1)), true);    // Jan 1
  assert.equal(yir.isYearInReviewAvailable(new Date(2027, 0, 15)), true);   // Jan 15
  assert.equal(yir.isYearInReviewAvailable(new Date(2027, 0, 16)), false);  // Jan 16
  assert.equal(yir.isYearInReviewAvailable(new Date(2026, 5, 20)), false);  // Jun 20
});

test('getYearInReviewTargetYear handles Dec-to-Jan year transition correctly', () => {
  assert.equal(yir.getYearInReviewTargetYear(new Date(2026, 11, 15)), 2026);
  assert.equal(yir.getYearInReviewTargetYear(new Date(2026, 11, 31)), 2026);
  assert.equal(yir.getYearInReviewTargetYear(new Date(2027, 0, 1)), 2026);
  assert.equal(yir.getYearInReviewTargetYear(new Date(2027, 0, 15)), 2026);
  assert.equal(yir.getYearInReviewTargetYear(new Date(2027, 11, 20)), 2027);
});

test('calculateYearInReviewStats handles empty and unwatchable-only data gracefully', () => {
  const emptyStats = yir.calculateYearInReviewStats([], 2026);
  assert.equal(emptyStats.hasData, false);
  assert.equal(emptyStats.year, 2026);
  assert.deepEqual(yir.buildYearInReviewSlides(emptyStats).map((s) => s.id), ['empty']);

  const unwatchableOnly = [
    {
      id: 'u1',
      Name: 'Broken Entry',
      Status: 'Unwatchable',
      Category: 'Movie',
      watchHistory: [{ date: '2026-06-01', rating: '3' }],
    },
  ];
  assert.equal(yir.calculateYearInReviewStats(unwatchableOnly, 2026).hasData, false);
});

test('calculateYearInReviewStats calculates volume, runtime coverage honesty, streaks, and rewatches', () => {
  const movies = [
    {
      id: 'm1',
      Name: 'Interstellar',
      Category: 'Movie',
      Status: 'Watched',
      Genre: 'Science Fiction, Drama',
      Country: 'US',
      Language: 'English',
      Year: '2014',
      runtime: 169,
      overallRating: '5',
      director_info: { name: 'Christopher Nolan' },
      full_cast: [{ name: 'Matthew McConaughey' }],
      production_companies: [{ name: 'Warner Bros. Pictures' }],
      tmdb_vote_average: 8.4,
      tmdb_vote_count: 34000,
      watchHistory: [
        { date: '2025-08-10T00:00:00', rating: '5' },
        { date: '2026-03-10T00:00:00', rating: '5' },
        { date: '2026-03-11T00:00:00', rating: '5' },
      ],
    },
    {
      id: 'm2',
      Name: 'Indie Gem',
      Category: 'Movie',
      Status: 'Watched',
      Genre: 'Drama, Mystery',
      Country: 'JP',
      Language: 'Japanese',
      Year: '2023',
      runtime: null, // intentionally missing runtime
      overallRating: '4.5',
      director_info: { name: 'Christopher Nolan' },
      full_cast: [{ name: 'Matthew McConaughey' }],
      tmdb_vote_average: 7.5,
      tmdb_vote_count: 420,
      watchHistory: [
        { date: '2026-03-12T00:00:00', rating: '4.5' },
      ],
    },
    {
      id: 'm3',
      Name: 'Crowd Favorite I Disliked',
      Category: 'Movie',
      Status: 'Watched',
      Genre: 'Action',
      Country: 'US',
      Language: 'English',
      Year: '2024',
      runtime: 100,
      overallRating: '1.5',
      tmdb_vote_average: 8.2, // crowd = 4.1 -> diff = -2.6
      tmdb_vote_count: 5000,
      watchHistory: [
        { date: '2026-03-12T00:00:00', rating: '1.5' },
      ],
    },
  ];

  const stats = yir.calculateYearInReviewStats(movies, 2026);
  assert.equal(stats.hasData, true);
  assert.equal(stats.totalLogs, 4);
  assert.equal(stats.uniqueTitles, 3);

  // Runtime coverage honesty: m1 + m3 known, m2 missing
  assert.equal(stats.runtime.knownTitles, 2);
  assert.equal(stats.runtime.missingTitles, 1);
  assert.equal(stats.runtime.totalMinutes, 169 * 2 + 100); // 438 min (two watches of m1 + one of m3)
  assert.equal(stats.runtime.avgMovieMinutes, Math.round((169 + 100) / 2));

  // Default 00:00:00 timestamps must NOT produce fake late-night stats
  assert.equal(stats.rhythm.dominantTimeOfDay, null);

  // Streak: Mar 10, Mar 11, Mar 12 = 3 days
  assert.equal(stats.rhythm.longestStreak, 3);
  assert.equal(stats.rhythm.busiestDay.dateKey, '2026-03-12');
  assert.equal(stats.rhythm.busiestDay.count, 2);

  // Rewatches: m1 had a 2025 log, so both 2026 logs are rewatches; m2 and m3 are first watches
  assert.equal(stats.rewatches.firstWatches, 2);
  assert.equal(stats.rewatches.rewatches, 2);
  assert.equal(stats.rewatches.mostRewatched.name, 'Interstellar');
  assert.equal(stats.rewatches.mostRewatched.count, 2);

  // Favorites, hidden gem, and contrarian gap
  assert.equal(stats.creators.topDirector.name, 'Christopher Nolan');
  assert.equal(stats.creators.topDirector.count, 2);
  assert.equal(stats.creators.topActor.name, 'Matthew McConaughey');
  assert.equal(stats.highlights.hiddenGem.name, 'Indie Gem');
  assert.equal(stats.ratings.biggestDisagreement.name, 'Crowd Favorite I Disliked');
  assert.equal(stats.ratings.biggestDisagreement.diff, -2.6);

  // Share text is populated cleanly
  const shareText = yir.generateYearInReviewShareText(stats);
  assert.match(shareText, /My 2026 in Cinema/);
  assert.match(shareText, /3 unique titles/);
});

test('explicit non-midnight timestamps power late-night archetype', () => {
  const lateMovies = [1, 2, 3, 4].map((n) => ({
    id: `ln${n}`,
    Name: `Night Film ${n}`,
    Category: 'Movie',
    Status: 'Watched',
    Genre: 'Thriller',
    watchHistory: [{ date: `2026-10-0${n}T01:30:00`, rating: '4' }],
  }));

  const stats = yir.calculateYearInReviewStats(lateMovies, 2026);
  assert.equal(stats.rhythm.dominantTimeOfDay.key, 'lateNight');
  assert.equal(stats.rhythm.dominantTimeOfDay.percent, 100);
  assert.equal(stats.archetype.title, 'The Midnight Cinephile');
});

test('index.html keeps Year in Review button hidden by default and mounts overlay', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  assert.match(html, /id="menuYearInReviewBtn"[\s\S]*?style="display:\s*none;"/);
  assert.match(html, /id="yearInReviewOverlay"/);
  assert.match(html, /id="filterAdvancedAccordion"/);
  assert.match(html, /id="filterDecade"/);
  assert.match(html, /id="filterStatus"/);
  assert.match(html, /id="filterWatchYear"/);
  assert.match(html, /id="filterWatchMonth"/);
  assert.match(html, /id="filterWatchDay"/);
  assert.match(html, /\/js\/year-in-review\.js\?v=6\.1\.5/);
});
