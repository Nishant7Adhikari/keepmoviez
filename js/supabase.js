// supabase.js
// START CHUNK: 1: Supabase Data Transformation Helpers
function localEntryToSupabaseFormat(localEntry, userId) {
  if (!localEntry || !localEntry.id || !userId) {
    console.error("Invalid input to localEntryToSupabaseFormat", {
      localEntry,
      userId,
    });
    return null;
  }

  const entryToFormat = { ...localEntry };
  delete entryToFormat._sync_state;

  let lastModified = entryToFormat.lastModifiedDate || new Date().toISOString();
  try {
    const dateObj = new Date(lastModified);
    if (isNaN(dateObj.getTime()))
      throw new Error(`Invalid date: ${lastModified}`);
    lastModified = dateObj.toISOString();
  } catch (e) {
    console.warn(
      `Invalid lastModifiedDate for ${entryToFormat.id}, using current. Original: ${entryToFormat.lastModifiedDate}. Error: ${e.message}`,
    );
    lastModified = new Date().toISOString();
  }

  const uuidRegex =
    /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$/;
  const watchHistoryWithUUIDs = (entryToFormat.watchHistory || [])
    .map((wh) => {
      if (!wh || typeof wh !== "object") return null;
      const ratingValue =
        wh.rating !== null &&
        wh.rating !== undefined &&
        String(wh.rating).trim() !== ""
          ? parseFloat(wh.rating)
          : null;
      return {
        ...wh,
        watchId:
          wh.watchId && uuidRegex.test(wh.watchId)
            ? wh.watchId
            : generateUUID(),
        rating: isNaN(ratingValue) ? null : ratingValue,
      };
    })
    .filter(Boolean);

  const parseNumeric = (value, isFloat = false) => {
    if (value === null || value === undefined || String(value).trim() === "")
      return null;
    const num = isFloat ? parseFloat(value) : parseInt(value, 10);
    return isNaN(num) ? null : num;
  };

  let runtimeValue =
    typeof entryToFormat.runtime === "object" && entryToFormat.runtime !== null
      ? { ...entryToFormat.runtime }
      : typeof entryToFormat.runtime === "number"
        ? entryToFormat.runtime
        : parseNumeric(entryToFormat.runtime);

  const epCounts = Array.isArray(entryToFormat.episodesPerSeason)
    ? entryToFormat.episodesPerSeason
    : Array.isArray(entryToFormat.episodes_per_season)
      ? entryToFormat.episodes_per_season
      : null;

  const seriesStatusVal = entryToFormat.seriesStatus || entryToFormat.series_status || null;

  if (epCounts || seriesStatusVal) {
    if (typeof runtimeValue !== "object" || runtimeValue === null) {
      runtimeValue = typeof runtimeValue === "number" ? { episode_run_time: runtimeValue } : {};
    }
    if (epCounts) {
      runtimeValue.episodes_per_season = epCounts;
    }
    if (seriesStatusVal) {
      runtimeValue.series_status = seriesStatusVal;
    }
  }

  const supabaseRow = {
    id: entryToFormat.id,
    user_id: userId,
    name: entryToFormat.Name || "Untitled Entry",
    category: entryToFormat.Category || "Movie",
    genre: entryToFormat.Genre || "",
    status: entryToFormat.Status || "To Watch",
    current_season: parseNumeric(
      entryToFormat.currentSeason != null
        ? entryToFormat.currentSeason
        : entryToFormat.seasonsCompleted != null
          ? entryToFormat.seasonsCompleted + 1
          : null,
    ),
    current_episode: parseNumeric(
      entryToFormat.currentEpisode != null
        ? entryToFormat.currentEpisode
        : entryToFormat.currentSeasonEpisodesWatched,
    ),
    recommendation: entryToFormat.Recommendation || null,
    overall_rating: parseNumeric(entryToFormat.overallRating, true),
    personal_recommendation: entryToFormat.personalRecommendation || null,
    language: entryToFormat.Language || null,
    year: parseNumeric(entryToFormat.Year),
    country: entryToFormat.Country || null,
    description: entryToFormat.Description || null,
    poster_url: entryToFormat["Poster URL"] || entryToFormat.poster_url || null,
    watch_history: watchHistoryWithUUIDs,
    related_entries: Array.isArray(entryToFormat.relatedEntries)
      ? entryToFormat.relatedEntries
      : [],
    do_not_recommend_daily: entryToFormat.doNotRecommendDaily || false,
    last_modified_date: lastModified,
    tmdb_id: parseNumeric(entryToFormat.tmdbId),
    tmdb_release_date: entryToFormat.tmdb_release_date || null,
    tmdb_media_type: entryToFormat.tmdbMediaType || null,
    keywords: Array.isArray(entryToFormat.keywords)
      ? entryToFormat.keywords
      : [],
    tmdb_collection_id: parseNumeric(entryToFormat.tmdb_collection_id),
    tmdb_collection_name: entryToFormat.tmdb_collection_name || null,
    tmdb_collection_total_parts: parseNumeric(
      entryToFormat.tmdb_collection_total_parts,
    ),
    director_info: entryToFormat.director_info || null,
    full_cast: Array.isArray(entryToFormat.full_cast)
      ? entryToFormat.full_cast
      : [],
    production_companies: Array.isArray(entryToFormat.production_companies)
      ? entryToFormat.production_companies
      : [],
    tmdb_vote_average: parseNumeric(entryToFormat.tmdb_vote_average, true),
    tmdb_vote_count: parseNumeric(entryToFormat.tmdb_vote_count),
    runtime: runtimeValue,
    is_deleted: entryToFormat.is_deleted || false,
    is_hidden: Boolean(entryToFormat.is_hidden),
    imdb_id: entryToFormat.imdb_id || null,
  };
  return supabaseRow;
}

