/* year-in-review.js */
// KeepMoviEZ — Annual Year in Review Engine, Story Experience & Share Studio
(function (global) {
  'use strict';

  const YIR_MONTH_NAMES = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
  ];
  const YIR_MONTH_FULL_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const YIR_WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const YIR_WEEKDAY_FULL_NAMES = [
    'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'
  ];

  const YIR_STUDIO_NORMALIZATION = {
    'Marvel Entertainment': 'Marvel Studios',
    'Kevin Feige Productions': 'Marvel Studios',
    'Warner Bros. Pictures': 'Warner Bros.',
    'Warner Bros. Animation': 'Warner Bros.',
    'Warner Bros. Television': 'Warner Bros.',
    'DC Entertainment': 'DC Films',
    'DC Comics': 'DC Films',
  };

  function yirEscapeHTML(value) {
    if (typeof global.escapeHTML === 'function') {
      return global.escapeHTML(value);
    }
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function yirFormatDuration(totalMinutes) {
    if (typeof global.formatDuration === 'function') {
      return global.formatDuration(totalMinutes);
    }
    const mins = Math.round(Number(totalMinutes) || 0);
    if (mins <= 0) return '0m';
    const days = Math.floor(mins / 1440);
    const hours = Math.floor((mins % 1440) / 60);
    const remMins = mins % 60;
    const parts = [];
    if (days > 0) parts.push(`${days}d`);
    if (hours > 0) parts.push(`${hours}h`);
    if (remMins > 0 && days === 0) parts.push(`${remMins}m`);
    return parts.join(' ');
  }

  function yirGetPosterUrl(movie) {
    if (!movie || typeof movie !== 'object') return '';
    const url = (movie.poster_url || movie['Poster URL'] || '').trim();
    return /^https?:\/\//i.test(url) ? url : '';
  }

  function yirParseWallClockDate(rawDate) {
    if (!rawDate) return null;
    const clean = String(rawDate).trim();
    const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/);
    if (!match) return null;

    const year = parseInt(match[1], 10);
    const month = parseInt(match[2], 10);
    const day = parseInt(match[3], 10);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;

    const hasTimePart = match[4] !== undefined;
    const hour = hasTimePart ? parseInt(match[4], 10) : 0;
    const minute = hasTimePart ? parseInt(match[5], 10) : 0;
    const second = match[6] !== undefined ? parseInt(match[6], 10) : 0;

    // Validate calendar day (prevents Feb 31 rolling into March)
    const dateObj = new Date(year, month - 1, day, hour, minute, second);
    if (
      dateObj.getFullYear() !== year ||
      dateObj.getMonth() !== month - 1 ||
      dateObj.getDate() !== day
    ) {
      return null;
    }

    const isExplicitTime = hasTimePart && !(hour === 0 && minute === 0 && second === 0);
    const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

    return {
      year,
      month, // 1-12
      day,   // 1-31
      hour,
      minute,
      second,
      dateKey,
      dayOfWeek: dateObj.getDay(), // 0 Sun - 6 Sat
      utcDayNumber: Math.floor(Date.UTC(year, month - 1, day) / 86400000),
      sortKey: `${dateKey}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}`,
      isExplicitTime,
    };
  }

  function yirFormatDateShort(dateKey) {
    const parsed = yirParseWallClockDate(dateKey);
    if (!parsed) return '';
    return `${YIR_MONTH_NAMES[parsed.month - 1]} ${parsed.day}`;
  }

  function yirTopSortedEntries(countsObj, limit = 5, minCount = 1) {
    return Object.entries(countsObj)
      .filter(([, count]) => count >= minCount)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, limit);
  }

  function yirComputeSeriesRuntimeMinutes(movie) {
    const runtimeObj = movie.runtime && typeof movie.runtime === 'object' ? movie.runtime : {};
    const epCounts = Array.isArray(runtimeObj.episodes_per_season) && runtimeObj.episodes_per_season.length > 0
      ? runtimeObj.episodes_per_season
      : (Array.isArray(movie.episodesPerSeason) && movie.episodesPerSeason.length > 0
        ? movie.episodesPerSeason
        : (Array.isArray(movie.episodes_per_season) ? movie.episodes_per_season : []));

    const totalEps = runtimeObj.episodes != null && !isNaN(runtimeObj.episodes)
      ? Number(runtimeObj.episodes)
      : (epCounts.length > 0 ? epCounts.reduce((a, b) => a + (Number(b) || 0), 0) : 0);

    const totalSeasons = runtimeObj.seasons != null && !isNaN(runtimeObj.seasons)
      ? Number(runtimeObj.seasons)
      : epCounts.length;

    const avgRunTime = runtimeObj.episode_run_time != null && !isNaN(runtimeObj.episode_run_time) && Number(runtimeObj.episode_run_time) > 0
      ? Number(runtimeObj.episode_run_time)
      : null;

    if (!avgRunTime) return null;

    if (movie.Status === 'Watched') {
      return totalEps > 0 ? Math.round(totalEps * avgRunTime) : null;
    }

    if (movie.Status === 'Continue') {
      const completedSeasons = movie.currentSeason != null
        ? Math.max(0, Number(movie.currentSeason) - 1)
        : (typeof movie.seasonsCompleted === 'number' ? movie.seasonsCompleted : 0);
      const currentSeasonEps = movie.currentEpisode != null
        ? Number(movie.currentEpisode)
        : (typeof movie.currentSeasonEpisodesWatched === 'number' ? movie.currentSeasonEpisodesWatched : 0);

      if (epCounts.length > 0) {
        let watchedEps = 0;
        for (let s = 0; s < completedSeasons && s < epCounts.length; s++) {
          watchedEps += Number(epCounts[s]) || 0;
        }
        watchedEps += currentSeasonEps;
        return watchedEps > 0 ? Math.round(watchedEps * avgRunTime) : null;
      }

      if (totalSeasons > 0 && totalEps > 0) {
        const avgPerSeason = totalEps / totalSeasons;
        const watchedEps = completedSeasons * avgPerSeason + currentSeasonEps;
        return watchedEps > 0 ? Math.round(watchedEps * avgRunTime) : null;
      }
    }

    return null;
  }

  // =========================================================================
  // 1. AVAILABILITY WINDOW (Dec 15 – Jan 15 inclusive, local time)
  // =========================================================================
  function isYearInReviewAvailable(dateInput = new Date()) {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (isNaN(d.getTime())) return false;
    const month = d.getMonth() + 1; // 1–12
    const day = d.getDate();        // 1–31
    return (month === 12 && day >= 15) || (month === 1 && day <= 15);
  }

  function getYearInReviewTargetYear(dateInput = new Date()) {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (isNaN(d.getTime())) return new Date().getFullYear();
    const month = d.getMonth() + 1;
    // In January (Jan 1–15), review the previous calendar year.
    return month === 1 ? d.getFullYear() - 1 : d.getFullYear();
  }

  // =========================================================================
  // 2. ANALYTICS ENGINE (Honest, Zero-Fabrication, Single-Pass Aggregation)
  // =========================================================================
  function calculateYearInReviewStats(allMovies, targetYear) {
    const year = Number(targetYear) || getYearInReviewTargetYear();
    const prevYear = year - 1;

    const cleanMovies = Array.isArray(allMovies)
      ? allMovies.filter((m) => m && m.id && m.Status !== 'Unwatchable')
      : [];

    const yearLogs = [];
    const prevYearRatings = [];
    const seenTitleIds = new Set();
    const uniqueMovies = [];
    const moviesById = new Map();

    // Per-title prior history tracking for accurate First Watch vs Rewatch
    const firstEverDateByMovieId = new Map();
    const logsCountInYearByMovieId = new Map();

    for (let i = 0; i < cleanMovies.length; i++) {
      const movie = cleanMovies[i];
      moviesById.set(movie.id, movie);
      const history = Array.isArray(movie.watchHistory) ? movie.watchHistory : [];
      if (history.length === 0) continue;

      let earliestSortKey = null;
      let movieLogsInTargetYear = 0;

      for (let j = 0; j < history.length; j++) {
        const wh = history[j];
        if (!wh || !wh.date) continue;
        const parsed = yirParseWallClockDate(wh.date);
        if (!parsed) continue;

        if (earliestSortKey === null || parsed.sortKey < earliestSortKey) {
          earliestSortKey = parsed.sortKey;
        }

        const rawRating = wh.rating !== undefined && wh.rating !== null ? String(wh.rating).trim() : '';
        const parsedRating = rawRating !== '' ? parseFloat(rawRating) : NaN;
        const hasValidLogRating = !isNaN(parsedRating) && parsedRating >= 0 && parsedRating <= 5;

        if (parsed.year === prevYear && hasValidLogRating) {
          prevYearRatings.push(parsedRating);
        }

        if (parsed.year === year) {
          movieLogsInTargetYear++;
          yearLogs.push({
            movie,
            watchId: wh.watchId || null,
            rating: hasValidLogRating ? parsedRating : null,
            notes: typeof wh.notes === 'string' ? wh.notes.trim() : '',
            parsed,
          });
          if (!seenTitleIds.has(movie.id)) {
            seenTitleIds.add(movie.id);
            uniqueMovies.push(movie);
          }
        }
      }

      if (earliestSortKey !== null) {
        firstEverDateByMovieId.set(movie.id, earliestSortKey);
      }
      if (movieLogsInTargetYear > 0) {
        logsCountInYearByMovieId.set(movie.id, movieLogsInTargetYear);
      }
    }

    if (yearLogs.length === 0) {
      return {
        year,
        hasData: false,
        totalLogs: 0,
        uniqueTitles: 0,
      };
    }

    // Sort logs chronologically
    yearLogs.sort((a, b) => a.parsed.sortKey.localeCompare(b.parsed.sortKey));

    // --- Volume & Category ---
    const categoryCounts = {};
    let totalWatchTimeMinutes = 0;
    let movieRuntimeMinutes = 0;
    let movieRuntimeCount = 0;
    let runtimeKnownTitles = 0;
    let runtimeMissingTitles = 0;
    let longestMovie = null;
    let shortestMovie = null;

    // Track per-title watch logs in this year
    let firstWatchesCount = 0;
    let rewatchesCount = 0;
    let mostRewatched = null;

    // --- Rhythm ---
    const monthlyCounts = Array(12).fill(0);
    const weekdayCounts = Array(7).fill(0);
    let weekendLogs = 0;
    let weekdayLogs = 0;
    const logsByDateKey = new Map();
    const uniqueDayNumbers = new Set();

    // Explicit time-of-day counts (ONLY when timestamp != 00:00:00)
    const timeBuckets = {
      lateNight: 0,   // 00:01–04:59
      morning: 0,     // 05:00–11:59
      afternoon: 0,   // 12:00–17:59
      evening: 0,     // 18:00–23:59
    };
    let explicitTimeLogsCount = 0;

    // --- Ratings ---
    const ratingDist = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
    let ratingSum = 0;
    let ratedLogsCount = 0;
    const ratedTitlesForHall = [];
    let biggestDisagreement = null; // largest |userRating - (tmdb_vote_average / 2)|

    // --- First pass over logs ---
    const seenInYearForRewatch = new Set();
    for (let i = 0; i < yearLogs.length; i++) {
      const log = yearLogs[i];
      const { movie, parsed, rating } = log;

      monthlyCounts[parsed.month - 1]++;
      weekdayCounts[parsed.dayOfWeek]++;
      if (parsed.dayOfWeek === 0 || parsed.dayOfWeek === 6) weekendLogs++;
      else weekdayLogs++;

      uniqueDayNumbers.add(parsed.utcDayNumber);
      if (!logsByDateKey.has(parsed.dateKey)) {
        logsByDateKey.set(parsed.dateKey, []);
      }
      logsByDateKey.get(parsed.dateKey).push(movie);

      if (parsed.isExplicitTime) {
        explicitTimeLogsCount++;
        if (parsed.hour >= 0 && parsed.hour < 5) timeBuckets.lateNight++;
        else if (parsed.hour >= 5 && parsed.hour < 12) timeBuckets.morning++;
        else if (parsed.hour >= 12 && parsed.hour < 18) timeBuckets.afternoon++;
        else timeBuckets.evening++;
      }

      if (rating !== null) {
        ratingSum += rating;
        ratedLogsCount++;
        const bucket = String(Math.max(1, Math.min(5, Math.round(rating))));
        ratingDist[bucket] = (ratingDist[bucket] || 0) + 1;
      }

      // First watch vs rewatch strictly for non-series titles
      if (movie.Category !== 'Series') {
        const earliestKey = firstEverDateByMovieId.get(movie.id);
        const isFirstEver = earliestKey === parsed.sortKey && !seenInYearForRewatch.has(movie.id);
        if (isFirstEver) {
          firstWatchesCount++;
          seenInYearForRewatch.add(movie.id);
        } else {
          rewatchesCount++;
        }

        if (typeof movie.runtime === 'number' && movie.runtime > 0) {
          totalWatchTimeMinutes += movie.runtime;
        }
      }
    }

    // --- Taste, People, Geography, Era (computed once per unique title) ---
    const genreCounts = {};
    const genreComboCounts = {};
    const countryCounts = {};
    const languageCounts = {};
    const decadeCounts = {};
    const directorCounts = {};
    const directorProfileMap = new Map();
    const actorCounts = {};
    const actorProfileMap = new Map();
    const studioCounts = {};
    const studioLogoMap = new Map();
    const collectionMap = new Map(); // id -> { name, count, totalParts, poster }

    let releaseYearSum = 0;
    let releaseYearCount = 0;
    let oldestTitle = null;
    let newestTitle = null;
    let hiddenGemCandidate = null;
    const posterPool = [];

    for (let i = 0; i < uniqueMovies.length; i++) {
      const movie = uniqueMovies[i];
      const cat = movie.Category || 'Movie';
      categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;

      const poster = yirGetPosterUrl(movie);
      if (poster) posterPool.push({ id: movie.id, name: movie.Name, poster });

      // Runtime accounting (honest coverage)
      if (movie.Category === 'Series') {
        const seriesMins = yirComputeSeriesRuntimeMinutes(movie);
        if (seriesMins !== null && seriesMins > 0) {
          totalWatchTimeMinutes += seriesMins;
          runtimeKnownTitles++;
        } else {
          runtimeMissingTitles++;
        }
      } else {
        if (typeof movie.runtime === 'number' && movie.runtime > 0) {
          runtimeKnownTitles++;
          movieRuntimeMinutes += movie.runtime;
          movieRuntimeCount++;
          if (!longestMovie || movie.runtime > longestMovie.runtime) {
            longestMovie = { id: movie.id, name: movie.Name, runtime: movie.runtime, year: movie.Year, poster };
          }
          if (!shortestMovie || movie.runtime < shortestMovie.runtime) {
            shortestMovie = { id: movie.id, name: movie.Name, runtime: movie.runtime, year: movie.Year, poster };
          }
        } else {
          runtimeMissingTitles++;
        }
      }

      // Most rewatched movie in this year
      if (movie.Category !== 'Series') {
        const cntInYear = logsCountInYearByMovieId.get(movie.id) || 0;
        const totalEver = Array.isArray(movie.watchHistory) ? movie.watchHistory.length : 0;
        if (cntInYear >= 2 && (!mostRewatched || cntInYear > mostRewatched.count)) {
          mostRewatched = { id: movie.id, name: movie.Name, count: cntInYear, totalEver, poster };
        }
      }

      // Overall rating fallback for Hall of Fame & contrarian check
      const movieOverallRating = movie.overallRating !== undefined && movie.overallRating !== null && String(movie.overallRating).trim() !== ''
        ? parseFloat(movie.overallRating)
        : NaN;
      const effectiveRating = !isNaN(movieOverallRating) && movieOverallRating > 0 ? movieOverallRating : null;

      if (effectiveRating !== null && effectiveRating >= 4.5) {
        ratedTitlesForHall.push({
          id: movie.id,
          name: movie.Name,
          year: movie.Year || '',
          rating: effectiveRating,
          poster,
          category: cat,
        });
      }

      // Contrarian gap vs TMDB community rating (scale TMDB /10 to /5)
      if (
        effectiveRating !== null &&
        typeof movie.tmdb_vote_average === 'number' &&
        movie.tmdb_vote_average > 0 &&
        typeof movie.tmdb_vote_count === 'number' &&
        movie.tmdb_vote_count >= 100
      ) {
        const crowdFive = movie.tmdb_vote_average / 2;
        const diff = effectiveRating - crowdFive;
        if (!biggestDisagreement || Math.abs(diff) > Math.abs(biggestDisagreement.diff)) {
          biggestDisagreement = {
            id: movie.id,
            name: movie.Name,
            year: movie.Year || '',
            userRating: effectiveRating,
            crowdRating: Number(crowdFive.toFixed(1)),
            tmdbVoteAverage: Number(movie.tmdb_vote_average.toFixed(1)),
            diff: Number(diff.toFixed(1)),
            poster,
          };
        }
      }

      // Hidden gem pick (well-liked but lower vote count)
      if (
        typeof movie.tmdb_vote_count === 'number' &&
        movie.tmdb_vote_count > 10 &&
        movie.tmdb_vote_count < 1500 &&
        typeof movie.tmdb_vote_average === 'number' &&
        movie.tmdb_vote_average >= 7.0
      ) {
        if (
          !hiddenGemCandidate ||
          movie.tmdb_vote_count < hiddenGemCandidate.voteCount
        ) {
          hiddenGemCandidate = {
            id: movie.id,
            name: movie.Name,
            year: movie.Year || '',
            voteCount: movie.tmdb_vote_count,
            voteAverage: Number(movie.tmdb_vote_average.toFixed(1)),
            userRating: effectiveRating,
            poster,
          };
        }
      }

      // Genres
      const genres = movie.Genre
        ? String(movie.Genre).split(',').map((g) => g.trim()).filter(Boolean)
        : [];
      for (let g = 0; g < genres.length; g++) {
        genreCounts[genres[g]] = (genreCounts[genres[g]] || 0) + 1;
      }
      if (genres.length >= 2) {
        const comboKey = [...genres].sort().slice(0, 2).join(' + ');
        genreComboCounts[comboKey] = (genreComboCounts[comboKey] || 0) + 1;
      }

      // Countries & Languages
      if (movie.Country) {
        String(movie.Country).split(',').map((c) => c.trim()).filter(Boolean).forEach((c) => {
          countryCounts[c] = (countryCounts[c] || 0) + 1;
        });
      }
      if (movie.Language) {
        String(movie.Language).split(',').map((l) => l.trim()).filter(Boolean).forEach((l) => {
          languageCounts[l] = (languageCounts[l] || 0) + 1;
        });
      }

      // Release Year & Decades
      const relYear = parseInt(movie.Year, 10);
      if (!isNaN(relYear) && relYear >= 1888 && relYear <= year + 1) {
        releaseYearSum += relYear;
        releaseYearCount++;
        const decade = `${Math.floor(relYear / 10) * 10}s`;
        decadeCounts[decade] = (decadeCounts[decade] || 0) + 1;
        if (!oldestTitle || relYear < oldestTitle.year) {
          oldestTitle = { id: movie.id, name: movie.Name, year: relYear, poster };
        }
        if (!newestTitle || relYear > newestTitle.year) {
          newestTitle = { id: movie.id, name: movie.Name, year: relYear, poster };
        }
      }

      // Director(s)
      if (movie.director_info && movie.director_info.name) {
        const dName = String(movie.director_info.name).trim();
        if (dName) {
          directorCounts[dName] = (directorCounts[dName] || 0) + 1;
          if (!directorProfileMap.has(dName) && movie.director_info.profile_path) {
            directorProfileMap.set(dName, movie.director_info.profile_path);
          }
        }
      }

      // Top billed cast (limit to first 10)
      if (Array.isArray(movie.full_cast)) {
        const limit = Math.min(movie.full_cast.length, 10);
        for (let c = 0; c < limit; c++) {
          const person = movie.full_cast[c];
          if (person && person.name) {
            const aName = String(person.name).trim();
            if (aName) {
              actorCounts[aName] = (actorCounts[aName] || 0) + 1;
              if (!actorProfileMap.has(aName) && person.profile_path) {
                actorProfileMap.set(aName, person.profile_path);
              }
            }
          }
        }
      }

      // Studios (normalized, limit to first 5)
      if (Array.isArray(movie.production_companies)) {
        const limit = Math.min(movie.production_companies.length, 5);
        for (let s = 0; s < limit; s++) {
          const comp = movie.production_companies[s];
          if (comp && comp.name) {
            const raw = String(comp.name).trim();
            const normalized = YIR_STUDIO_NORMALIZATION[raw] || raw;
            if (normalized) {
              studioCounts[normalized] = (studioCounts[normalized] || 0) + 1;
              if (!studioLogoMap.has(normalized) && comp.logo_path) {
                studioLogoMap.set(normalized, comp.logo_path);
              }
            }
          }
        }
      }

      // Franchises / Collections
      if (movie.tmdb_collection_id && movie.tmdb_collection_name) {
        const key = String(movie.tmdb_collection_id);
        if (!collectionMap.has(key)) {
          collectionMap.set(key, {
            id: key,
            name: movie.tmdb_collection_name,
            count: 0,
            totalParts: Number(movie.tmdb_collection_total_parts) || null,
            poster,
          });
        }
        const entry = collectionMap.get(key);
        entry.count++;
        if (!entry.poster && poster) entry.poster = poster;
      }
    }

    // --- Peak Month & Weekday ---
    let peakMonthIndex = 0;
    for (let m = 1; m < 12; m++) {
      if (monthlyCounts[m] > monthlyCounts[peakMonthIndex]) peakMonthIndex = m;
    }
    let peakWeekdayIndex = 0;
    for (let d = 1; d < 7; d++) {
      if (weekdayCounts[d] > weekdayCounts[peakWeekdayIndex]) peakWeekdayIndex = d;
    }

    // --- Longest Streak (consecutive calendar days) ---
    const sortedDays = Array.from(uniqueDayNumbers).sort((a, b) => a - b);
    let longestStreak = 0;
    let currentStreak = 0;
    for (let i = 0; i < sortedDays.length; i++) {
      if (i === 0 || sortedDays[i] === sortedDays[i - 1] + 1) {
        currentStreak++;
      } else {
        currentStreak = 1;
      }
      if (currentStreak > longestStreak) longestStreak = currentStreak;
    }

    // --- Busiest Single Day ---
    let busiestDay = null;
    logsByDateKey.forEach((moviesOnDay, dateKey) => {
      if (!busiestDay || moviesOnDay.length > busiestDay.count) {
        busiestDay = {
          dateKey,
          label: yirFormatDateShort(dateKey),
          count: moviesOnDay.length,
          titles: moviesOnDay.slice(0, 4).map((m) => m.Name),
        };
      }
    });

    // --- Top Franchise ---
    const topCollection = Array.from(collectionMap.values())
      .filter((c) => c.count >= 2)
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))[0] || null;

    // --- Rating summaries & YoY delta ---
    const avgRating = ratedLogsCount > 0 ? Number((ratingSum / ratedLogsCount).toFixed(2)) : null;
    const prevYearAvgRating = prevYearRatings.length >= 3
      ? Number((prevYearRatings.reduce((a, b) => a + b, 0) / prevYearRatings.length).toFixed(2))
      : null;
    const ratingDelta = avgRating !== null && prevYearAvgRating !== null
      ? Number((avgRating - prevYearAvgRating).toFixed(2))
      : null;

    // Only keep Hall of Fame sorted by rating desc
    ratedTitlesForHall.sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name));

    // Only keep meaningful disagreement (>= 0.8 stars difference)
    if (biggestDisagreement && Math.abs(biggestDisagreement.diff) < 0.8) {
      biggestDisagreement = null;
    }

    // Dominant explicit time-of-day bucket
    let dominantTimeOfDay = null;
    if (explicitTimeLogsCount >= 3) {
      const labels = {
        lateNight: { key: 'lateNight', label: 'Late Night', range: '12 AM – 5 AM', icon: 'fa-moon' },
        morning: { key: 'morning', label: 'Morning', range: '5 AM – 12 PM', icon: 'fa-coffee' },
        afternoon: { key: 'afternoon', label: 'Afternoon', range: '12 PM – 6 PM', icon: 'fa-sun' },
        evening: { key: 'evening', label: 'Evening', range: '6 PM – 12 AM', icon: 'fa-couch' },
      };
      const best = Object.entries(timeBuckets).sort((a, b) => b[1] - a[1])[0];
      if (best && best[1] > 0) {
        dominantTimeOfDay = {
          ...labels[best[0]],
          count: best[1],
          percent: Math.round((best[1] / explicitTimeLogsCount) * 100),
          sampleSize: explicitTimeLogsCount,
        };
      }
    }

    const firstWatch = yearLogs[0];
    const lastWatch = yearLogs[yearLogs.length - 1];

    const stats = {
      year,
      hasData: true,
      totalLogs: yearLogs.length,
      uniqueTitles: uniqueMovies.length,
      categoryCounts,
      runtime: {
        totalMinutes: totalWatchTimeMinutes,
        formatted: totalWatchTimeMinutes > 0 ? yirFormatDuration(totalWatchTimeMinutes) : null,
        avgMovieMinutes: movieRuntimeCount > 0 ? Math.round(movieRuntimeMinutes / movieRuntimeCount) : null,
        knownTitles: runtimeKnownTitles,
        missingTitles: runtimeMissingTitles,
      },
      rhythm: {
        monthlyCounts,
        peakMonth: {
          index: peakMonthIndex,
          name: YIR_MONTH_FULL_NAMES[peakMonthIndex],
          shortName: YIR_MONTH_NAMES[peakMonthIndex],
          count: monthlyCounts[peakMonthIndex],
        },
        weekdayCounts,
        peakWeekday: {
          index: peakWeekdayIndex,
          name: YIR_WEEKDAY_FULL_NAMES[peakWeekdayIndex],
          shortName: YIR_WEEKDAY_NAMES[peakWeekdayIndex],
          count: weekdayCounts[peakWeekdayIndex],
        },
        weekendLogs,
        weekdayLogs,
        weekendPercent: Math.round((weekendLogs / yearLogs.length) * 100),
        longestStreak,
        busiestDay,
        dominantTimeOfDay,
      },
      genres: {
        uniqueCount: Object.keys(genreCounts).length,
        top: yirTopSortedEntries(genreCounts, 6, 1),
        topCombo: yirTopSortedEntries(genreComboCounts, 1, 2)[0] || null,
      },
      world: {
        countryCount: Object.keys(countryCounts).length,
        topCountries: yirTopSortedEntries(countryCounts, 5, 1),
        allCountries: yirTopSortedEntries(countryCounts, 250, 1),
        languageCount: Object.keys(languageCounts).length,
        topLanguages: yirTopSortedEntries(languageCounts, 5, 1),
        decades: Object.entries(decadeCounts)
          .map(([label, count]) => ({ label, count, sort: parseInt(label, 10) || 0 }))
          .sort((a, b) => a.sort - b.sort),
        avgReleaseYear: releaseYearCount > 0 ? Math.round(releaseYearSum / releaseYearCount) : null,
        oldestTitle,
        newestTitle,
      },
      rewatches: {
        firstWatches: firstWatchesCount,
        rewatches: rewatchesCount,
        mostRewatched,
      },
      ratings: {
        average: avgRating,
        ratedCount: ratedLogsCount,
        prevYearAverage: prevYearAvgRating,
        deltaFromPrevYear: ratingDelta,
        distribution: ratingDist,
        hallOfFame: ratedTitlesForHall.slice(0, 6),
        biggestDisagreement,
      },
      creators: (() => {
        const topDir = yirTopSortedEntries(directorCounts, 1, 2)[0] || null;
        const topAct = yirTopSortedEntries(actorCounts, 1, 2)[0] || null;
        const topStu = yirTopSortedEntries(studioCounts, 1, 2)[0] || null;
        const base = typeof global.TMDB_IMAGE_BASE_URL === 'string' ? global.TMDB_IMAGE_BASE_URL : 'https://image.tmdb.org/t/p/';
        const toImg = (p) => {
          if (!p) return null;
          if (/^https?:\/\//i.test(p)) return p;
          return `${base}w185${p.startsWith('/') ? p : '/' + p}`;
        };
        return {
          topDirector: topDir ? { ...topDir, profileUrl: toImg(directorProfileMap.get(topDir.name)) } : null,
          topActor: topAct ? { ...topAct, profileUrl: toImg(actorProfileMap.get(topAct.name)) } : null,
          topStudio: topStu ? { ...topStu, logoUrl: toImg(studioLogoMap.get(topStu.name)) } : null,
          topCollection,
        };
      })(),
      highlights: {
        firstWatch: {
          name: firstWatch.movie.Name,
          date: yirFormatDateShort(firstWatch.parsed.dateKey),
          poster: yirGetPosterUrl(firstWatch.movie),
        },
        lastWatch: {
          name: lastWatch.movie.Name,
          date: yirFormatDateShort(lastWatch.parsed.dateKey),
          poster: yirGetPosterUrl(lastWatch.movie),
        },
        longestMovie: longestMovie && shortestMovie && longestMovie.id !== shortestMovie.id ? longestMovie : longestMovie,
        shortestMovie: longestMovie && shortestMovie && longestMovie.id !== shortestMovie.id ? shortestMovie : null,
        hiddenGem: hiddenGemCandidate,
      },
      posterPool: posterPool.slice(0, 12),
    };

    stats.archetype = determineCinephileArchetype(stats);
    return stats;
  }

  // =========================================================================
  // 3. PLAYFUL INTERPRETATION: CINEPHILE ARCHETYPE (Transparently Labeled)
  // =========================================================================
  function determineCinephileArchetype(stats) {
    if (!stats || !stats.hasData) return null;

    if (stats.rhythm.dominantTimeOfDay && stats.rhythm.dominantTimeOfDay.key === 'lateNight' && stats.rhythm.dominantTimeOfDay.percent >= 40) {
      return {
        title: 'The Midnight Cinephile',
        icon: 'fa-moon',
        accent: '#a78bfa',
        tagline: 'Your best screenings happened after the rest of the world clocked out.',
        evidence: `${stats.rhythm.dominantTimeOfDay.percent}% of your timestamped logs were between 12 AM and 5 AM.`,
      };
    }

    if (stats.rewatches.rewatches >= 4 && stats.rewatches.rewatches / Math.max(1, stats.rewatches.firstWatches + stats.rewatches.rewatches) >= 0.3) {
      return {
        title: 'The Comfort Rewatcher',
        icon: 'fa-redo-alt',
        accent: '#f472b6',
        tagline: 'Why gamble on a stranger when old favorites still hit just right?',
        evidence: `${stats.rewatches.rewatches} of your movie logs this year were rewatches.`,
      };
    }

    if (stats.world.avgReleaseYear !== null && stats.world.avgReleaseYear <= stats.year - 25) {
      return {
        title: 'The Time Traveler',
        icon: 'fa-hourglass-half',
        accent: '#fbbf24',
        tagline: 'You spent the year raiding the cinema archives instead of chasing only new releases.',
        evidence: `Your average release year watched was ${stats.world.avgReleaseYear}.`,
      };
    }

    if (stats.world.countryCount >= 6 && stats.world.languageCount >= 5) {
      return {
        title: 'The Global Passport Holder',
        icon: 'fa-globe-americas',
        accent: '#38bdf8',
        tagline: 'Subtitles did not slow you down—you traveled the world from your couch.',
        evidence: `You watched titles from ${stats.world.countryCount} countries in ${stats.world.languageCount} languages.`,
      };
    }

    if (stats.ratings.average !== null && stats.ratings.ratedCount >= 8 && stats.ratings.average <= 3.1) {
      return {
        title: 'The Tough Critic',
        icon: 'fa-gavel',
        accent: '#fb7185',
        tagline: 'Five stars are earned in your screening room, never handed out lightly.',
        evidence: `Your average rating across ${stats.ratings.ratedCount} rated logs was ${stats.ratings.average} / 5.`,
      };
    }

    if (stats.ratings.average !== null && stats.ratings.ratedCount >= 8 && stats.ratings.average >= 4.2) {
      return {
        title: 'The Pure Enthusiast',
        icon: 'fa-sparkles',
        accent: '#34d399',
        tagline: 'You picked winners all year—and genuinely loved the ride.',
        evidence: `Your average rating across ${stats.ratings.ratedCount} rated logs was ${stats.ratings.average} / 5.`,
      };
    }

    if (stats.rhythm.longestStreak >= 5) {
      return {
        title: 'The Streak Machine',
        icon: 'fa-fire',
        accent: '#fb923c',
        tagline: 'Once you pressed play, you refused to break the momentum.',
        evidence: `You kept a ${stats.rhythm.longestStreak}-day watching streak alive.`,
      };
    }

    if (stats.genres.uniqueCount >= 10) {
      return {
        title: 'The Genre Explorer',
        icon: 'fa-compass',
        accent: '#2dd4bf',
        tagline: 'No single mood could box you in this year.',
        evidence: `You sampled ${stats.genres.uniqueCount} different genres in ${stats.year}.`,
      };
    }

    return {
      title: 'The Intentional Viewer',
      icon: 'fa-ticket-alt',
      accent: '#2dd4bf',
      tagline: 'Every screening counted in your personal cinema diary.',
      evidence: `${stats.uniqueTitles} unique ${stats.uniqueTitles === 1 ? 'title' : 'titles'} logged across ${stats.year}.`,
    };
  }

  // =========================================================================
  // 4. CONDITIONAL STORY CHAPTER BUILDER
  // =========================================================================
  function buildYearInReviewSlides(stats) {
    if (!stats || !stats.hasData) {
      return [{ id: 'empty', label: 'Intro', theme: 'yir-theme-teal' }];
    }

    const slides = [
      { id: 'intro', label: 'Opening', theme: 'yir-theme-cinema' },
      { id: 'volume', label: 'Totals', theme: 'yir-theme-teal' },
      { id: 'rhythm', label: 'Rhythm', theme: 'yir-theme-midnight' },
    ];

    if (stats.archetype && stats.totalLogs >= 3) {
      slides.push({ id: 'persona', label: 'Persona', theme: 'yir-theme-magenta' });
    }

    if (stats.genres.top.length > 0) {
      slides.push({ id: 'genres', label: 'Genres', theme: 'yir-theme-amber' });
    }

    if (stats.world.countryCount > 0 || stats.world.decades.length > 0) {
      slides.push({ id: 'world', label: 'World & Era', theme: 'yir-theme-ocean' });
    }

    if (stats.rewatches.rewatches > 0) {
      slides.push({ id: 'rewatches', label: 'Rewatches', theme: 'yir-theme-rose' });
    }

    if (stats.ratings.ratedCount > 0 || stats.ratings.hallOfFame.length > 0) {
      slides.push({ id: 'ratings', label: 'Ratings', theme: 'yir-theme-gold' });
    }

    const c = stats.creators;
    if (c.topDirector || c.topActor || c.topStudio || c.topCollection) {
      slides.push({ id: 'creators', label: 'Favorites', theme: 'yir-theme-indigo' });
    }

    const h = stats.highlights;
    if (stats.totalLogs >= 2 || h.hiddenGem || (h.longestMovie && h.shortestMovie)) {
      slides.push({ id: 'moments', label: 'Moments', theme: 'yir-theme-emerald' });
    }

    slides.push({ id: 'finale', label: 'Share', theme: 'yir-theme-cinema' });
    return slides;
  }

  // =========================================================================
  // 5. TEXT SUMMARY & CANVAS SHARE CARD GENERATOR
  // =========================================================================
  function generateYearInReviewShareText(stats) {
    if (!stats || !stats.hasData) {
      return `My ${stats ? stats.year : getYearInReviewTargetYear()} Year in Review on KeepMoviEZ is waiting for my first watch log!`;
    }
    const lines = [
      `My ${stats.year} in Cinema — KeepMoviEZ`,
      `• ${stats.uniqueTitles} unique titles (${stats.totalLogs} watch logs)`,
    ];
    if (stats.runtime.formatted) lines.push(`• ${stats.runtime.formatted} watched`);
    if (stats.genres.top[0]) lines.push(`• Top genre: ${stats.genres.top[0].name}`);
    if (stats.rhythm.peakMonth && stats.rhythm.peakMonth.count > 0) {
      lines.push(`• Peak month: ${stats.rhythm.peakMonth.name} (${stats.rhythm.peakMonth.count} logs)`);
    }
    if (stats.ratings.average !== null) lines.push(`• Avg rating: ${stats.ratings.average} / 5`);
    if (stats.archetype) lines.push(`• Cinema persona: ${stats.archetype.title}`);
    return lines.join('\n');
  }

  function yirRoundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function yirLoadPosterSafe(url) {
    return new Promise((resolve) => {
      if (!url || typeof Image === 'undefined') {
        resolve(null);
        return;
      }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const timer = setTimeout(() => resolve(null), 2500);
      img.onload = () => {
        clearTimeout(timer);
        resolve(img);
      };
      img.onerror = () => {
        clearTimeout(timer);
        resolve(null);
      };
      img.src = url;
    });
  }

  async function renderYearInReviewShareCard(stats, aspectRatio = 'story') {
    if (typeof document === 'undefined') return null;

    const dims = {
      story: { w: 1080, h: 1920 },
      portrait: { w: 1080, h: 1350 },
      square: { w: 1080, h: 1080 },
    };
    const { w, h } = dims[aspectRatio] || dims.story;

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    // Theme-aware KeepMoviEZ Canvas Background
    const isDark = typeof document !== 'undefined' && document.body && document.body.classList.contains('dark-theme');
    const bg = ctx.createLinearGradient(0, 0, w, h);
    if (isDark) {
      bg.addColorStop(0, '#1e1e1e');
      bg.addColorStop(0.5, '#253340');
      bg.addColorStop(1, '#2a1a26');
    } else {
      bg.addColorStop(0, '#2c3e50');
      bg.addColorStop(0.55, '#0f5d68');
      bg.addColorStop(1, '#6f1d45');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle glow accents
    const glow1 = ctx.createRadialGradient(w * 0.2, h * 0.15, 20, w * 0.2, h * 0.15, w * 0.7);
    glow1.addColorStop(0, 'rgba(0, 123, 138, 0.38)');
    glow1.addColorStop(1, 'rgba(0, 123, 138, 0)');
    ctx.fillStyle = glow1;
    ctx.fillRect(0, 0, w, h);

    const glow2 = ctx.createRadialGradient(w * 0.85, h * 0.85, 20, w * 0.85, h * 0.85, w * 0.65);
    glow2.addColorStop(0, 'rgba(215, 36, 98, 0.32)');
    glow2.addColorStop(1, 'rgba(215, 36, 98, 0)');
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, w, h);

    const padX = 84;
    let cursorY = aspectRatio === 'square' ? 76 : (aspectRatio === 'portrait' ? 96 : 140);

    // Header brand badge
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    yirRoundRect(ctx, padX, cursorY, 320, 56, 28);
    ctx.fill();
    ctx.fillStyle = '#5eead4';
    ctx.font = "700 24px 'Poppins', Arial, sans-serif";
    ctx.textAlign = 'left';
    ctx.fillText(`KEEPMOVIEZ  •  ${stats.year}`, padX + 26, cursorY + 37);

    cursorY += aspectRatio === 'square' ? 120 : 148;

    // Headline
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${aspectRatio === 'square' ? 68 : 82}px 'Poppins', Arial, sans-serif`;
    ctx.fillText('My Year in Cinema', padX, cursorY);
    cursorY += aspectRatio === 'square' ? 54 : 68;

    if (stats.archetype) {
      ctx.fillStyle = '#fbbf24';
      ctx.font = "600 34px 'Poppins', Arial, sans-serif";
      ctx.fillText(stats.archetype.title, padX, cursorY);
    }
    cursorY += aspectRatio === 'square' ? 56 : 76;

    // Optional poster strip (top 3 from Hall of Fame or posterPool)
    const posterCandidates = (stats.ratings.hallOfFame.length > 0 ? stats.ratings.hallOfFame : stats.posterPool)
      .filter((p) => p.poster)
      .slice(0, 3);

    if (posterCandidates.length > 0 && aspectRatio !== 'square') {
      const imgs = await Promise.all(posterCandidates.map((p) => yirLoadPosterSafe(p.poster)));
      const loaded = imgs.filter(Boolean);
      if (loaded.length > 0) {
        const posterH = aspectRatio === 'story' ? 390 : 280;
        const posterW = Math.round(posterH * 0.67);
        const gap = 28;
        const startX = padX;
        for (let i = 0; i < loaded.length; i++) {
          const px = startX + i * (posterW + gap);
          ctx.save();
          ctx.shadowColor = 'rgba(0,0,0,0.45)';
          ctx.shadowBlur = 24;
          ctx.shadowOffsetY = 10;
          yirRoundRect(ctx, px, cursorY, posterW, posterH, 18);
          ctx.clip();
          ctx.drawImage(loaded[i], px, cursorY, posterW, posterH);
          ctx.restore();
          ctx.strokeStyle = 'rgba(255,255,255,0.22)';
          ctx.lineWidth = 2;
          yirRoundRect(ctx, px, cursorY, posterW, posterH, 18);
          ctx.stroke();
        }
        cursorY += posterH + (aspectRatio === 'story' ? 68 : 50);
      }
    }

    // 2x2 Stat Grid
    const statTiles = [
      { label: 'UNIQUE TITLES', value: String(stats.uniqueTitles) },
      { label: 'WATCH LOGS', value: String(stats.totalLogs) },
      {
        label: stats.runtime.formatted ? 'TIME WATCHED' : 'PEAK MONTH',
        value: stats.runtime.formatted || (stats.rhythm.peakMonth ? stats.rhythm.peakMonth.shortName : '—'),
      },
      {
        label: stats.ratings.average !== null ? 'AVG RATING' : 'GENRES',
        value: stats.ratings.average !== null ? `${stats.ratings.average} / 5` : String(stats.genres.uniqueCount),
      },
    ];

    const gridGap = 26;
    const tileW = (w - padX * 2 - gridGap) / 2;
    const tileH = aspectRatio === 'square' ? 165 : 190;

    for (let i = 0; i < statTiles.length; i++) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const tx = padX + col * (tileW + gridGap);
      const ty = cursorY + row * (tileH + gridGap);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      yirRoundRect(ctx, tx, ty, tileW, tileH, 24);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 2;
      yirRoundRect(ctx, tx, ty, tileW, tileH, 24);
      ctx.stroke();

      ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
      ctx.font = "600 22px 'Poppins', Arial, sans-serif";
      ctx.fillText(statTiles[i].label, tx + 32, ty + 54);

      ctx.fillStyle = '#ffffff';
      ctx.font = "900 58px 'Poppins', Arial, sans-serif";
      ctx.fillText(statTiles[i].value, tx + 32, ty + 132);
    }

    cursorY += tileH * 2 + gridGap + 48;

    // Top Genres pills
    if (stats.genres.top.length > 0 && cursorY < h - 180) {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.75)';
      ctx.font = "600 22px 'Poppins', Arial, sans-serif";
      ctx.fillText('TOP GENRES', padX, cursorY);
      cursorY += 24;

      let px = padX;
      ctx.font = "600 26px 'Poppins', Arial, sans-serif";
      const topThree = stats.genres.top.slice(0, 3);
      for (let i = 0; i < topThree.length; i++) {
        const text = `${topThree[i].name} (${topThree[i].count})`;
        const tw = ctx.measureText(text).width + 44;
        if (px + tw > w - padX) break;
        ctx.fillStyle = i === 0 ? '#007b8a' : (i === 1 ? '#d72462' : 'rgba(255,255,255,0.14)');
        yirRoundRect(ctx, px, cursorY, tw, 56, 28);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(text, px + 22, cursorY + 37);
        px += tw + 16;
      }
      cursorY += 92;
    }

    // Extra highlight footer line
    if (aspectRatio === 'story' && stats.world.countryCount > 0 && cursorY < h - 170) {
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.font = "500 28px 'Poppins', Arial, sans-serif";
      const extraParts = [`${stats.world.countryCount} countries`];
      if (stats.world.languageCount > 0) extraParts.push(`${stats.world.languageCount} languages`);
      if (stats.rhythm.longestStreak >= 2) extraParts.push(`${stats.rhythm.longestStreak}-day streak`);
      ctx.fillText(extraParts.join('  •  '), padX, cursorY + 20);
    }

    // Footer watermark
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.font = "600 24px 'Poppins', Arial, sans-serif";
    ctx.textAlign = 'center';
    ctx.fillText('keepmoviez.nishantadhikari.info.np', w / 2, h - 56);

    return canvas;
  }

  // =========================================================================
  // 6. STORY SLIDE HTML RENDERER (Minimal, Visual-First, Flags, Filter Pills)
  // =========================================================================
  function yirResolveCountryIso2(rawCountry) {
    if (!rawCountry) return null;
    const raw = String(rawCountry).trim();
    const map = typeof global.countryCodeToNameMap === 'object' && global.countryCodeToNameMap ? global.countryCodeToNameMap : {};
    // 2-letter code directly
    if (/^[A-Za-z]{2}$/.test(raw)) {
      const upper = raw.toUpperCase();
      return upper === 'UK' ? 'gb' : upper.toLowerCase();
    }
    // Reverse-lookup full name -> ISO2
    const lower = raw.toLowerCase();
    for (const [code, name] of Object.entries(map)) {
      if (String(name).toLowerCase() === lower) {
        return code.toUpperCase() === 'UK' ? 'gb' : code.toLowerCase();
      }
    }
    return null;
  }

  function yirGetCountryDisplayName(rawCountry) {
    if (typeof global.getCountryFullName === 'function') {
      return global.getCountryFullName(rawCountry);
    }
    const map = typeof global.countryCodeToNameMap === 'object' && global.countryCodeToNameMap ? global.countryCodeToNameMap : {};
    const upper = String(rawCountry || '').trim().toUpperCase();
    return map[upper] || String(rawCountry || '').trim();
  }

  function yirFlagImgHtml(rawCountry) {
    const iso2 = yirResolveCountryIso2(rawCountry);
    const label = yirGetCountryDisplayName(rawCountry);
    if (!iso2) return '';
    return `<img class="yir-flag" src="https://flagcdn.com/w40/${iso2}.png" srcset="https://flagcdn.com/w80/${iso2}.png 2x" width="20" height="15" alt="${yirEscapeHTML(label)} flag" loading="lazy">`;
  }

  function yirFilterButton(type, value, innerHtml, label = value, extraClass = '') {
    return `<button type="button" class="yir-chip yir-chip-btn ${extraClass}" data-yir-filter-type="${yirEscapeHTML(type)}" data-yir-filter-value="${yirEscapeHTML(value)}" data-yir-filter-label="${yirEscapeHTML(label)}" title="Filter library by ${yirEscapeHTML(label)}">${innerHtml}</button>`;
  }

  function yirCountSpan(value, decimals = 0, suffix = '') {
    const num = Number(value);
    if (isNaN(num)) return yirEscapeHTML(value);
    const finalText = decimals > 0 ? num.toFixed(decimals) : String(Math.round(num));
    return `<span class="yir-count" data-yir-count="${num}" data-yir-decimals="${decimals}" data-yir-suffix="${yirEscapeHTML(suffix)}">${finalText}${yirEscapeHTML(suffix)}</span>`;
  }

  function renderPosterBackdropHtml(posters) {
    if (!posters || posters.length === 0) return '';
    const tiles = posters.slice(0, 9).map((p) =>
      `<img src="${yirEscapeHTML(p.poster)}" alt="" loading="lazy" class="yir-mosaic-img">`
    ).join('');
    return `<div class="yir-mosaic" aria-hidden="true">${tiles}</div>`;
  }

  function renderSlideContentHtml(slide, stats) {
    switch (slide.id) {
      case 'empty':
        return `
          <div class="yir-slide-inner yir-center">
            <div class="yir-big-year yir-anim" style="--yir-d:0">${stats.year}</div>
            <h2 class="yir-hero-title yir-anim" style="--yir-d:1">No logs yet.</h2>
            <p class="yir-kicker yir-anim" style="--yir-d:2">Log one watch in ${stats.year} to unlock your recap.</p>
            <button type="button" class="btn yir-btn-primary mt-3 yir-anim" style="--yir-d:3" id="yirCloseEmptyBtn">
              Back to Library
            </button>
          </div>
        `;

      case 'intro':
        return `
          ${renderPosterBackdropHtml(stats.posterPool)}
          <div class="yir-slide-inner yir-center yir-above-mosaic">
            <div class="yir-tag yir-anim" style="--yir-d:0">KEEPMOVIEZ</div>
            <div class="yir-big-year yir-anim" style="--yir-d:1">${stats.year}</div>
            <h2 class="yir-hero-title yir-anim" style="--yir-d:2">Year in Cinema</h2>
            <button type="button" class="btn yir-btn-primary mt-4 yir-anim" style="--yir-d:3" data-yir-nav="next">
              Start <i class="fas fa-arrow-right ml-2" aria-hidden="true"></i>
            </button>
          </div>
        `;

      case 'volume': {
        const catChips = Object.entries(stats.categoryCounts)
          .sort((a, b) => b[1] - a[1])
          .map(([cat, count]) => yirFilterButton('category', cat, `${yirEscapeHTML(cat)} <strong>${count}</strong>`, cat))
          .join('');
        return `
          <div class="yir-slide-inner yir-center">
            <div class="yir-tag yir-anim" style="--yir-d:0">TOTALS</div>
            <div class="yir-mega-num yir-anim" style="--yir-d:1">${yirCountSpan(stats.totalLogs)}</div>
            <div class="yir-kicker yir-anim" style="--yir-d:2">${stats.totalLogs === 1 ? 'watch logged' : 'watches logged'} · <strong>${stats.uniqueTitles}</strong> unique</div>
            <div class="yir-stat-pair yir-anim" style="--yir-d:3">
              <div class="yir-mini-box">
                <div class="yir-mini-val">${stats.runtime.formatted ? yirEscapeHTML(stats.runtime.formatted) : '—'}</div>
                <div class="yir-mini-lbl">${stats.runtime.formatted ? 'Watch time' : 'No runtime data'}</div>
              </div>
              ${stats.runtime.avgMovieMinutes ? `
                <div class="yir-mini-box">
                  <div class="yir-mini-val">${yirCountSpan(stats.runtime.avgMovieMinutes, 0, 'm')}</div>
                  <div class="yir-mini-lbl">Avg movie</div>
                </div>
              ` : ''}
            </div>
            ${stats.runtime.missingTitles > 0 && stats.runtime.formatted ? `<div class="yir-micro yir-anim" style="--yir-d:4">${stats.runtime.missingTitles} missing runtime excluded</div>` : ''}
            <div class="yir-chip-row mt-3 yir-anim" style="--yir-d:4">${catChips}</div>
          </div>
        `;
      }

      case 'rhythm': {
        const maxMonth = Math.max(...stats.rhythm.monthlyCounts, 1);
        const bars = stats.rhythm.monthlyCounts.map((count, idx) => {
          const pct = Math.round((count / maxMonth) * 100);
          const isPeak = idx === stats.rhythm.peakMonth.index && count > 0;
          return `
            <div class="yir-bar-col ${isPeak ? 'is-peak' : ''}" title="${YIR_MONTH_FULL_NAMES[idx]}: ${count}">
              <div class="yir-bar-track">
                <div class="yir-bar-fill" style="--yir-h:${count > 0 ? Math.max(8, pct) : 3}%; --yir-i:${idx}; height:${count > 0 ? Math.max(8, pct) : 3}%"></div>
              </div>
              <span class="yir-bar-label">${YIR_MONTH_NAMES[idx][0]}</span>
            </div>
          `;
        }).join('');
        return `
          <div class="yir-slide-inner">
            <div class="yir-tag yir-anim" style="--yir-d:0">PEAK MONTH</div>
            <h2 class="yir-display yir-anim" style="--yir-d:1">${yirEscapeHTML(stats.rhythm.peakMonth.name)}</h2>
            <div class="yir-kicker yir-anim" style="--yir-d:2">${yirCountSpan(stats.rhythm.peakMonth.count)} watches</div>
            <div class="yir-month-chart yir-anim" style="--yir-d:2" role="img" aria-label="Monthly watch chart">${bars}</div>
            <div class="yir-chip-row mt-3 yir-anim" style="--yir-d:3">
              ${yirFilterButton('watch_month', String(stats.rhythm.peakMonth.index + 1), `<i class="fas fa-calendar mr-1" aria-hidden="true"></i>${yirEscapeHTML(stats.rhythm.peakMonth.shortName)}`, `${stats.rhythm.peakMonth.name} ${stats.year}`)}
              ${yirFilterButton('watch_day', String(stats.rhythm.peakWeekday.index), `<i class="fas fa-calendar-day mr-1" aria-hidden="true"></i>${yirEscapeHTML(stats.rhythm.peakWeekday.name)}`, `${stats.rhythm.peakWeekday.name}s in ${stats.year}`)}
              ${yirFilterButton('watch_day', 'weekend', `<i class="fas fa-couch mr-1" aria-hidden="true"></i>${yirCountSpan(stats.rhythm.weekendPercent, 0, '%')} weekend`, `Weekends in ${stats.year}`)}
              ${stats.rhythm.longestStreak >= 2 ? `<span class="yir-chip"><i class="fas fa-fire mr-1" aria-hidden="true"></i>${yirCountSpan(stats.rhythm.longestStreak, 0, 'd')} streak</span>` : ''}
              ${stats.rhythm.dominantTimeOfDay ? `<span class="yir-chip"><i class="fas ${yirEscapeHTML(stats.rhythm.dominantTimeOfDay.icon)} mr-1" aria-hidden="true"></i>${yirEscapeHTML(stats.rhythm.dominantTimeOfDay.label)}</span>` : ''}
            </div>
          </div>
        `;
      }

      case 'persona': {
        let passportFlagsHtml = '';
        if (stats.archetype && stats.archetype.title === 'The Global Passport Holder') {
          const allCountries = Array.isArray(stats.world.allCountries) && stats.world.allCountries.length > 0
            ? stats.world.allCountries
            : stats.world.topCountries;
          const densityClass = allCountries.length > 40 ? 'is-ultra' : (allCountries.length > 16 ? 'is-dense' : '');
          const tiles = allCountries.map((c) => {
            const fullName = yirGetCountryDisplayName(c.name);
            const iso2 = yirResolveCountryIso2(c.name);
            if (!iso2) {
              return yirFilterButton('country', c.name, yirEscapeHTML(c.name), `${fullName} (${c.count})`, 'yir-flag-tile-fallback');
            }
            return `<button type="button" class="yir-flag-tile" data-yir-filter-type="country" data-yir-filter-value="${yirEscapeHTML(c.name)}" data-yir-filter-label="${yirEscapeHTML(fullName)}" title="${yirEscapeHTML(fullName)} (${c.count})" aria-label="${yirEscapeHTML(fullName)} (${c.count})">
              <img src="https://flagcdn.com/w80/${iso2}.png" alt="${yirEscapeHTML(fullName)}" loading="lazy">
            </button>`;
          }).join('');
          passportFlagsHtml = tiles
            ? `<div class="yir-flag-wall ${densityClass} mt-3 yir-anim" style="--yir-d:4" role="group" aria-label="Countries watched">${tiles}</div>`
            : '';
        }
        return `
          <div class="yir-slide-inner yir-center">
            <div class="yir-tag yir-anim" style="--yir-d:0">YOUR VIBE</div>
            <div class="yir-persona-orb yir-anim" style="--yir-d:1; --orb-color:${yirEscapeHTML(stats.archetype.accent)}">
              <i class="fas ${yirEscapeHTML(stats.archetype.icon)}" aria-hidden="true"></i>
            </div>
            <h2 class="yir-hero-title yir-anim" style="--yir-d:2">${yirEscapeHTML(stats.archetype.title)}</h2>
            <div class="yir-evidence yir-anim" style="--yir-d:3">${yirEscapeHTML(stats.archetype.evidence)}</div>
            ${passportFlagsHtml}
          </div>
        `;
      }

      case 'genres': {
        const maxG = stats.genres.top[0].count || 1;
        const rows = stats.genres.top.slice(0, 5).map((g, i) => `
          <button type="button" class="yir-rank-row yir-rank-btn yir-anim" style="--yir-d:${i + 1}" data-yir-filter-type="genre" data-yir-filter-value="${yirEscapeHTML(g.name)}" data-yir-filter-label="${yirEscapeHTML(g.name)}" title="Filter library by ${yirEscapeHTML(g.name)}">
            <div class="yir-rank-head">
              <span>${yirEscapeHTML(g.name)}</span>
              <strong>${g.count} <i class="fas fa-arrow-up-right-from-square yir-link-hint" aria-hidden="true"></i></strong>
            </div>
            <div class="yir-rank-track">
              <div class="yir-rank-fill" style="--yir-w:${Math.max(10, Math.round((g.count / maxG) * 100))}%; --yir-i:${i}; width:${Math.max(10, Math.round((g.count / maxG) * 100))}%"></div>
            </div>
          </button>
        `).join('');
        const comboChip = stats.genres.topCombo
          ? yirFilterButton('genre_combo', stats.genres.topCombo.name, `Top duo: <strong>${yirEscapeHTML(stats.genres.topCombo.name)}</strong>`, stats.genres.topCombo.name)
          : '';
        return `
          <div class="yir-slide-inner">
            <div class="yir-tag yir-anim" style="--yir-d:0">TOP GENRES</div>
            <h2 class="yir-display yir-anim" style="--yir-d:1">${yirEscapeHTML(stats.genres.top[0].name)}</h2>
            <div class="yir-rank-list mt-3">${rows}</div>
            ${comboChip ? `<div class="yir-chip-row mt-3 yir-anim" style="--yir-d:4">${comboChip}</div>` : ''}
          </div>
        `;
      }

      case 'world': {
        const allCountries = Array.isArray(stats.world.allCountries) && stats.world.allCountries.length > 0
          ? stats.world.allCountries
          : stats.world.topCountries;
        const densityClass = allCountries.length > 40 ? 'is-ultra' : (allCountries.length > 16 ? 'is-dense' : '');
        const flagsWallHtml = allCountries.map((c) => {
          const fullName = yirGetCountryDisplayName(c.name);
          const iso2 = yirResolveCountryIso2(c.name);
          if (!iso2) {
            return yirFilterButton('country', c.name, yirEscapeHTML(c.name), `${fullName} (${c.count})`, 'yir-flag-tile-fallback');
          }
          return `<button type="button" class="yir-flag-tile" data-yir-filter-type="country" data-yir-filter-value="${yirEscapeHTML(c.name)}" data-yir-filter-label="${yirEscapeHTML(fullName)}" title="${yirEscapeHTML(fullName)} (${c.count})" aria-label="${yirEscapeHTML(fullName)} (${c.count})">
            <img src="https://flagcdn.com/w80/${iso2}.png" alt="${yirEscapeHTML(fullName)}" loading="lazy">
          </button>`;
        }).join('');
        const langChipsHtml = stats.world.topLanguages.slice(0, 4).map((l) =>
          yirFilterButton('language', l.name, `${yirEscapeHTML(l.name)} <strong>${l.count}</strong>`, l.name)
        ).join('');
        const decadesHtml = stats.world.decades.slice(-5).map((d) =>
          yirFilterButton('decade', d.label, `${yirEscapeHTML(d.label)} <strong>${d.count}</strong>`, d.label)
        ).join('');
        return `
          <div class="yir-slide-inner yir-center">
            <div class="yir-tag yir-anim" style="--yir-d:0">WORLD & ERA</div>
            <div class="yir-stat-pair yir-anim" style="--yir-d:1">
              <div class="yir-mini-box">
                <div class="yir-mega-sm">${yirCountSpan(stats.world.countryCount)}</div>
                <div class="yir-mini-lbl">${stats.world.countryCount === 1 ? 'Country' : 'Countries'}</div>
              </div>
              <div class="yir-mini-box">
                <div class="yir-mega-sm">${yirCountSpan(stats.world.languageCount)}</div>
                <div class="yir-mini-lbl">${stats.world.languageCount === 1 ? 'Language' : 'Languages'}</div>
              </div>
            </div>
            ${flagsWallHtml ? `<div class="yir-flag-wall ${densityClass} mt-3 yir-anim" style="--yir-d:2" role="group" aria-label="Countries watched">${flagsWallHtml}</div>` : ''}
            ${langChipsHtml ? `<div class="yir-chip-row mt-2 yir-anim" style="--yir-d:3">${langChipsHtml}</div>` : ''}
            ${stats.world.avgReleaseYear ? `<div class="yir-kicker mt-2 mb-2 yir-anim" style="--yir-d:3">Avg year: <strong>${stats.world.avgReleaseYear}</strong></div>` : ''}
            ${decadesHtml ? `<div class="yir-chip-row yir-anim" style="--yir-d:4">${decadesHtml}</div>` : ''}
          </div>
        `;
      }

      case 'rewatches': {
        const total = Math.max(1, stats.rewatches.firstWatches + stats.rewatches.rewatches);
        const firstPct = Math.round((stats.rewatches.firstWatches / total) * 100);
        const rewatchPct = 100 - firstPct;
        return `
          <div class="yir-slide-inner yir-center">
            <div class="yir-tag yir-anim" style="--yir-d:0">NEW VS REWATCH</div>
            <div class="yir-mega-num yir-anim" style="--yir-d:1">${yirCountSpan(stats.rewatches.rewatches)}</div>
            <div class="yir-kicker yir-anim" style="--yir-d:2">movie ${stats.rewatches.rewatches === 1 ? 'rewatch' : 'rewatches'}</div>
            <div class="yir-split-bar mt-3 yir-anim" style="--yir-d:2" role="img" aria-label="${firstPct}% new, ${rewatchPct}% rewatches">
              <div class="yir-split-a" style="width:${firstPct}%">${firstPct}% New</div>
              <div class="yir-split-b" style="width:${rewatchPct}%">${rewatchPct}%</div>
            </div>
            ${stats.rewatches.mostRewatched ? `
              <div class="yir-spotlight mt-4 yir-anim" style="--yir-d:3">
                ${stats.rewatches.mostRewatched.poster ? `<img src="${yirEscapeHTML(stats.rewatches.mostRewatched.poster)}" alt="${yirEscapeHTML(stats.rewatches.mostRewatched.name)}" class="yir-spotlight-poster">` : ''}
                <div class="text-left">
                  <div class="yir-mini-lbl">Most rewatched</div>
                  <div class="yir-mini-title">${yirEscapeHTML(stats.rewatches.mostRewatched.name)}</div>
                  <div class="yir-micro">${stats.rewatches.mostRewatched.count}× in ${stats.year}</div>
                </div>
              </div>
            ` : ''}
          </div>
        `;
      }

      case 'ratings': {
        const hall = stats.ratings.hallOfFame.slice(0, 4).map((m, i) => `
          <div class="yir-hall-item yir-anim" style="--yir-d:${i + 1}">
            ${m.poster ? `<img src="${yirEscapeHTML(m.poster)}" alt="${yirEscapeHTML(m.name)}" class="yir-hall-poster">` : `<div class="yir-hall-fallback">${yirEscapeHTML(m.name)}</div>`}
            <div class="yir-hall-badge">★ ${m.rating}</div>
          </div>
        `).join('');
        const deltaHtml = stats.ratings.deltaFromPrevYear !== null
          ? `<span class="yir-chip">${stats.ratings.deltaFromPrevYear >= 0 ? '+' : ''}${stats.ratings.deltaFromPrevYear} vs ${stats.year - 1}</span>`
          : '';
        const hotTake = stats.ratings.biggestDisagreement;
        return `
          <div class="yir-slide-inner yir-center">
            <div class="yir-tag yir-anim" style="--yir-d:0">RATINGS</div>
            ${stats.ratings.average !== null ? `
              <div class="yir-rating-hero yir-anim" style="--yir-d:1">
                ${yirCountSpan(stats.ratings.average, 2)}<span class="yir-rating-denom">/5</span>
              </div>
            ` : `<h2 class="yir-display yir-anim" style="--yir-d:1">Favorites</h2>`}
            ${deltaHtml ? `<div class="yir-chip-row mb-2 yir-anim" style="--yir-d:2">${deltaHtml}</div>` : ''}
            ${hall ? `<div class="yir-hall-grid mt-2">${hall}</div>` : ''}
            ${hotTake ? `
              <div class="yir-evidence yir-evidence-poster mt-3 yir-anim" style="--yir-d:4">
                ${hotTake.poster ? `<img src="${yirEscapeHTML(hotTake.poster)}" alt="${yirEscapeHTML(hotTake.name)}" class="yir-mini-poster">` : ''}
                <div class="text-left">
                  <div class="yir-mini-lbl">Hot take</div>
                  <div><strong>${yirEscapeHTML(hotTake.name)}</strong> · You ${hotTake.userRating} vs ${hotTake.crowdRating}</div>
                </div>
              </div>
            ` : ''}
          </div>
        `;
      }

      case 'creators': {
        const c = stats.creators;
        const cards = [
          c.topDirector ? { label: 'Director', icon: 'fa-video', name: c.topDirector.name, sub: `${c.topDirector.count} titles`, img: c.topDirector.profileUrl, imgType: 'avatar' } : null,
          c.topActor ? { label: 'Actor', icon: 'fa-star', name: c.topActor.name, sub: `${c.topActor.count} titles`, img: c.topActor.profileUrl, imgType: 'avatar' } : null,
          c.topStudio ? { label: 'Studio', icon: 'fa-building', name: c.topStudio.name, sub: `${c.topStudio.count} titles`, img: c.topStudio.logoUrl, imgType: 'logo' } : null,
          c.topCollection ? { label: 'Franchise', icon: 'fa-layer-group', name: c.topCollection.name, sub: `${c.topCollection.count} watched`, img: c.topCollection.poster, imgType: 'poster' } : null,
        ].filter(Boolean).map((item, i) => {
          let mediaHtml = `<div class="yir-avatar-fallback"><i class="fas ${item.icon}" aria-hidden="true"></i></div>`;
          if (item.img) {
            if (item.imgType === 'avatar') mediaHtml = `<img src="${yirEscapeHTML(item.img)}" alt="${yirEscapeHTML(item.name)}" class="yir-avatar" loading="lazy">`;
            else if (item.imgType === 'logo') mediaHtml = `<div class="yir-studio-logo-wrap"><img src="${yirEscapeHTML(item.img)}" alt="${yirEscapeHTML(item.name)}" class="yir-studio-logo" loading="lazy"></div>`;
            else mediaHtml = `<img src="${yirEscapeHTML(item.img)}" alt="${yirEscapeHTML(item.name)}" class="yir-creator-poster" loading="lazy">`;
          }
          return `
            <div class="yir-mini-box yir-creator-card yir-anim" style="--yir-d:${i + 1}">
              ${mediaHtml}
              <div class="yir-mini-lbl">${item.label}</div>
              <div class="yir-mini-title">${yirEscapeHTML(item.name)}</div>
              <div class="yir-micro">${yirEscapeHTML(item.sub)}</div>
            </div>
          `;
        }).join('');
        return `
          <div class="yir-slide-inner yir-center">
            <div class="yir-tag yir-anim" style="--yir-d:0">FAVORITES</div>
            <h2 class="yir-display yir-anim" style="--yir-d:0">Your Regulars</h2>
            <div class="yir-stat-pair mt-3">${cards}</div>
          </div>
        `;
      }

      case 'moments': {
        const h = stats.highlights;
        const b = stats.rhythm.busiestDay;
        const renderMomentCard = (label, title, sub, poster, delay) => `
          <div class="yir-mini-box yir-moment-card yir-anim" style="--yir-d:${delay}">
            ${poster ? `<img src="${yirEscapeHTML(poster)}" alt="${yirEscapeHTML(title)}" class="yir-mini-poster" loading="lazy">` : ''}
            <div class="yir-moment-text">
              <div class="yir-mini-lbl">${label}</div>
              <div class="yir-mini-title">${yirEscapeHTML(title)}</div>
              ${sub ? `<div class="yir-micro">${yirEscapeHTML(sub)}</div>` : ''}
            </div>
          </div>
        `;
        const items = [
          renderMomentCard(`First · ${yirEscapeHTML(h.firstWatch.date)}`, h.firstWatch.name, '', h.firstWatch.poster, 1),
          renderMomentCard(`Latest · ${yirEscapeHTML(h.lastWatch.date)}`, h.lastWatch.name, '', h.lastWatch.poster, 2),
        ];
        if (b && b.count >= 2) {
          items.push(renderMomentCard(`Peak day · ${yirEscapeHTML(b.label)}`, `${b.count} titles`, '', '', 3));
        }
        if (h.hiddenGem) {
          items.push(renderMomentCard('Hidden gem', h.hiddenGem.name, `${h.hiddenGem.voteAverage}/10 · ${h.hiddenGem.voteCount.toLocaleString()} votes`, h.hiddenGem.poster, 3));
        }
        if (h.longestMovie) {
          items.push(renderMomentCard('Longest', h.longestMovie.name, yirFormatDuration(h.longestMovie.runtime), h.longestMovie.poster, 4));
        }
        if (h.shortestMovie) {
          items.push(renderMomentCard('Shortest', h.shortestMovie.name, yirFormatDuration(h.shortestMovie.runtime), h.shortestMovie.poster, 4));
        }
        return `
          <div class="yir-slide-inner yir-center">
            <div class="yir-tag yir-anim" style="--yir-d:0">MOMENTS</div>
            <div class="yir-stat-pair mt-2">${items.join('')}</div>
          </div>
        `;
      }

      case 'finale':
        return `
          <div class="yir-slide-inner yir-center">
            <div class="yir-tag yir-anim" style="--yir-d:0">${stats.year} RECAP</div>
            <div class="yir-share-preview-box yir-anim" style="--yir-d:1">
              <div id="yirShareLoading" class="py-4"><i class="fas fa-spinner fa-spin fa-lg" aria-hidden="true"></i></div>
              <img id="yirSharePreviewImg" class="yir-share-img d-none" alt="Year in Review share card">
            </div>
            <div class="yir-aspect-row mt-2 yir-anim" style="--yir-d:2" role="group" aria-label="Share card format">
              <button type="button" class="yir-aspect-btn active" data-yir-aspect="story">9:16</button>
              <button type="button" class="yir-aspect-btn" data-yir-aspect="portrait">4:5</button>
              <button type="button" class="yir-aspect-btn" data-yir-aspect="square">1:1</button>
            </div>
            <div class="yir-action-row mt-2 yir-anim" style="--yir-d:3">
              <button type="button" class="btn yir-btn-primary" id="yirDownloadBtn"><i class="fas fa-download mr-1" aria-hidden="true"></i>Save</button>
              <button type="button" class="btn yir-btn-secondary" id="yirNativeShareBtn"><i class="fas fa-share-alt mr-1" aria-hidden="true"></i>Share</button>
              <button type="button" class="btn yir-btn-ghost" id="yirCopyTextBtn" aria-label="Copy summary text"><i class="fas fa-copy" aria-hidden="true"></i></button>
              <button type="button" class="btn yir-btn-ghost" id="yirReplayBtn" aria-label="Replay recap"><i class="fas fa-redo" aria-hidden="true"></i></button>
            </div>
          </div>
        `;

      default:
        return '';
    }
  }

  function animateYirCounters(container) {
    if (!container || typeof global.requestAnimationFrame !== 'function') return;
    const prefersReduced = typeof global.matchMedia === 'function' && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const nodes = container.querySelectorAll('[data-yir-count]');
    nodes.forEach((el) => {
      const target = parseFloat(el.dataset.yirCount);
      const decimals = parseInt(el.dataset.yirDecimals || '0', 10);
      const suffix = el.dataset.yirSuffix || '';
      if (isNaN(target) || target === 0) return;

      const duration = 680;
      const start = performance.now();
      const tick = (now) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        const val = target * eased;
        el.textContent = (decimals > 0 ? val.toFixed(decimals) : String(Math.round(val))) + suffix;
        if (t < 1) {
          global.requestAnimationFrame(tick);
        } else {
          el.textContent = (decimals > 0 ? target.toFixed(decimals) : String(Math.round(target))) + suffix;
        }
      };
      global.requestAnimationFrame(tick);
    });
  }

  // =========================================================================
  // 7. INTERACTIVE OVERLAY CONTROLLER
  // =========================================================================
  const yirState = {
    isOpen: false,
    stats: null,
    statsYear: null,
    slides: [],
    currentIndex: 0,
    resumeIndex: 0,
    direction: 'next',
    aspectRatio: 'story',
    currentBlob: null,
    touchStartX: null,
    touchMoved: false,
    lastFocusedEl: null,
  };

  function applyYirFilterToMainPage(filterType, filterValue, displayLabel) {
    // Save current slide in runtime memory so reopening resumes right here
    yirState.resumeIndex = yirState.currentIndex;

    if (typeof global.activeFilters === 'object' && global.activeFilters) {
      global.activeFilters.category = 'all';
      global.activeFilters.country = 'all';
      global.activeFilters.language = 'all';
      global.activeFilters.decade = 'all';
      global.activeFilters.status = 'all';
      global.activeFilters.watchYear = String(yirState.stats ? yirState.stats.year : getYearInReviewTargetYear());
      global.activeFilters.watchMonth = 'all';
      global.activeFilters.watchDay = 'all';
      global.activeFilters.genres = [];
      global.activeFilters.genreLogic = 'AND';

      if (filterType === 'category') global.activeFilters.category = filterValue;
      else if (filterType === 'country') global.activeFilters.country = filterValue;
      else if (filterType === 'language') global.activeFilters.language = filterValue;
      else if (filterType === 'decade') global.activeFilters.decade = filterValue;
      else if (filterType === 'watch_month') global.activeFilters.watchMonth = String(filterValue);
      else if (filterType === 'watch_day') global.activeFilters.watchDay = String(filterValue);
      else if (filterType === 'genre') global.activeFilters.genres = [filterValue];
      else if (filterType === 'genre_combo') {
        global.activeFilters.genres = String(filterValue).split('+').map((s) => s.trim()).filter(Boolean);
        global.activeFilters.genreLogic = 'AND';
      }
    }

    // Clear navbar search so the clicked filter shows clean results
    if (typeof global.filterQuery !== 'undefined') global.filterQuery = '';
    const navInput = document.getElementById('filterInputNavbar');
    if (navInput) navInput.value = '';
    const clearSearchBtn = document.getElementById('clearSearchBtn');
    if (clearSearchBtn) clearSearchBtn.style.display = 'none';

    closeYearInReview();
    if (typeof global.populateFilterModalOptions === 'function') global.populateFilterModalOptions();
    if (typeof global.renderMovieCards === 'function') global.renderMovieCards(true);
    if (typeof global.showToast === 'function') {
      global.showToast('Filter Applied', `Showing: ${displayLabel || filterValue}`, 'info');
    }
  }

  function updateYearInReviewMenuVisibility(dateInput) {
    if (typeof document === 'undefined') return false;
    const btn = document.getElementById('menuYearInReviewBtn');
    if (!btn) return false;
    const available = isYearInReviewAvailable(dateInput);
    const targetYear = getYearInReviewTargetYear(dateInput);
    if (available) {
      btn.classList.add('d-flex');
      btn.style.removeProperty('display');
      const labelEl = btn.querySelector('.yir-menu-label');
      if (labelEl) labelEl.textContent = `${targetYear} Year in Review`;
      btn.setAttribute('aria-label', `Open ${targetYear} Year in Review`);
    } else {
      btn.classList.remove('d-flex');
      btn.style.display = 'none';
    }
    return available;
  }

  async function refreshYirSharePreview() {
    if (!yirState.stats || !yirState.stats.hasData) return;
    const imgEl = document.getElementById('yirSharePreviewImg');
    const loadEl = document.getElementById('yirShareLoading');
    if (!imgEl || !loadEl) return;

    loadEl.classList.remove('d-none');
    imgEl.classList.add('d-none');
    yirState.currentBlob = null;

    const canvas = await renderYearInReviewShareCard(yirState.stats, yirState.aspectRatio);
    if (!canvas) return;

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return;
    yirState.currentBlob = blob;

    if (imgEl.dataset.objectUrl) {
      URL.revokeObjectURL(imgEl.dataset.objectUrl);
    }
    const url = URL.createObjectURL(blob);
    imgEl.dataset.objectUrl = url;
    imgEl.src = url;
    imgEl.classList.remove('d-none');
    loadEl.classList.add('d-none');
  }

  function renderCurrentYirSlide() {
    const overlay = document.getElementById('yearInReviewOverlay');
    if (!overlay) return;

    const slide = yirState.slides[yirState.currentIndex];
    if (!slide) return;

    const progressEl = overlay.querySelector('.yir-progress-segments');
    if (progressEl) {
      progressEl.innerHTML = yirState.slides.map((s, idx) => `
        <button type="button" class="yir-seg ${idx < yirState.currentIndex ? 'done' : ''} ${idx === yirState.currentIndex ? 'active' : ''}" data-yir-jump="${idx}" aria-label="Go to slide ${idx + 1}: ${yirEscapeHTML(s.label)}" title="${yirEscapeHTML(s.label)}">
          <span></span>
        </button>
      `).join('');
    }

    const stageEl = overlay.querySelector('.yir-stage');
    if (stageEl) {
      const dirClass = yirState.direction === 'prev' ? 'yir-enter-prev' : 'yir-enter-next';
      stageEl.className = `yir-stage ${slide.theme}`;
      stageEl.innerHTML = `<div class="yir-slide-enter ${dirClass}">${renderSlideContentHtml(slide, yirState.stats)}</div>`;
      stageEl.scrollTop = 0;
      animateYirCounters(stageEl);
    }

    const counterEl = overlay.querySelector('#yirSlideCounter');
    if (counterEl) counterEl.textContent = `${yirState.currentIndex + 1} / ${yirState.slides.length}`;

    // Always keep runtime resume index synced
    yirState.resumeIndex = yirState.currentIndex;

    if (slide.id === 'finale') {
      refreshYirSharePreview();
    }
  }

  function yirGoToSlide(index) {
    const clamped = Math.max(0, Math.min(yirState.slides.length - 1, index));
    if (clamped === yirState.currentIndex) return;
    yirState.direction = clamped > yirState.currentIndex ? 'next' : 'prev';
    yirState.currentIndex = clamped;
    renderCurrentYirSlide();
  }

  function closeYearInReview() {
    const overlay = document.getElementById('yearInReviewOverlay');
    if (!overlay) return;
    yirState.resumeIndex = yirState.currentIndex;
    yirState.isOpen = false;
    overlay.classList.remove('is-open');
    overlay.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('yir-no-scroll');

    const imgEl = document.getElementById('yirSharePreviewImg');
    if (imgEl && imgEl.dataset.objectUrl) {
      URL.revokeObjectURL(imgEl.dataset.objectUrl);
      delete imgEl.dataset.objectUrl;
    }

    if (yirState.lastFocusedEl && typeof yirState.lastFocusedEl.focus === 'function') {
      yirState.lastFocusedEl.focus();
    }
  }

  function bindYirOverlayEvents(overlay) {
    if (overlay.dataset.yirBound === 'true') return;
    overlay.dataset.yirBound = 'true';

    overlay.addEventListener('click', async (e) => {
      const target = e.target;
      if (target.closest('#yirCloseBtn') || target.closest('#yirCloseEmptyBtn')) {
        closeYearInReview();
        return;
      }
      if (target.closest('#yirPrevBtn') || target.closest('[data-yir-nav="prev"]')) {
        yirGoToSlide(yirState.currentIndex - 1);
        return;
      }
      if (target.closest('#yirNextBtn') || target.closest('[data-yir-nav="next"]')) {
        yirGoToSlide(yirState.currentIndex + 1);
        return;
      }
      const jumpBtn = target.closest('[data-yir-jump]');
      if (jumpBtn) {
        yirGoToSlide(parseInt(jumpBtn.dataset.yirJump, 10));
        return;
      }
      const filterBtn = target.closest('[data-yir-filter-type]');
      if (filterBtn) {
        applyYirFilterToMainPage(
          filterBtn.dataset.yirFilterType,
          filterBtn.dataset.yirFilterValue,
          filterBtn.dataset.yirFilterLabel
        );
        return;
      }
      if (target.closest('#yirReplayBtn')) {
        yirState.resumeIndex = 0;
        yirGoToSlide(0);
        return;
      }
      const aspectBtn = target.closest('[data-yir-aspect]');
      if (aspectBtn) {
        yirState.aspectRatio = aspectBtn.dataset.yirAspect;
        overlay.querySelectorAll('[data-yir-aspect]').forEach((b) => b.classList.toggle('active', b === aspectBtn));
        refreshYirSharePreview();
        return;
      }
      if (target.closest('#yirDownloadBtn') && yirState.currentBlob) {
        const a = document.createElement('a');
        const url = URL.createObjectURL(yirState.currentBlob);
        a.href = url;
        a.download = `KeepMoviEZ_${yirState.stats.year}_Year_in_Review_${yirState.aspectRatio}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        if (typeof global.showToast === 'function') {
          global.showToast('Saved', 'Your Year in Review card has been downloaded.', 'success');
        }
        return;
      }
      if (target.closest('#yirNativeShareBtn')) {
        const text = generateYearInReviewShareText(yirState.stats);
        if (navigator.share && yirState.currentBlob) {
          try {
            const file = new File(
              [yirState.currentBlob],
              `KeepMoviEZ_${yirState.stats.year}_Recap.png`,
              { type: 'image/png' }
            );
            if (navigator.canShare && navigator.canShare({ files: [file] })) {
              await navigator.share({ title: `My ${yirState.stats.year} in Cinema`, text, files: [file] });
              return;
            }
            await navigator.share({ title: `My ${yirState.stats.year} in Cinema`, text });
            return;
          } catch (err) {
            if (err && err.name === 'AbortError') return;
          }
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
          if (typeof global.showToast === 'function') {
            global.showToast('Copied Summary', 'Share isn\'t supported on this browser, so your recap text was copied.', 'info');
          }
        }
        return;
      }
      if (target.closest('#yirCopyTextBtn')) {
        const text = generateYearInReviewShareText(yirState.stats);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
          if (typeof global.showToast === 'function') {
            global.showToast('Copied!', 'Recap summary copied to clipboard.', 'success');
          }
        }
        return;
      }

      // Story-style tap left/right navigation on stage background (ignores interactive controls)
      const stageClick = target.closest('.yir-stage');
      if (stageClick && !yirState.touchMoved && !target.closest('button, a, input, select, label, .yir-share-preview-box')) {
        const rect = stageClick.getBoundingClientRect();
        const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
        if (relX < 0.35) yirGoToSlide(yirState.currentIndex - 1);
        else yirGoToSlide(yirState.currentIndex + 1);
      }
    });

    // Touch swipe navigation
    overlay.addEventListener('touchstart', (e) => {
      yirState.touchMoved = false;
      if (e.touches && e.touches.length === 1) {
        yirState.touchStartX = e.touches[0].clientX;
      }
    }, { passive: true });

    overlay.addEventListener('touchend', (e) => {
      if (yirState.touchStartX === null || !e.changedTouches || e.changedTouches.length === 0) return;
      const dx = e.changedTouches[0].clientX - yirState.touchStartX;
      yirState.touchStartX = null;
      if (Math.abs(dx) < 55) return;
      yirState.touchMoved = true;
      if (dx < 0) yirGoToSlide(yirState.currentIndex + 1);
      else yirGoToSlide(yirState.currentIndex - 1);
    }, { passive: true });

    document.addEventListener('keydown', (e) => {
      if (!yirState.isOpen) return;
      if (e.key === 'Escape') {
        closeYearInReview();
      } else if (e.key === 'ArrowRight') {
        yirGoToSlide(yirState.currentIndex + 1);
      } else if (e.key === 'ArrowLeft') {
        yirGoToSlide(yirState.currentIndex - 1);
      }
    });
  }

  function openYearInReview(dateOverride) {
    if (typeof document === 'undefined') return;
    const overlay = document.getElementById('yearInReviewOverlay');
    if (!overlay) return;

    const targetYear = getYearInReviewTargetYear(dateOverride);
    const data = Array.isArray(global.movieData) ? global.movieData : [];

    yirState.lastFocusedEl = document.activeElement;
    yirState.stats = calculateYearInReviewStats(data, targetYear);
    yirState.slides = buildYearInReviewSlides(yirState.stats);

    // Resume where user left off within the same session (runtime variable only, no localStorage)
    if (yirState.statsYear === targetYear && yirState.resumeIndex > 0) {
      yirState.currentIndex = Math.min(yirState.resumeIndex, yirState.slides.length - 1);
    } else {
      yirState.currentIndex = 0;
      yirState.resumeIndex = 0;
    }
    yirState.statsYear = targetYear;
    yirState.direction = 'next';
    yirState.aspectRatio = 'story';
    yirState.isOpen = true;

    overlay.innerHTML = `
      <div class="yir-shell" role="dialog" aria-modal="true" aria-label="${targetYear} Year in Review">
        <div class="yir-topbar yir-topbar-floating">
          <div class="yir-progress-segments"></div>
          <div class="yir-topbar-meta">
            <span class="yir-counter-pill" id="yirSlideCounter">1 / 1</span>
            <button type="button" class="yir-close-btn" id="yirCloseBtn" aria-label="Close Year in Review">
              <span aria-hidden="true">&times;</span>
            </button>
          </div>
        </div>
        <div class="yir-stage"></div>
      </div>
    `;

    bindYirOverlayEvents(overlay);
    renderCurrentYirSlide();

    overlay.classList.add('is-open');
    overlay.setAttribute('aria-hidden', 'false');
    document.body.classList.add('yir-no-scroll');

    const closeBtn = overlay.querySelector('#yirCloseBtn');
    if (closeBtn) closeBtn.focus();
  }

  // Expose globally for app scripts
  global.isYearInReviewAvailable = isYearInReviewAvailable;
  global.getYearInReviewTargetYear = getYearInReviewTargetYear;
  global.calculateYearInReviewStats = calculateYearInReviewStats;
  global.determineCinephileArchetype = determineCinephileArchetype;
  global.buildYearInReviewSlides = buildYearInReviewSlides;
  global.generateYearInReviewShareText = generateYearInReviewShareText;
  global.renderYearInReviewShareCard = renderYearInReviewShareCard;
  global.updateYearInReviewMenuVisibility = updateYearInReviewMenuVisibility;
  global.openYearInReview = openYearInReview;
  global.closeYearInReview = closeYearInReview;

  // CommonJS export for Node unit testing
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      isYearInReviewAvailable,
      getYearInReviewTargetYear,
      calculateYearInReviewStats,
      determineCinephileArchetype,
      buildYearInReviewSlides,
      generateYearInReviewShareText,
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