function supabaseEntryToLocalFormat(supabaseEntry) {
  if (!supabaseEntry || !supabaseEntry.id) {
    console.error(
      "Invalid Supabase entry to supabaseEntryToLocalFormat.",
      supabaseEntry,
    );
    return null;
  }
  const uuidRegex =
    /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$/;
  const watchHistoryWithUUIDs = (supabaseEntry.watch_history || [])
    .map((wh) => {
      if (!wh || typeof wh !== "object") return null;
      return {
        ...wh,
        watchId:
          wh.watchId && uuidRegex.test(wh.watchId)
            ? wh.watchId
            : generateUUID(),
        rating:
          wh.rating !== null && wh.rating !== undefined
            ? String(wh.rating)
            : "",
      };
    })
    .filter(Boolean);
  const formatNumericToString = (value) =>
    value !== null && value !== undefined && typeof value !== "object"
      ? String(value)
      : "";
  let localRuntime = null;
  if (typeof supabaseEntry.runtime === "number") {
    localRuntime = supabaseEntry.runtime;
  } else if (
    typeof supabaseEntry.runtime === "object" &&
    supabaseEntry.runtime !== null
  ) {
    localRuntime = supabaseEntry.runtime;
  }

  let extractedEpisodes = [];
  if (typeof localRuntime === "object" && localRuntime !== null) {
    if (Array.isArray(localRuntime.episodes_per_season)) {
      extractedEpisodes = localRuntime.episodes_per_season;
    } else if (typeof localRuntime.episodes_per_season === "string" && localRuntime.episodes_per_season.startsWith("[")) {
      try { extractedEpisodes = JSON.parse(localRuntime.episodes_per_season); } catch (e) { extractedEpisodes = []; }
    }
  }
  if (extractedEpisodes.length === 0) {
    if (Array.isArray(supabaseEntry.episodes_per_season)) {
      extractedEpisodes = supabaseEntry.episodes_per_season;
    } else if (typeof supabaseEntry.episodes_per_season === "string" && supabaseEntry.episodes_per_season.startsWith("[")) {
      try { extractedEpisodes = JSON.parse(supabaseEntry.episodes_per_season); } catch (e) { extractedEpisodes = []; }
    }
  }

  let extractedSeriesStatus = null;
  if (typeof localRuntime === "object" && localRuntime !== null && localRuntime.series_status) {
    extractedSeriesStatus = localRuntime.series_status;
  } else if (supabaseEntry.series_status) {
    extractedSeriesStatus = supabaseEntry.series_status;
  }

  return {
    id: supabaseEntry.id,
    Name: supabaseEntry.name || "Untitled (from Cloud)",
    Category: supabaseEntry.category || "Movie",
    Genre: supabaseEntry.genre || "",
    Status: supabaseEntry.status || "To Watch",
    currentSeason:
      supabaseEntry.current_season ??
      (supabaseEntry.seasons_completed != null
        ? supabaseEntry.seasons_completed + 1
        : null),
    currentEpisode:
      supabaseEntry.current_episode ??
      supabaseEntry.current_season_episodes_watched ??
      null,
    // Backward compatibility aliases
    seasonsCompleted:
      supabaseEntry.current_season != null
        ? Math.max(0, supabaseEntry.current_season - 1)
        : supabaseEntry.seasons_completed,
    currentSeasonEpisodesWatched:
      supabaseEntry.current_episode ??
      supabaseEntry.current_season_episodes_watched ??
      null,
    Recommendation: supabaseEntry.recommendation || "",
    overallRating: formatNumericToString(supabaseEntry.overall_rating),
    personalRecommendation: supabaseEntry.personal_recommendation || "",
    Language: supabaseEntry.language || "",
    Year: formatNumericToString(supabaseEntry.year),
    Country: supabaseEntry.country || "",
    Description: supabaseEntry.description || "",
    "Poster URL": supabaseEntry.poster_url || "",
    poster_url: supabaseEntry.poster_url || "",
    watchHistory: watchHistoryWithUUIDs,
    relatedEntries: Array.isArray(supabaseEntry.related_entries)
      ? supabaseEntry.related_entries
      : [],
    doNotRecommendDaily: supabaseEntry.do_not_recommend_daily || false,
    lastModifiedDate: (() => {
      if (!supabaseEntry.last_modified_date) return new Date(0).toISOString();
      let dStr = String(supabaseEntry.last_modified_date);
      if (!dStr.endsWith('Z') && !dStr.includes('+') && (!dStr.includes('-') || dStr.lastIndexOf('-') < 10)) {
         dStr += 'Z';
      }
      return new Date(dStr).toISOString();
    })(),
    tmdbId: formatNumericToString(supabaseEntry.tmdb_id),
    tmdb_release_date: supabaseEntry.tmdb_release_date || null,
    tmdbMediaType: supabaseEntry.tmdb_media_type || null,
    keywords: Array.isArray(supabaseEntry.keywords)
      ? supabaseEntry.keywords
      : [],
    tmdb_collection_id:
      supabaseEntry.tmdb_collection_id !== null
        ? supabaseEntry.tmdb_collection_id
        : null,
    tmdb_collection_name: supabaseEntry.tmdb_collection_name || null,
    tmdb_collection_total_parts: supabaseEntry.tmdb_collection_total_parts,
    director_info: supabaseEntry.director_info || null,
    full_cast: Array.isArray(supabaseEntry.full_cast)
      ? supabaseEntry.full_cast
      : [],
    production_companies: Array.isArray(supabaseEntry.production_companies)
      ? supabaseEntry.production_companies
      : [],
    tmdb_vote_average:
      supabaseEntry.tmdb_vote_average !== null
        ? parseFloat(supabaseEntry.tmdb_vote_average)
        : null,
    tmdb_vote_count:
      supabaseEntry.tmdb_vote_count !== null
        ? parseInt(supabaseEntry.tmdb_vote_count, 10)
        : null,
    runtime: localRuntime,
    is_deleted: supabaseEntry.is_deleted || false,
    is_hidden: Boolean(supabaseEntry.is_hidden),
    imdb_id: supabaseEntry.imdb_id || null,
    episodesPerSeason: extractedEpisodes,
    episodes_per_season: extractedEpisodes,
    seriesStatus: extractedSeriesStatus,
    series_status: extractedSeriesStatus,
    _sync_state: "synced",
  };
}
// END CHUNK: 1: Supabase Data Transformation Helpers

// =============================================================================
// Phase 3: Normalized Database Adapters & Compatibility Helpers
// =============================================================================
const SUPABASE_ENTRIES_VIEW = "view_movie_entries_complete";
const SUPABASE_LEGACY_TABLE = "movie_entries";

async function selectRemoteEntries(queryBuilderFn) {
  let res = await queryBuilderFn(window.supabaseClient.from(SUPABASE_ENTRIES_VIEW));
  if (res && res.error) {
    res = await queryBuilderFn(window.supabaseClient.from(SUPABASE_LEGACY_TABLE));
  }
  return res;
}

function isValidEntryForSync(item) {
  if (!item || typeof item !== 'object') return false;
  if (!item.id || typeof item.id !== 'string') return false;
  if (!item.user_id) return false;
  const name = item.name || item.Name || '';
  if (!String(name).trim()) return false;
  return true;
}

async function uploadSupabaseBatch(formattedEntries) {
  if (!formattedEntries || formattedEntries.length === 0) return;

  // 1. Robust pre-sync check: Prevent malformed entries from even being sent
  const validEntries = [];
  for (const entry of formattedEntries) {
    if (isValidEntryForSync(entry)) {
      validEntries.push(entry);
    } else {
      console.warn("[Cloud Sync Validation] Skipped malformed entry before sync:", entry && (entry.id || entry.name));
    }
  }
  if (validEntries.length === 0) return;

  const safeChunk = typeof chunkArray === "function" ? chunkArray : (arr, size) => {
    const res = [];
    for (let i = 0; i < arr.length; i += size) res.push(arr.slice(i, i + size));
    return res;
  };
  const chunks = safeChunk(validEntries, 50);

  // 2. Upload batches in single requests to avoid rate-limiting
  for (const chunk of chunks) {
    let saved = false;
    if (typeof window.supabaseClient.rpc === "function") {
      try {
        const { data, error } = await window.supabaseClient.rpc("save_movie_entries_batch", {
          payloads: chunk
        });
        if (!error && data && data.success === true) {
          saved = true;
          if (Array.isArray(data.failed) && data.failed.length > 0) {
            console.warn(`[Batch Sync Notice] ${data.failed.length} items had server warnings:`, data.failed);
          }
        }
      } catch (rpcErr) {
        console.warn("[Batch Sync RPC Warning] Batch call failed, falling back:", rpcErr);
      }
    }
    // Fallback: If normalized batch RPC is unavailable on database, upsert to legacy table
    if (!saved) {
      const { error } = await window.supabaseClient
        .from(SUPABASE_LEGACY_TABLE)
        .upsert(chunk);
      if (error) throw new Error(error.message);
    }
  }
}

async function softDeleteSupabaseIds(ids, userId) {
  if (!ids || ids.length === 0) return;
  const safeChunk = typeof chunkArray === "function" ? chunkArray : (arr, size) => {
    const res = [];
    for (let i = 0; i < arr.length; i += size) res.push(arr.slice(i, i + size));
    return res;
  };
  const deleteChunks = safeChunk(ids, 30);
  const nowIso = new Date().toISOString();
  for (const chunk of deleteChunks) {
    let deleted = false;
    try {
      const { error } = await window.supabaseClient
        .from("user_library")
        .update({ is_deleted: true, last_modified_date: nowIso })
        .in("id", chunk)
        .eq("user_id", userId);
      if (!error) deleted = true;
    } catch (_) {}

    const { error: legacyErr } = await window.supabaseClient
      .from(SUPABASE_LEGACY_TABLE)
      .update({ is_deleted: true, last_modified_date: nowIso })
      .in("id", chunk)
      .eq("user_id", userId);
    if (!deleted && legacyErr) {
      throw new Error(`Syncing deletions failed: ${legacyErr.message}`);
    }
  }
}

// Helper to download remote entries in safe URL batches to prevent HTTP 400 (Bad Request / URI Too Long)
async function downloadRemoteEntriesByIds(ids, userId, onProgress) {
  if (!ids || ids.length === 0) return [];
  const safeChunk = typeof chunkArray === "function" 
    ? chunkArray 
    : (arr, size) => {
        const res = [];
        for (let i = 0; i < arr.length; i += size) res.push(arr.slice(i, i + size));
        return res;
      };

  // Safe chunk size for URL filter ?id=in.(...); 30 UUIDs keeps the URL comfortably under 1.5KB
  const CHUNK_SIZE = 30;
  const CONCURRENCY = 6;
  const chunks = safeChunk(ids, CHUNK_SIZE);
  const results = [];

  for (let i = 0; i < chunks.length; i += CONCURRENCY) {
    const currentBatch = chunks.slice(i, i + CONCURRENCY);
    const batchResults = await Promise.all(
      currentBatch.map(async (chunk) => {
        let res = await window.supabaseClient
          .from(SUPABASE_ENTRIES_VIEW)
          .select("*")
          .in("id", chunk)
          .eq("user_id", userId)
          .eq("is_deleted", false);
        if (res && res.error) {
          res = await window.supabaseClient
            .from(SUPABASE_LEGACY_TABLE)
            .select("*")
            .in("id", chunk)
            .eq("user_id", userId)
            .eq("is_deleted", false);
        }
        if (res && res.error) {
          throw new Error(`Downloading remote entries failed: ${res.error.message}`);
        }
        return (res && res.data) || [];
      })
    );
    for (const chunkData of batchResults) {
      results.push(...chunkData);
    }
    if (typeof onProgress === "function") {
      onProgress(results.length, ids.length);
    }
  }

  return results;
}

//START CHUNK: 2: Comprehensive Two-Way Sync (REWRITTEN)
async function comprehensiveSync(silent = false) {
  if (!window.supabaseClient || !currentSupabaseUser) {
    if (!silent)
      showToast("Not Logged In", "Please log in to sync data.", "error");
    return { success: false, error: "Not logged in" };
  }
  if (!navigator.onLine) {
    if (!silent)
      showToast(
        "Offline",
        "You are offline. Sync will resume when you reconnect.",
        "warning",
      );
    return { success: false, error: "Offline" };
  }
  // --- NEW: Strict Privacy Mode Guard ---
  const currentSyncModeKey = window.currentSupabaseUser ? window.currentSupabaseUser.id + '_sync_mode' : 'keepmoviez_sync_mode';
  const currentSyncMode = localStorage.getItem(currentSyncModeKey);
  if (currentSyncMode === "strict_privacy") {
    if (!silent)
      showToast(
        "Privacy Mode Enabled",
        "Sync is disabled in Strict Privacy Mode.",
        "info",
      );
    return { success: false, error: "Privacy Locked" };
  }

  // --- NEW: Sync Lock to prevent loops & queue subsequent requests ---
  if (window.isSyncingInProgress) {
    console.warn("Sync already in progress. Queuing next sync.");
    window.hasPendingSync = true;
    return { success: false, error: "Queued" };
  }
  window.isSyncingInProgress = true;

  if (!silent) showLoading("Syncing with cloud...");

  try {
    if (typeof window.syncGenresFromSupabase === "function") {
      window.syncGenresFromSupabase().catch(() => {});
    }
    let changesMade = false;
    let pushedCount = 0,
      pulledCount = 0,
      deletedCount = 0;

    if (!silent) showLoading("Analyzing local changes...");
    const entriesToCreate = movieData.filter((e) => e._sync_state === "new");
    const entriesToUpdate = movieData.filter((e) => e._sync_state === "edited");
    const entriesToDelete = movieData.filter(
      (e) => e._sync_state === "deleted",
    );

    const safeChunk = typeof chunkArray === "function" ? chunkArray : (arr, size) => {
      const res = [];
      for (let i = 0; i < arr.length; i += size) res.push(arr.slice(i, i + size));
      return res;
    };

    if (entriesToDelete.length > 0) {
      if (!silent)
        showLoading(`Syncing ${entriesToDelete.length} deletions...`);
      const deleteIds = entriesToDelete.map((e) => e.id);
      await softDeleteSupabaseIds(deleteIds, currentSupabaseUser.id);
      deletedCount = entriesToDelete.length;
      changesMade = true;
    }

    const entriesToUpsert = [...entriesToCreate, ...entriesToUpdate];
    if (entriesToUpsert.length > 0) {
      if (!silent)
        showLoading(`Uploading ${entriesToUpsert.length} changes...`);
      const supabaseFormatted = entriesToUpsert
        .map((e) => localEntryToSupabaseFormat(e, currentSupabaseUser.id))
        .filter(Boolean);
      if (supabaseFormatted.length > 0) {
        await uploadSupabaseBatch(supabaseFormatted);
        pushedCount = supabaseFormatted.length;
        changesMade = true;
      } else {
        console.warn(
          "comprehensiveSync: No valid entries found to push after formatting.",
        );
      }
    }

    if (!silent) showLoading("Checking for remote updates...");
    const remoteState = [];
    let remotePage = 0;
    const pageSize = 1000;
    while (true) {
      const { data, error: fetchError } = await selectRemoteEntries(client =>
        client
          .select("id, last_modified_date")
          .eq("user_id", currentSupabaseUser.id)
          .eq("is_deleted", false)
          .range(remotePage * pageSize, (remotePage + 1) * pageSize - 1)
      );
      if (fetchError)
        throw new Error(`Fetching remote state failed: ${fetchError.message}`);
      if (!data || data.length === 0) break;
      remoteState.push(...data);
      if (data.length < pageSize) break;
      remotePage++;
    }

    const remoteStateMap = new Map(
      remoteState.map((e) => [e.id, e.last_modified_date]),
    );

    const localStateMap = new Map(
      movieData.map((e) => [e.id, e.lastModifiedDate]),
    );
    const idsToPull = [];

    const parseDateSafe = (dStr) => {
      if (!dStr) return 0;
      let s = String(dStr);
      // Ensure trailing Z for ISO parsing if no other timezone indicator exists
      if (!s.endsWith('Z') && !s.includes('+') && (!s.includes('-') || s.lastIndexOf('-') < 10)) {
         s += 'Z';
      }
      return new Date(s).getTime() || 0;
    };

    for (const [id, remoteLMD] of remoteStateMap.entries()) {
      const localLMD = localStateMap.get(id);
      if (!localLMD || parseDateSafe(remoteLMD) > parseDateSafe(localLMD)) {
        idsToPull.push(id);
      }
    }

    if (idsToPull.length > 0) {
      if (!silent)
        showLoading(`Downloading ${idsToPull.length} remote updates...`);
      const entriesToPullData = await downloadRemoteEntriesByIds(
        idsToPull,
        currentSupabaseUser.id,
        (downloaded, total) => {
          if (!silent)
            showLoading(`Downloading remote updates (${downloaded}/${total})...`);
        },
      );

      pulledCount = entriesToPullData.length;
      changesMade = true;

      const localDataMap = new Map(movieData.map((e) => [e.id, e]));
      entriesToPullData.forEach((remoteEntry) => {
        localDataMap.set(
          remoteEntry.id,
          supabaseEntryToLocalFormat(remoteEntry),
        );
      });
      movieData = Array.from(localDataMap.values());
    }

    if (changesMade) {
      movieData = movieData.filter((e) => !e.is_deleted);
      window.movieData = movieData;
      movieData.forEach((e) => (e._sync_state = "synced"));

      recalculateAndApplyAllRelationships();
      sortMovies(currentSortColumn, currentSortDirection);
      await saveToIndexedDB();

      // FIX: Clear stats cache and update achievements so UI reflects new data
      if (window.globalStatsData) window.globalStatsData = {};

      // Always render if data actually changed, even if sync was 'silent'
      renderMovieCards();
    }

    const summary = `Pulled: ${pulledCount}, Pushed: ${pushedCount}, Deleted: ${deletedCount}`;

    // --- NEW: Update Last Synced Time on Success ---
    const now = new Date().toISOString();
    localStorage.setItem("last_synced_time", now);

    // Update UI Text if function exists (reusing logic from main.js implicitly via event or direct DOM manip if needed,
    // but main.js handles onload. We should try to update it live.)
    const lastSyncedText = document.getElementById("lastSyncedText");
    if (lastSyncedText) {
      const dateObj = new Date(now);
      const dateStr = dateObj.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      });
      const timeStr = dateObj.toLocaleTimeString(undefined, {
        hour: "2-digit",
        minute: "2-digit",
      });
      lastSyncedText.textContent = `Last Synced: ${dateStr}, ${timeStr}`;
    }

    if (changesMade) {
      showToast("Sync Complete", summary, "success");
    } else if (!silent) {
      showToast("All Synced", "Your data is up-to-date.", "info");
    }

    incrementLocalStorageCounter("sync_count_achievement");
    
    // --- ACHIVEMENT SYNC HOOK ---
    if (typeof window.syncAchievementStatsCloud === "function") {
      await window.syncAchievementStatsCloud();
    }

    // Clear Pending Changes List
    if (typeof clearModifiedEntriesList === "function")
      clearModifiedEntriesList();

    return { success: true, summary };
  } catch (error) {
    console.error("Error during comprehensiveSync:", error);
    if (!silent) showToast("Sync Failed", `${error.message}`, "error", 10000);
    return { success: false, error: error.message };
  } finally {
    window.isSyncingInProgress = false; // Release Lock
    if (!silent) hideLoading();
    if (window.hasPendingSync) {
      window.hasPendingSync = false;
      console.log("Flushing queued pending sync...");
      setTimeout(() => {
        if (typeof comprehensiveSync === "function") {
          comprehensiveSync(true);
        }
      }, 200);
    }
  }
}
// END CHUNK: 2

// START CHUNK: Force Pull
async function forcePullFromSupabase() {
  if (!window.supabaseClient || !currentSupabaseUser) {
    showToast(
      "Not Logged In",
      "Please log in to perform this action.",
      "error",
    );
    return;
  }

  // Guard: Strict Privacy
  const syncModeKey = window.currentSupabaseUser ? window.currentSupabaseUser.id + '_sync_mode' : 'keepmoviez_sync_mode';
  if (localStorage.getItem(syncModeKey) === "strict_privacy") {
    showToast(
      "Privacy Mode Enabled",
      "Disable Strict Privacy Mode to use this feature.",
      "error",
    );
    return;
  }

  showLoading("Force Pulling... Erasing local data...");

  try {
    // Step 1: Fetch ALL data from the cloud for the current user (paginated to handle > 1000 items)
    const cloudData = [];
    let forcePullPage = 0;
    const forcePullPageSize = 1000;
    while (true) {
      const { data, error: fetchError } = await selectRemoteEntries(client =>
        client
          .select("*")
          .eq("user_id", currentSupabaseUser.id)
          .eq("is_deleted", false)
          .range(forcePullPage * forcePullPageSize, (forcePullPage + 1) * forcePullPageSize - 1)
      );

      if (fetchError)
        throw new Error(`Could not fetch cloud data: ${fetchError.message}`);
      if (!data || data.length === 0) break;
      cloudData.push(...data);
      if (data.length < forcePullPageSize) break;
      forcePullPage++;
    }

    showLoading(
      `Found ${cloudData.length} entries in cloud. Replacing local data...`,
    );

    const newLocalData = cloudData.map((entry) =>
      supabaseEntryToLocalFormat(entry),
    );

    movieData = newLocalData;
    window.movieData = movieData;
    recalculateAndApplyAllRelationships();
    sortMovies(currentSortColumn, currentSortDirection);
    movieData.forEach((e) => (e._sync_state = "synced"));
    await saveToIndexedDB();

    // FIX: Clear stats cache and update achievements
    if (window.globalStatsData) window.globalStatsData = {};
    if (typeof checkAndNotifyNewAchievements === "function")
      await checkAndNotifyNewAchievements();

    // Step 5: Re-render the UI and provide feedback
    renderMovieCards();
    showToast(
      "Force Pull Complete",
      "Your local data now matches the cloud.",
      "success",
    );
  } catch (error) {
    console.error("Error during Force Pull:", error);
    showToast("Force Pull Failed", `Error: ${error.message}`, "error");
  } finally {
    hideLoading();
  }
}
// END CHUNK: Force Pull

// START CHUNK: Force Push
async function forcePushToSupabase() {
  if (!window.supabaseClient || !currentSupabaseUser) {
    showToast(
      "Not Logged In",
      "Please log in to perform this action.",
      "error",
    );
    return;
  }

  // Guard: Strict Privacy
  const syncModeKey = window.currentSupabaseUser ? window.currentSupabaseUser.id + '_sync_mode' : 'keepmoviez_sync_mode';
  if (localStorage.getItem(syncModeKey) === "strict_privacy") {
    showToast(
      "Privacy Mode Enabled",
      "Disable Strict Privacy Mode to use this feature.",
      "error",
    );
    return;
  }

  showLoading("Force Pushing... Deleting cloud data...");

  try {
    const userId = currentSupabaseUser.id;

    // Step 1: Delete all existing records for this user in Supabase (primary: user_library)
    const { error: ulDeleteError } = await window.supabaseClient
      .from("user_library")
      .delete()
      .eq("user_id", userId);

    if (ulDeleteError) {
      throw new Error(`Could not clear cloud user_library: ${ulDeleteError.message}`);
    }

    try {
      await window.supabaseClient
        .from("movie_entries")
        .delete()
        .eq("user_id", userId);
    } catch (_) {}

    showLoading("Cloud data cleared. Uploading local collection...");

    // Step 2: Prepare the entire local database for upload (excluding soft-deleted items)
    const localDataToPush = movieData
      .filter((entry) => !entry.is_deleted)
      .map((entry) => localEntryToSupabaseFormat(entry, userId))
      .filter(Boolean);

    if (localDataToPush.length > 0) {
      await uploadSupabaseBatch(localDataToPush);
    }

    // Step 4: Mark all local data as 'synced'
    movieData.forEach((entry) => {
      if (!entry.is_deleted) {
        entry._sync_state = "synced";
      }
    });
    await saveToIndexedDB(); // Save the new sync states locally

    showToast(
      "Force Push Complete",
      `Successfully uploaded ${localDataToPush.length} entries. Your cloud data now matches this device.`,
      "success",
    );
  } catch (error) {
    console.error("Error during Force Push:", error);
    showToast("Force Push Failed", `Error: ${error.message}`, "error");
  } finally {
    hideLoading();
  }
}
// END CHUNK: Force Push

// START CHUNK: Sync Selected Entries
/**
 * Selective sync: push or pull data only for the currently selected entries.
 * direction: "push" | "pull" | "both"
 */
async function syncSelectedEntries(selectedIds, direction = "push") {
  if (!window.supabaseClient || !currentSupabaseUser) {
    showToast("Not Logged In", "Please log in to use Sync Selected.", "error");
    return;
  }
  if (!navigator.onLine) {
    showToast("Offline", "You are offline. Connect to sync.", "warning");
    return;
  }
  if (!selectedIds || selectedIds.length === 0) {
    showToast("No Selection", "Select entries first.", "warning");
    return;
  }

  const syncModeKey = currentSupabaseUser.id + "_sync_mode";
  if (localStorage.getItem(syncModeKey) === "strict_privacy") {
    showToast("Privacy Mode", "Disable Strict Privacy Mode to sync.", "error");
    return;
  }

  const userId = currentSupabaseUser.id;
  showLoading(`Syncing ${selectedIds.length} selected entries...`);

  try {
    let pushedCount = 0, pulledCount = 0;
    const safeChunk = typeof chunkArray === "function" ? chunkArray : (arr, size) => {
      const res = [];
      for (let i = 0; i < arr.length; i += size) res.push(arr.slice(i, i + size));
      return res;
    };

    // ─── PUSH ──────────────────────────────────────────────
    if (direction === "push" || direction === "both") {
      const entriesToPush = movieData
        .filter((e) => e && selectedIds.includes(e.id))
        .map((e) => localEntryToSupabaseFormat(e, userId))
        .filter(Boolean);

      if (entriesToPush.length > 0) {
        await uploadSupabaseBatch(entriesToPush);

        // Mark pushed entries as synced
        entriesToPush.forEach(({ id }) => {
          const idx = movieData.findIndex((m) => m.id === id);
          if (idx !== -1) movieData[idx]._sync_state = "synced";
        });

        // Remove pushed IDs from modifiedEntriesList (custom sync mode)
        if (typeof window.clearModifiedEntriesForIds === "function") {
          window.clearModifiedEntriesForIds(selectedIds);
        }

        pushedCount = entriesToPush.length;
      }
    }

    // ─── PULL ──────────────────────────────────────────────
    if (direction === "pull" || direction === "both") {
      const pullChunks = safeChunk(selectedIds, 30);
      const remoteEntries = [];
      for (const chunk of pullChunks) {
        const { data, error: pullError } = await selectRemoteEntries(client =>
          client
            .select("*")
            .in("id", chunk)
            .eq("user_id", userId)
        );

        if (pullError) throw new Error(`Pull failed: ${pullError.message}`);
        if (data) remoteEntries.push(...data);
      }

      remoteEntries.forEach((remoteEntry) => {
        const localEntry = supabaseEntryToLocalFormat(remoteEntry);
        if (!localEntry) return;
        const idx = movieData.findIndex((m) => m.id === localEntry.id);
        if (idx !== -1) {
          // Only overwrite if remote is newer
          const localLMD = new Date(movieData[idx].lastModifiedDate || 0).getTime();
          const remoteLMD = new Date(localEntry.lastModifiedDate || 0).getTime();
          if (remoteLMD > localLMD) {
            movieData[idx] = { ...localEntry, _sync_state: "synced" };
            pulledCount++;
          }
        } else if (!remoteEntry.is_deleted) {
          // New entry from cloud
          movieData.push({ ...localEntry, _sync_state: "synced" });
          pulledCount++;
        }
      });
    }

    if (pushedCount > 0 || pulledCount > 0) {
      recalculateAndApplyAllRelationships?.();
      await saveToIndexedDB();
      renderMovieCards?.();
    }

    let msg = [];
    if (pushedCount > 0) msg.push(`${pushedCount} pushed`);
    if (pulledCount > 0) msg.push(`${pulledCount} pulled`);
    const summary = msg.length ? msg.join(", ") : "Nothing to sync";
    showToast("Sync Selected Done", summary, "success");
  } catch (error) {
    console.error("Sync Selected error:", error);
    showToast("Sync Failed", error.message, "error");
  } finally {
    hideLoading();
  }
}
window.syncSelectedEntries = syncSelectedEntries;
// END CHUNK: Sync Selected Entries


// START CHUNK: 3: Authentication and Application State
let currentSupabaseUser = null;
let isAppInitializing = false;

/**
 * Synchronizes sidebar menu auth elements (email, Login button, Logout button).
 */
function updateMenuAuthDisplay() {
  const emailEl = document.getElementById("menuLoggedInUserEmail");
  const loginBtn = document.getElementById("menuSupabaseLoginBtn");
  const logoutBtn = document.getElementById("menuSupabaseLogoutBtn");

  if (window.currentSupabaseUser) {
    if (emailEl) emailEl.textContent = window.currentSupabaseUser.email || "Logged In";
    if (loginBtn) loginBtn.style.display = "none";
    if (logoutBtn) logoutBtn.style.display = "block";
  } else {
    if (emailEl) emailEl.textContent = "Guest (Local Mode)";
    if (loginBtn) loginBtn.style.display = "block";
    if (logoutBtn) logoutBtn.style.display = "none";
  }
  if (typeof updateSyncButtonState === "function") updateSyncButtonState();
}
window.updateMenuAuthDisplay = updateMenuAuthDisplay;

async function initAuth() {
  showLoading("Initializing...");
  try {
    if (!window.supabaseClient) {
      // No Supabase configured = Offline Mode (No wipe)
      await resetAppForLogout(
        "Cloud service is not available. Running in offline mode.",
        false,
      );
      return;
    }

    const syncUserProfileMode = async (user) => {
      if (!user || !window.supabaseClient) return;
      const userSyncKey = user.id + "_sync_mode";
      // Respect explicit Strict Privacy Mode: never query or write Supabase profiles.
      if (typeof localStorage !== "undefined" && localStorage.getItem(userSyncKey) === "strict_privacy") {
        if (typeof window.refreshSyncModeGlobal === "function") {
          window.refreshSyncModeGlobal();
        }
        return;
      }
      try {
        const { data: profile, error } = await window.supabaseClient
          .from("profiles")
          .select("sync_mode")
          .eq("id", user.id)
          .maybeSingle();

        if (!error && profile && profile.sync_mode) {
          localStorage.setItem(userSyncKey, profile.sync_mode);
          console.log(`[Profile] Restored sync_mode from Supabase profile: "${profile.sync_mode}"`);
        } else {
          const currentLocal =
            localStorage.getItem(userSyncKey) ||
            localStorage.getItem("keepmoviez_sync_mode") ||
            "strict_privacy";
          localStorage.setItem(userSyncKey, currentLocal);
          if (currentLocal !== "strict_privacy") {
            await window.supabaseClient.from("profiles").upsert({
              id: user.id,
              email: user.email,
              sync_mode: currentLocal,
              updated_at: new Date().toISOString(),
            });
            console.log(`[Profile] Initialized profile sync_mode to "${currentLocal}"`);
          }
        }
        if (typeof window.refreshSyncModeGlobal === "function") {
          window.refreshSyncModeGlobal();
        }
      } catch (err) {
        console.warn("[Profile] Failed to load/sync user profile mode:", err);
      }
    };

    const handleUserSession = async (user) => {
      if (isAppInitializing) return;
      // If user is already loaded and UI visible, do nothing to prevent loops
      if (
        user?.id === currentSupabaseUser?.id &&
        appContent.style.display === "block"
      )
        return;

      if (user) {
        try {
          isAppInitializing = true; // Lock
          await openDatabase();
          await syncUserProfileMode(user);
          const userSyncMode = typeof localStorage !== "undefined" ? localStorage.getItem(user.id + "_sync_mode") : null;
          if (userSyncMode !== "strict_privacy" && typeof window.syncGenresFromSupabase === "function") {
            await window.syncGenresFromSupabase();
          }
          await initializeApp();
        } catch (dbError) {
          console.error("CRITICAL: Could not open IndexedDB.", dbError);
          // DB Error = Fallback to empty state, no wipe needed really, but safe to fail gracefully
          await resetAppForLogout(
            `Failed to connect to local database: ${dbError.message}`,
            false,
          );
        } finally {
          isAppInitializing = false; // Unlock
        }
      } else {
        // No user object = Logged out state logic handled below in the else block of session check
      }
    };

    // Check for Password Recovery Token in URL
    let recoveryToken = null;
    if (window.location.hash.includes("type=recovery")) {
      const params = new URLSearchParams(window.location.hash.substring(1));
      recoveryToken = params.get("access_token");
    }

    if (recoveryToken) {
      console.log("Password recovery token found.");
      document.getElementById("supabaseAuthForm").style.display = "none";
      document.getElementById("passwordSetupSection").style.display = "block";
      document.getElementById("authContainer").style.display = "flex";
      document.getElementById("appContent").style.display = "none";
      hideLoading();
      return;
    }

    // Listener for future state changes (Logout, Login, Token Refresh)
    window.supabaseClient.auth.onAuthStateChange(async (event, session) => {
      if (window.location.hash) {
        window.history.replaceState(
          null,
          null,
          window.location.pathname + window.location.search,
        );
      }

      const user = session?.user || null;
      const previousUserId = currentSupabaseUser?.id;
      currentSupabaseUser = user;
      window.currentSupabaseUser = user;
      if (typeof updateSyncButtonState === "function") updateSyncButtonState();
      updateMenuAuthDisplay(); // Keep Login/Logout buttons in sync

      if (event === "SIGNED_OUT") {
        // HERE IS THE CORE LOGIC:
        // If isExplicitLogout is true (button clicked), we WIPE (true).
        // If not (timeout/token expired), we SAVE (false).
        // Note: window.isExplicitLogout must be defined in constant.js
        const shouldWipe = window.isExplicitLogout === true;
        await resetAppForLogout("You have been logged out.", shouldWipe);
        window.isExplicitLogout = false; // Reset flag
      } else if (event === "PASSWORD_RECOVERY") {
        document.getElementById("supabaseAuthForm").style.display = "block";
        document.getElementById("passwordSetupSection").style.display = "none";
        showToast(
          "Success",
          "Your password has been updated. Please log in.",
          "success",
        );
      } else if (user && user.id !== previousUserId) {
        // --- Task 2.3: Login Merge Check ---
        // If the guest had local data, prompt before wiping it.
        const guestDataSnapshot = movieData.filter(e => !e.is_deleted);
        if (guestDataSnapshot.length > 0) {
          // Stash user + snapshot so merge modal can act on them
          window._pendingLoginUser = user;
          window._pendingGuestSnapshot = guestDataSnapshot;
          // Show the merge decision modal instead of immediately loading
          if (typeof window.showLoginMergeModal === 'function') {
            window.showLoginMergeModal(user, guestDataSnapshot);
          } else {
            // Fallback: just load without merge (safe degradation)
            movieData = [];
            window.movieData = [];
            if (window.refreshSyncModeGlobal) window.refreshSyncModeGlobal();
            await handleUserSession(user);
          }
        } else {
          movieData = []; // Clear current session memory
          window.movieData = [];
          if (window.refreshSyncModeGlobal) window.refreshSyncModeGlobal();
          await handleUserSession(user);
        }
      }
    });

    // Initial Load Check with Timeout
    // If Supabase hangs (offline), we default to local mode after 2 seconds
    const sessionPromise = window.supabaseClient.auth.getSession();
    const timeoutPromise = new Promise((resolve) => {
      setTimeout(() => {
        console.log("Auth check timed out. Defaulting to local mode check.");
        resolve({ data: { session: null }, error: null });
      }, 2000);
    });

    const {
      data: { session },
    } = await Promise.race([sessionPromise, timeoutPromise]);

    if (session?.user) {
      currentSupabaseUser = session.user;
      window.currentSupabaseUser = session.user;
      if (typeof updateSyncButtonState === "function") updateSyncButtonState();
      await handleUserSession(session.user);
    } else {
      console.log("No session found or offline. Checking local data...");
      await openDatabase();
      // Load local data to see if we have anything (Privacy/Offline User)
      const localData = await loadFromIndexedDB();

      if (localData && localData.length > 0) {
        // Case: Not logged in, but we have data -> Load App in Guest Mode
        movieData = localData;
        window.movieData = movieData;
        await initializeApp();
      } else {
        // Case: Not logged in, No data (First time user)
        // v6: Default to Strict Privacy Mode and boot directly into the app.
        // DO NOT force the login screen — login is opt-in.
        const guestSyncKey = 'keepmoviez_sync_mode';
        if (!localStorage.getItem(guestSyncKey)) {
          localStorage.setItem(guestSyncKey, 'strict_privacy');
          console.log('[Auth] First-time visit: defaulted to Strict Privacy mode.');
        }
        movieData = [];
        window.movieData = [];
        await initializeApp();
      }
    }
  } catch (error) {
    console.error("Authentication initialization failed:", error);
    // Fallback to trying to load the app locally
    await initializeApp();
  }
}

// Logic to load the app UI (used by both authenticated and offline flows)
async function initializeApp() {
  showLoading("Loading your collection...");
  try {
    // Load saved sort preferences from localStorage
    const savedSortColumn = localStorage.getItem("keepmoviez_sortColumn");
    const savedSortDirection = localStorage.getItem("keepmoviez_sortDirection");
    
    if (savedSortColumn) {
      currentSortColumn = savedSortColumn;
    }
    if (savedSortDirection) {
      currentSortDirection = savedSortDirection;
    }
    
    // Update UI to reflect loaded sort preferences
    if (typeof window.updateSortUI === "function") {
      window.updateSortUI();
    }
    
    // Attempt to download fresh offline-first achievement stats from cloud
    if (typeof window.syncAchievementStatsCloud === "function") {
       window.syncAchievementStatsCloud();
    }
    if (!movieData || movieData.length === 0) {
      movieData = await loadFromIndexedDB();
      window.movieData = movieData;
    }
    console.log(`Loaded ${movieData.length} entries.`);

    if (typeof recalculateAndApplyAllRelationships === "function")
      recalculateAndApplyAllRelationships();
    sortMovies(currentSortColumn, currentSortDirection);
    if (typeof renderMovieCards === "function") renderMovieCards();
    if (typeof populateGenreDropdown === "function") populateGenreDropdown();

    if (typeof window.checkAndNotifyNewAchievements === "function") {
      try {
        await window.checkAndNotifyNewAchievements(true);
      } catch (error) {
        console.error("Error checking achievements:", error);
      }
    }

    if (typeof migrateVeryOldLocalStorageData === "function") {
      await migrateVeryOldLocalStorageData();
    }

    // Always show content if we reach here
    if (authContainer) authContainer.style.display = "none";
    if (appContent) appContent.style.display = "block";

    // --- NEW: Trigger Comprehensive Sync on App Initialization (PWA open, page refresh, bookmark revisit) ---
    const SYNC_MODE_KEY = window.currentSupabaseUser ? window.currentSupabaseUser.id + '_sync_mode' : 'keepmoviez_sync_mode';
    const LAST_STARTUP_SYNC_KEY = "keepmoviez_last_startup_sync";
    const STARTUP_SYNC_COOLDOWN_MS = 12000; // 12 seconds cooldown
    const currentSyncMode = localStorage.getItem(SYNC_MODE_KEY);

    if (currentSupabaseUser && currentSyncMode === "normal") {
      // Check cooldown to prevent excessive syncing
      const lastStartupSync = localStorage.getItem(LAST_STARTUP_SYNC_KEY);
      const now = Date.now();
      const timeSinceLastSync = lastStartupSync
        ? now - parseInt(lastStartupSync)
        : STARTUP_SYNC_COOLDOWN_MS + 1;

      if (timeSinceLastSync >= STARTUP_SYNC_COOLDOWN_MS) {
        console.log(
          `[Sync] Auto-Sync (Normal Mode) detected. Preparing startup sync...`,
        );
        // Add a slight delay to ensure UI and listeners are fully ready
        setTimeout(() => {
          if (window.isSyncingInProgress) {
            console.log(
              "[Sync] Startup sync delayed: Another sync already in progress.",
            );
            return;
          }
          console.log(
            `[Sync] Starting comprehensive sync for ${currentSupabaseUser.email}...`,
          );
          // Store the timestamp to enforce cooldown
          localStorage.setItem(LAST_STARTUP_SYNC_KEY, now.toString());
          comprehensiveSync(true); // Silent sync
        }, 1000);
      } else {
        const remainingCooldown = Math.ceil(
          (STARTUP_SYNC_COOLDOWN_MS - timeSinceLastSync) / 1000,
        );
        console.log(
          `[Sync] Startup sync skipped due to cooldown. Try again in ${remainingCooldown}s.`,
        );
      }
    } else {
      console.log(
        `[Sync] Skipping startup sync. User: ${currentSupabaseUser ? "Logged In" : "Guest"}, Mode: ${currentSyncMode || "manual"}`,
      );
    }

    // Update UI for auth state (Guest vs Logged In)
    updateMenuAuthDisplay();
  } catch (error) {
    console.error("App init error:", error);
    showToast("Start Failed", error.message, "error");
  } finally {
    hideLoading();
  }
}

/**
 * Handles Logging Out or Session Expiry
 * @param {string} message - Toast message to show
 * @param {boolean} wipeData - TRUE = Security Wipe (Logout button), FALSE = Privacy Keep (Timeout/Offline)
 */
async function resetAppForLogout(message, wipeData = false) {
  console.warn(`Resetting App. Reason: ${message}. Wiping Data: ${wipeData}`);

  // CAPTURE user ID before nullifying it, so we can clear correctly from IndexedDB
  const userIdToClear = currentSupabaseUser?.id;

  if (currentSupabaseUser) {
    sessionStorage.removeItem(`hasSynced_${currentSupabaseUser.id}`);
  }
  
  // RESET ALL AUTH STATE
  currentSupabaseUser = null;
  window.currentSupabaseUser = null;
  window.isSyncingInProgress = false; // Reset lock on logout
  window.hasPendingSync = false;
  window.isModalSyncHold = false;
  if (window.refreshSyncModeGlobal) window.refreshSyncModeGlobal();

  if (wipeData) {
    // --- EXPLICIT LOGOUT: SECURITY WIPE ---
    movieData = [];
    window.movieData = [];
    
    if (typeof clearLocalMovieCache === "function")
      await clearLocalMovieCache(userIdToClear);

    // Clear user-specific tracking
    localStorage.removeItem("last_synced_time");
    if (window.knownUnlockedAchievements) window.knownUnlockedAchievements.clear();

    // Full UI Reset to Login Screen
    if (typeof destroyCharts === "function") destroyCharts(chartInstances);
    if (
      window.isMultiSelectMode &&
      typeof window.disableMultiSelectMode === "function"
    )
      window.disableMultiSelectMode();
    if (typeof $ !== "undefined" && $.fn.modal) $(".modal.show").modal("hide");
    document.getElementById("appMenu")?.classList.remove("show");
    document.getElementById("appMenuBackdrop")?.classList.remove("show");

    if (appContent) appContent.style.display = "none";
    if (authContainer) authContainer.style.display = "flex";

    const passwordInput = document.getElementById("supabasePassword");
    if (passwordInput) passwordInput.value = "";

    showToast(
      "Logged Out",
      "Your local data has been cleared for security.",
      "info",
    );
  } else {
    // --- IMPLICIT LOGOUT: PRESERVE DATA (Offline Mode) ---
    // If we are already viewing data, just update the UI to show we are offline/guest
    if (appContent.style.display === "block") {
      const emailEl = document.getElementById("menuLoggedInUserEmail");
      if (emailEl) emailEl.textContent = "Guest (Local Mode)";

      if (typeof updateSyncButtonState === "function") updateSyncButtonState();

      // Only show toast if it's an actual session expiry event, not just initial load
      if (message !== "Please log in to continue.") {
        showToast(
          "Session Ended",
          "Switched to local mode. Data preserved.",
          "warning",
        );
      }
    } else {
      // If we are at the login screen and have no data, stay there.
      if (authContainer) authContainer.style.display = "flex";
      if (appContent) appContent.style.display = "none";
    }
  }

  // Synchronize menu buttons for logged-out state
  updateMenuAuthDisplay();

  // Always reset error messages
  const authMessageEl = document.getElementById("authMessage");
  if (authMessageEl) authMessageEl.textContent = message;
  const authErrorDiv = document.getElementById("authError");
  if (authErrorDiv) {
    authErrorDiv.textContent = "";
    authErrorDiv.style.display = "none";
  }

  // FORCE loading overlay to hide
  hideLoading();
}
// END CHUNK: 3: Authentication and Application State

// START CHUNK: 4: User Authentication Actions

// Helper function for client-side auth validation
function validateAuthForm(email, password, isSignUp = false) {
  const authErrorDiv = document.getElementById("authError");
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!email || !password) {
    authErrorDiv.textContent = "Email and password cannot be empty.";
    authErrorDiv.style.display = "block";
    return false;
  }
  if (!emailRegex.test(email)) {
    authErrorDiv.textContent = "Please enter a valid email address.";
    authErrorDiv.style.display = "block";
    return false;
  }
  if (password.length < 6) {
    authErrorDiv.textContent = "Password must be at least 6 characters long.";
    authErrorDiv.style.display = "block";
    return false;
  }

  authErrorDiv.style.display = "none";
  return true;
}

async function supabaseSignInUser(email, password) {
  const authErrorDiv = document.getElementById("authError");
  if (!validateAuthForm(email, password)) return;

  showLoading("Signing in...");
  try {
    const { error } = await window.supabaseClient.auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;
    // Success handled by onAuthStateChange
  } catch (error) {
    console.error("Sign in error:", error);
    if (authErrorDiv) {
      authErrorDiv.textContent = error.message;
      authErrorDiv.style.display = "block";
    }
    showToast("Login Failed", error.message, "error");
  } finally {
    hideLoading();
  }
}

async function supabaseSignInWithGoogle() {
  showLoading("Redirecting to Google...");
  try {
    const cleanRedirectTo = window.location.origin + window.location.pathname;
    const { error } = await window.supabaseClient.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: cleanRedirectTo,
      },
    });
    if (error) throw error;
  } catch (error) {
    console.error("Google sign in error:", error);
    showToast("Google Sign-In Failed", error.message, "error");
    hideLoading();
  }
}

async function supabaseSignUpUser(email, password) {
  const authErrorDiv = document.getElementById("authError");
  if (!validateAuthForm(email, password, true)) return;

  showLoading("Creating account...");
  try {
    const { error } = await window.supabaseClient.auth.signUp({
      email,
      password,
    });
    if (error) throw error;
    showToast(
      "Account Created",
      "Please check your email to verify your account.",
      "success",
      10000,
    );
    const authMessageEl = document.getElementById("authMessage");
    if (authMessageEl)
      authMessageEl.textContent =
        "Verification email sent! Please check your inbox.";
  } catch (error) {
    console.error("Sign up error:", error);
    if (authErrorDiv) {
      authErrorDiv.textContent = error.message;
      authErrorDiv.style.display = "block";
    }
    showToast("Sign Up Failed", error.message, "error");
  } finally {
    hideLoading();
  }
}

async function supabaseSignOutUser() {
  showLoading("Signing out...");
  try {
    // SET THE FLAG: This tells resetAppForLogout to WIPE data because user explicitly clicked logout.
    window.isExplicitLogout = true;

    if (window.supabaseClient) {
      // Check if there's actually a session to sign out of
      const { data: { session } } = await window.supabaseClient.auth.getSession();
      
      if (session) {
        const { error } = await window.supabaseClient.auth.signOut();
        if (error && error.name !== "AuthSessionMissingError") throw error;
        // The onAuthStateChange listener will detect the SIGNED_OUT event and call resetAppForLogout
      } else {
        // NO SESSION: User is already logged out of Supabase (or in Guest Mode)
        // We still need to wipe the app state as they requested a logout.
        await resetAppForLogout("Local session cleared.", true);
        window.isExplicitLogout = false;
      }
    } else {
      // NO CLIENT: Force local reset
      await resetAppForLogout("Offline session cleared.", true);
      window.isExplicitLogout = false;
    }
  } catch (error) {
    console.error("Sign out error:", error);
    // Force manual reset if the event listener doesn't fire due to networking or internal errors
    await resetAppForLogout("Logged out (Force).", true);
    window.isExplicitLogout = false;
  } finally {
    hideLoading();
  }
}

async function supabaseSendPasswordResetEmail(email) {
  const authErrorDiv = document.getElementById("authError");
  authErrorDiv.style.display = "none";

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    authErrorDiv.textContent = "Please enter a valid email address.";
    authErrorDiv.style.display = "block";
    return;
  }

  showLoading("Sending reset link...");
  try {
    const cleanRedirectTo = window.location.origin + window.location.pathname;
    const { error } = await window.supabaseClient.auth.resetPasswordForEmail(
      email,
      { redirectTo: cleanRedirectTo },
    );
    if (error) throw error;
    showToast(
      "Check Your Email",
      "A password reset link has been sent.",
      "success",
      8000,
    );
    const authMessageEl = document.getElementById("authMessage");
    if (authMessageEl)
      authMessageEl.textContent =
        "Password reset link sent! Please check your inbox.";
  } catch (error) {
    console.error("Password reset error:", error);
    if (authErrorDiv) {
      authErrorDiv.textContent = error.message;
      authErrorDiv.style.display = "block";
    }
    showToast("Reset Failed", error.message, "error");
  } finally {
    hideLoading();
  }
}

async function supabaseUpdateUserPassword(newPassword) {
  const errorDiv = document.getElementById("passwordResetError");
  errorDiv.style.display = "none";
  showLoading("Updating password...");
  try {
    const { error } = await window.supabaseClient.auth.updateUser({
      password: newPassword,
    });
    if (error) throw error;
    // The onAuthStateChange listener will handle the success message and UI swap
  } catch (error) {
    console.error("Password update error:", error);
    errorDiv.textContent = error.message;
    errorDiv.style.display = "block";
    showToast("Update Failed", error.message, "error");
  } finally {
    hideLoading();
  }
}
// END CHUNK: 4: User Authentication Actions

//START CHUNK: 5: High-Level Data Actions (REWRITTEN)
async function eraseAllData() {
  const scopeElement = document.getElementById("eraseDataScope");
  if (!scopeElement) {
    showToast("Error", "Erase scope UI missing.", "error");
    return;
  }
  const scope = scopeElement.value;
  if (
    !confirm(
      `ERASING DATA: Scope: "${scope}". This is IRREVERSIBLE. Are you sure?`,
    )
  ) {
    $("#confirmEraseDataModal").modal("hide");
    return;
  }

  let message = "",
    eraseLocalCache = false,
    eraseCloudData = false;

  switch (scope) {
    case "local":
      message = "Erasing local cache...";
      eraseLocalCache = true;
      break;
    case "cloud":
      if (!currentSupabaseUser) {
        showToast("Not Logged In", "Cannot erase cloud data.", "error");
        $("#confirmEraseDataModal").modal("hide");
        return;
      }
      message = "Marking all cloud data for deletion...";
      eraseCloudData = true;
      break;
    case "both":
      message = "Erasing local and cloud data...";
      eraseLocalCache = true;
      if (currentSupabaseUser) {
        eraseCloudData = true;
      } else {
        showToast(
          "Cloud Skipped",
          "Not logged in. Only local data will be erased.",
          "warning",
          4000,
        );
      }
      break;
    default:
      showToast("Error", "Invalid erase scope.", "error");
      $("#confirmEraseDataModal").modal("hide");
      return;
  }

  showLoading(message);
  try {
    if (eraseCloudData) {
      const nowIso = new Date().toISOString();
      const { error: ulError } = await window.supabaseClient
        .from("user_library")
        .update({
          is_deleted: true,
          last_modified_date: nowIso,
        })
        .eq("user_id", currentSupabaseUser.id);

      try {
        await window.supabaseClient
          .from("movie_entries")
          .update({
            is_deleted: true,
            last_modified_date: nowIso,
          })
          .eq("user_id", currentSupabaseUser.id);
      } catch (legacyErr) {
        console.warn("Could not soft-delete legacy movie_entries:", legacyErr);
      }

      if (ulError) {
        throw new Error(
          `Cloud erase (soft-delete) failed: ${ulError.message}`,
        );
      }
      showToast(
        "Cloud Data Erased",
        "All cloud entries marked for deletion.",
        "warning",
      );
    }

    if (eraseLocalCache) {
      if (typeof clearLocalMovieCache === "function")
        await clearLocalMovieCache();
      if (currentSupabaseUser)
        localStorage.removeItem(`hasSynced_${currentSupabaseUser.id}`);
      movieData = [];
      window.movieData = [];
      const keysToClear = [
        DAILY_RECOMMENDATION_ID_KEY,
        DAILY_RECOMMENDATION_DATE_KEY,
        DAILY_REC_SKIP_COUNT_KEY,
        ...Object.values(DO_NOT_SHOW_AGAIN_KEYS),
      ];
      keysToClear.forEach((key) => {
        if (key) localStorage.removeItem(key);
      });
      showToast(
        "Local Cache Erased",
        "Local data and settings cleared.",
        "warning",
        undefined,
        DO_NOT_SHOW_AGAIN_KEYS.DATA_ERASED,
      );
    }

    $("#confirmEraseDataModal").modal("hide");
    if (typeof renderMovieCards === "function") renderMovieCards();

    // If user erased cloud but not local, a sync will now correctly clear their local data.
    if (eraseCloudData && !eraseLocalCache && currentSupabaseUser) {
      showToast("Cloud Cleared", "Syncing to update local device...", "info");
      await comprehensiveSync();
    }
  } catch (error) {
    console.error("Error erasing data:", error);
    showToast("Erase Failed", `Failed: ${error.message}.`, "error", 7000);
  } finally {
    hideLoading();
  }
}

// START CHUNK: Super Storage Achievement Sync Pipeline
window.syncAchievementStatsCloud = async function() {
    if (!window.supabaseClient || !window.currentSupabaseUser || !navigator.onLine) return;
    const syncModeKey = window.currentSupabaseUser.id + "_sync_mode";
    const activeSyncMode = typeof localStorage !== "undefined"
      ? (localStorage.getItem(syncModeKey) || localStorage.getItem("keepmoviez_sync_mode"))
      : null;
    if (activeSyncMode === "strict_privacy") return;
    
    try {
        const userId = window.currentSupabaseUser.id;
        const pendingKey = userId + "_pending_stats";
        let pending = JSON.parse(localStorage.getItem(pendingKey) || "{}");
        
        const keysToPush = Object.keys(pending);
        if (keysToPush.length > 0) console.log("Pushing dirty stats to cloud:", keysToPush);
        
        for (const statKey of keysToPush) {
            const incrementAmount = pending[statKey];
            if (incrementAmount > 0) {
                const { error } = await window.supabaseClient.rpc('increment_user_stat', { 
                    p_stat_key: statKey, 
                    increment_amount: incrementAmount 
                });
                if (!error) {
                    pending[statKey] -= incrementAmount;
                    if (pending[statKey] <= 0) delete pending[statKey];
                } else {
                    console.error(`Error syncing stat ${statKey}:`, error);
                }
            } else {
                delete pending[statKey]; 
            }
        }
        localStorage.setItem(pendingKey, JSON.stringify(pending));

        // Pull Down Exact Truth From Remote
        const { data, error: pullError } = await window.supabaseClient
            .from('user_achievements_stats')
            .select('stat_key, stat_value');
            
        if (pullError) throw pullError;

        if (data && data.length > 0) {
            data.forEach(statRecord => {
                const localKeyPrefix = userId + "_" + statRecord.stat_key;
                localStorage.setItem(localKeyPrefix, statRecord.stat_value.toString());
            });
            // Automatically push any unlocked toasts if differences exist in stats
            if (typeof window.checkAndNotifyNewAchievements === 'function' && window.movieData && window.movieData.length > 0) {
                window.checkAndNotifyNewAchievements();
            }
        }
    } catch (e) {
        console.error("Achievement sync pipeline error:", e);
    }
};
// END CHUNK: Super Storage Achievement Sync Pipeline

if (typeof window !== "undefined") {
  window.downloadRemoteEntriesByIds = downloadRemoteEntriesByIds;
}
if (typeof globalThis !== "undefined") {
  globalThis.downloadRemoteEntriesByIds = downloadRemoteEntriesByIds;
}

// =============================================================================
// START CHUNK: Phase 2 — Modal Controllers (Tasks 2.2 & 2.3)
// =============================================================================

// ─── Task 2.2: TMDB Gate Modal ────────────────────────────────────────────────
/**
 * Show an informative modal when a guest user tries to use TMDB auto-search.
 * The modal explains the feature and offers a sign-in shortcut.
 */
window.showTmdbGateModal = function () {
  // Wire up the "Sign In" button to close the gate modal and open the auth container
  const signInBtn = document.getElementById("tmdbGateSignInBtn");
  if (signInBtn) {
    // Remove any prior listener to prevent duplicate bindings
    const freshBtn = signInBtn.cloneNode(true);
    signInBtn.parentNode.replaceChild(freshBtn, signInBtn);
    freshBtn.addEventListener("click", () => {
      $("#tmdbGateModal").modal("hide");
      // Show the auth login panel
      const authContainer = document.getElementById("authContainer");
      const appContent = document.getElementById("appContent");
      if (authContainer) authContainer.style.display = "flex";
      if (appContent) appContent.style.display = "none";
    });
  }
  $("#tmdbGateModal").modal("show");
};

// ─── Task 2.3: Login Merge Modal ─────────────────────────────────────────────
/**
 * When a guest with local data signs in, show a modal offering merge options.
 * @param {object} user - The Supabase user object
 * @param {Array} guestEntries - Local entries captured before clearing movieData
 */
window.showLoginMergeModal = function (user, guestEntries) {
  // Populate modal info
  const emailEl = document.getElementById("loginMergeUserEmail");
  const countEl = document.getElementById("loginMergeLocalCount");
  if (emailEl) emailEl.textContent = user.email || user.id;
  if (countEl) countEl.textContent = guestEntries.length;

  // Helper: wire a button once (cloneNode trick avoids duplicate listeners)
  const wire = (id, handler) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    const fresh = btn.cloneNode(true);
    btn.parentNode.replaceChild(fresh, btn);
    fresh.addEventListener("click", handler);
  };

  // ── Option 1: Merge local + cloud ──────────────────────────────────────────
  wire("loginMergeMergeBtn", async () => {
    $("#loginMergeModal").modal("hide");
    showLoading("Merging your local entries with cloud data...");
    try {
      // 1. Load the app normally (pulls cloud data into movieData)
      movieData = [];
      window.movieData = [];
      if (window.refreshSyncModeGlobal) window.refreshSyncModeGlobal();

      currentSupabaseUser = user;
      window.currentSupabaseUser = user;
      await openDatabase();
      await initializeApp();

      // 2. Inject guest entries that aren't already in movieData (by ID)
      const existingIds = new Set(movieData.map(e => e.id));
      const toMerge = guestEntries.filter(e => !existingIds.has(e.id));
      toMerge.forEach(e => {
        e._sync_state = "new"; // Mark for upload on next sync
        movieData.push(e);
      });
      window.movieData = movieData;

      // 3. Push merged local entries immediately if online
      if (navigator.onLine && window.supabaseClient) {
        const formatted = toMerge
          .map(e => localEntryToSupabaseFormat(e, user.id))
          .filter(Boolean);
        if (formatted.length > 0) {
          await uploadSupabaseBatch(formatted);
        }
        movieData.forEach(e => e._sync_state = "synced");
      }

      await saveToIndexedDB();
      if (typeof recalculateAndApplyAllRelationships === "function") recalculateAndApplyAllRelationships();
      if (typeof renderMovieCards === "function") renderMovieCards();
      showToast("Merge Complete", `${toMerge.length} local entries merged into your cloud library.`, "success");
    } catch (err) {
      console.error("[MergeModal] Merge error:", err);
      showToast("Merge Failed", err.message, "error");
    } finally {
      hideLoading();
      window._pendingLoginUser = null;
      window._pendingGuestSnapshot = null;
    }
  });

  // ── Option 2: Discard local — use cloud only ───────────────────────────────
  wire("loginMergeDiscardBtn", async () => {
    $("#loginMergeModal").modal("hide");
    movieData = [];
    window.movieData = [];
    if (window.refreshSyncModeGlobal) window.refreshSyncModeGlobal();
    currentSupabaseUser = user;
    window.currentSupabaseUser = user;
    window._pendingLoginUser = null;
    window._pendingGuestSnapshot = null;
    await openDatabase();
    await initializeApp();
    showToast("Signed In", "Local entries discarded. Cloud library loaded.", "info");
  });

  // ── Option 3: Replace cloud with local ────────────────────────────────────
  wire("loginMergeLocalWinsBtn", async () => {
    if (!confirm("This will OVERWRITE your cloud library with your local entries. Continue?")) return;
    $("#loginMergeModal").modal("hide");
    showLoading("Uploading local entries to cloud...");
    try {
      currentSupabaseUser = user;
      window.currentSupabaseUser = user;

      // Hard-delete all cloud entries for this user
      await softDeleteSupabaseIds(guestEntries.map(e => e.id), user.id);

      // Upload local entries
      const formatted = guestEntries
        .filter(e => !e.is_deleted)
        .map(e => localEntryToSupabaseFormat(e, user.id))
        .filter(Boolean);

      if (formatted.length > 0) {
        await uploadSupabaseBatch(formatted);
      }

      // Keep local entries, mark synced
      movieData = guestEntries;
      window.movieData = movieData;
      movieData.forEach(e => e._sync_state = "synced");
      await openDatabase();
      await saveToIndexedDB();
      if (typeof recalculateAndApplyAllRelationships === "function") recalculateAndApplyAllRelationships();
      if (typeof renderMovieCards === "function") renderMovieCards();
      showToast("Upload Complete", `${formatted.length} local entries are now your cloud library.`, "success");

      if (authContainer) authContainer.style.display = "none";
      if (appContent) appContent.style.display = "block";
    } catch (err) {
      console.error("[MergeModal] Local-wins error:", err);
      showToast("Upload Failed", err.message, "error");
    } finally {
      hideLoading();
      window._pendingLoginUser = null;
      window._pendingGuestSnapshot = null;
    }
  });

  $("#loginMergeModal").modal("show");
};
// END CHUNK: Phase 2 — Modal Controllers
