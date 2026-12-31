/* input-output.js */

let smartImportState = {
    fileName: '',
    analyzedEntries: [],
    newEntries: [],
    updateEntries: [],
    overwriteEntries: [],
    skippedEntries: []
};

// START CHUNK: File Upload Handler
async function handleFileUpload(event) {
    const file = event.target.files && event.target.files[0]; // Ensure files array exists
    const customFileLabel = document.querySelector('.custom-file-label[for="csvFileUploader"]');

    if (!file) {
        showToast("No File", "No file selected.", "info");
        if (customFileLabel) customFileLabel.textContent = "Append CSV/JSON";
        return;
    }

    const fileName = file.name.toLowerCase();
    const allowedExtensions = ['.csv', '.json'];
    const fileExtension = fileName.substring(fileName.lastIndexOf('.'));

    if (!allowedExtensions.includes(fileExtension)) {
        showToast("Invalid File Type", "Please select a .csv or .json file.", "error");
        if (customFileLabel) customFileLabel.textContent = "Append CSV/JSON";
        if (event.target) event.target.value = null; // Clear file input
        return;
    }

    if (customFileLabel) customFileLabel.textContent = file.name;

    showLoading("Analyzing uploaded file...");
    const reader = new FileReader();
    reader.onload = async function(e) {
        const fileContent = e.target.result;
        try {
            let parsedDataFromFile;
            
            if (fileExtension === '.csv') {
                const results = await new Promise((resolve, reject) => {
                    Papa.parse(fileContent, {
                        header: true, skipEmptyLines: true, dynamicTyping: false,
                        complete: (res) => resolve(res),
                        error: (err) => reject(err)
                    });
                });
                if (results.errors && results.errors.length > 0) {
                    const firstError = results.errors[0];
                    throw new Error(`CSV Parsing Error in ${file.name} (Row ${firstError.row || 'N/A'}): ${firstError.message}.`);
                }
                parsedDataFromFile = results.data;
            } else if (fileExtension === '.json') {
                parsedDataFromFile = JSON.parse(fileContent);
                if (!Array.isArray(parsedDataFromFile)) {
                    if (typeof parsedDataFromFile === 'object' && parsedDataFromFile !== null) {
                        const keys = Object.keys(parsedDataFromFile);
                        if (keys.length === 1 && Array.isArray(parsedDataFromFile[keys[0]])) {
                            parsedDataFromFile = parsedDataFromFile[keys[0]];
                        } else {
                            throw new Error("JSON file must be an array of movie objects.");
                        }
                    } else {
                         throw new Error("JSON file must be an array of movie objects.");
                    }
                }
            } else {
                throw new Error("Unsupported file type.");
            }
            
            // <<-- MODIFIED -->>
            // Instead of directly processing, we initiate the smart import flow
            await initiateSmartImport(parsedDataFromFile, file.name);

        } catch (err) {
            console.error("File processing error:", err);
            showToast("File Error", `Processing error: ${err.message}. Check console for details.`, "error", 6000);
            if (customFileLabel) customFileLabel.textContent = "Append CSV/JSON";
        } finally {
            // Loading is hidden inside the smart import logic now
            if (event.target) event.target.value = null;
        }
    };
    reader.onerror = () => {
        showToast("File Read Error", "Could not read the selected file.", "error");
        if (customFileLabel) customFileLabel.textContent = "Append CSV/JSON";
        hideLoading();
        if (event.target) event.target.value = null;
    };
    reader.readAsText(file);
}
// END CHUNK: File Upload Handler

// Main function to start the smart import process
async function initiateSmartImport(dataFromFile, fileName) {
    smartImportState = {
        fileName: fileName,
        analyzedEntries: [],
        newEntries: [],
        updateEntries: [],
        overwriteEntries: [],
        skippedEntries: []
    };

    const localIdMap = new Map(movieData.map(entry => [entry.id, entry]));
    const localTmdbIdMap = new Map(movieData.filter(entry => entry.tmdbId).map(entry => [`${entry.tmdbId}_${entry.Category || 'Movie'}`, entry]));
    const localNameYearMap = new Map(movieData.map(entry => [`${(entry.Name || '').toLowerCase()}|${entry.Year || ''}`, entry]));

    for (const row of dataFromFile) {
        if (typeof row !== 'object' || row === null) {
            smartImportState.skippedEntries.push({ entry: row, reason: 'Invalid row' });
            continue;
        }

        const rawName = row.Name || row.Title || row.name || row.default_name || row.custom_name;
        if (!rawName) {
            smartImportState.skippedEntries.push({ entry: row, reason: 'Invalid or missing Name' });
            continue;
        }

        const fileEntry = normalizeImportedRow(row);
        if (!fileEntry) {
            smartImportState.skippedEntries.push({ entry: row, reason: 'Skipped episode or unsupported entry' });
            continue;
        }
        let match = null;
        let matchType = 'none';

        // Hierarchy of matching
        if (fileEntry.id && localIdMap.has(fileEntry.id)) {
            match = localIdMap.get(fileEntry.id);
            matchType = 'UUID Match';
        } else if (fileEntry.tmdbId) {
            // Use composite key (tmdbId + Category) to avoid cross-type collisions
            const tmdbCompositeKey = `${fileEntry.tmdbId}_${fileEntry.Category || 'Movie'}`;
            if (localTmdbIdMap.has(tmdbCompositeKey)) {
                match = localTmdbIdMap.get(tmdbCompositeKey);
                matchType = 'TMDB ID Match';
            }
        } else {
            const nameYearKey = `${(fileEntry.Name || '').toLowerCase()}|${fileEntry.Year || ''}`;
            if (localNameYearMap.has(nameYearKey)) {
                match = localNameYearMap.get(nameYearKey);
                matchType = 'Name + Year Match';
            }
        }

        smartImportState.analyzedEntries.push({ fileEntry, existingEntry: match, matchType });
    }

    populateImportSummary();
    hideLoading();
    $('#smartImportModal').modal('show');

    $('#confirmImportBtn').off('click').on('click', processSmartImport);
    $('#cancelImportBtn').off('click').on('click', () => {
        showToast("Import Canceled", "No changes were made to your library.", "info");
    });
}

function populateImportSummary() {
    const summaryDiv = document.getElementById('importSummary');
    const { analyzedEntries } = smartImportState;
    
    const newCount = analyzedEntries.filter(e => e.matchType === 'none').length;
    const matchCount = analyzedEntries.filter(e => e.matchType !== 'none').length;
    const skippedCount = smartImportState.skippedEntries.length;
    const totalCount = analyzedEntries.length + skippedCount;

    summaryDiv.innerHTML = `
        <h5>Analysis of "${escapeHTML(smartImportState.fileName)}"</h5>
        <ul class="list-group">
            <li class="list-group-item d-flex justify-content-between align-items-center">
                Total Rows in File
                <span class="badge badge-secondary badge-pill">${totalCount}</span>
            </li>
            <li class="list-group-item d-flex justify-content-between align-items-center">
                <i class="fas fa-plus-circle text-success mr-2" aria-hidden="true"></i> New Entries Found
                <span class="badge badge-success badge-pill">${newCount}</span>
            </li>
            <li class="list-group-item d-flex justify-content-between align-items-center">
                <i class="fas fa-sync-alt text-info mr-2" aria-hidden="true"></i> Potential Matches Found
                <span class="badge badge-info badge-pill">${matchCount}</span>
            </li>
            <li class="list-group-item d-flex justify-content-between align-items-center">
                <i class="fas fa-exclamation-triangle text-warning mr-2" aria-hidden="true"></i> Invalid/Skipped Rows
                <span class="badge badge-warning badge-pill">${skippedCount}</span>
            </li>
        </ul>
    `;
}

async function processSmartImport() {
    showLoading("Importing data locally...");
    const strategy = $('input[name="importStrategy"]:checked').val();
    const { analyzedEntries } = smartImportState;
    const currentTimestamp = new Date().toISOString();

    let appendedCount = 0;
    let updatedCount = 0;
    
    const backfillableFields = [
        'runtime', 'keywords', 'tmdb_collection_id', 'tmdb_collection_name', 
        'tmdb_collection_total_parts', 'tmdb_release_date', 'director_info', 'full_cast', 
        'production_companies', 'tmdb_vote_average', 'tmdb_vote_count', 
        'relatedEntries', 'Genre', 'Country', 'Language'
    ];

    // Performance optimization: Pre-index movieData by ID into a Map to convert O(M * N) findIndex array scans to O(1) lookups
    const movieIndexMap = new Map();
    for (let i = 0; i < movieData.length; i++) {
        if (movieData[i] && movieData[i].id) {
            movieIndexMap.set(movieData[i].id, i);
        }
    }

    for (const item of analyzedEntries) {
        const { fileEntry, existingEntry, matchType } = item;

        if (matchType === 'none') {
            fileEntry._sync_state = 'new';
            fileEntry.is_deleted = false;
            fileEntry.lastModifiedDate = currentTimestamp;
            movieData.push(fileEntry);
            if (fileEntry.id) movieIndexMap.set(fileEntry.id, movieData.length - 1);
            appendedCount++;
        } else {
            const index = movieIndexMap.has(existingEntry.id) ? movieIndexMap.get(existingEntry.id) : -1;
            if (index === -1) continue;

            let entryModified = false;

            if (strategy === 'update_matches') {
                const existingLMD = new Date(existingEntry.lastModifiedDate || 0).getTime();
                const fileLMD = new Date(fileEntry.lastModifiedDate || 0).getTime();
                if (fileLMD > existingLMD) {
                    movieData[index] = { ...existingEntry, ...fileEntry, id: existingEntry.id };
                    entryModified = true;
                }
            } else if (strategy === 'overwrite_all') {
                movieData[index] = { ...existingEntry, ...fileEntry, id: existingEntry.id };
                entryModified = true;
            } 
            else if (strategy === 'backfill_missing') {
                const targetEntry = movieData[index];
                let backfilledSomething = false;

                backfillableFields.forEach(field => {
                    const existingValue = targetEntry[field];
                    const fileValue = fileEntry[field];

                    const isExistingEmpty = (
                        existingValue === null ||
                        existingValue === undefined ||
                        existingValue === '' ||
                        (Array.isArray(existingValue) && existingValue.length === 0) ||
                        (typeof existingValue === 'object' && existingValue !== null && Object.keys(existingValue).length === 0)
                    );
                    
                    const isFileValuePresent = (
                        fileValue !== null &&
                        fileValue !== undefined &&
                        fileValue !== ''
                    );
                    
                    if (isExistingEmpty && isFileValuePresent) {
                        targetEntry[field] = fileValue;
                        backfilledSomething = true;
                    }
                });

                if (backfilledSomething) {
                    entryModified = true;
                }
            }

            if (entryModified) {
                updatedCount++;
                movieData[index].lastModifiedDate = currentTimestamp;
                if (movieData[index]._sync_state !== 'new') {
                    movieData[index]._sync_state = 'edited';
                }
            }
        }
    }

    if (appendedCount > 0 || updatedCount > 0) {
        recalculateAndApplyAllRelationships();
        sortMovies(currentSortColumn, currentSortDirection);
        await saveToIndexedDB();
        
        // FIX: Clear stats cache and update achievements so UI reflects new data immediately
        if(window.globalStatsData) window.globalStatsData = {};
        if(typeof checkAndNotifyNewAchievements === 'function') await checkAndNotifyNewAchievements();

        renderMovieCards();
        showToast("Import Complete", `${appendedCount} new entries added, ${updatedCount} entries updated. Sync with cloud to save changes.`, "success");
    } else {
        showToast("Import Complete", "No new changes were made based on your selected strategy.", "info");
    }

    $('#smartImportModal').modal('hide');
    hideLoading();
}

function normalizeImportedRow(row) {
    if (!row || typeof row !== 'object') return null;

    // Detect Letterboxd Export
    const isLetterboxd = Boolean(
        row['Letterboxd URI'] || 
        (row.URI && String(row.URI).includes('letterboxd'))
    );

    // Detect IMDb Export
    const isImdb = Boolean(
        (row.Const && String(row.Const).startsWith('tt')) ||
        row['Title Type']
    );

    const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$/;
    let entryId = row.id || row.Id || row.ID;
    
    if (!entryId || typeof entryId !== 'string' || !uuidRegex.test(entryId)) {
        entryId = generateUUID();
    }

    let resolvedName = '';
    let resolvedYear = '';
    let resolvedCategory = 'Movie';
    let resolvedStatus = 'To Watch';
    let resolvedRating = '';
    let initialWatchHistory = [];

    if (isLetterboxd) {
        resolvedName = String(row.Name || row.Title || '').trim();
        resolvedYear = String(row.Year || '').trim();
        resolvedCategory = 'Movie';
        resolvedStatus = 'Watched';
        if (row.Rating) {
            const num = parseFloat(row.Rating);
            resolvedRating = !isNaN(num) ? String(num) : '';
        }
        const watchDate = row['Watched Date'] || row.Date;
        if (watchDate) {
            initialWatchHistory.push({
                watchId: generateUUID(),
                date: String(watchDate).trim(),
                watchDate: String(watchDate).trim(),
                rating: resolvedRating ? parseFloat(resolvedRating) : null,
                notes: row.Review || row.Tags || ''
            });
        }
    } else if (isImdb) {
        resolvedName = String(row.Title || row.Name || '').trim();
        resolvedYear = String(row.Year || (row['Release Date'] ? String(row['Release Date']).substring(0, 4) : '')).trim();
        const titleType = String(row['Title Type'] || '').toLowerCase();
        switch (true) {
            case titleType === 'tvepisode':
                return null;
            case titleType === 'tvspecial' || titleType.includes('special'):
            case titleType === 'short' || titleType === 'tvshort':
                resolvedCategory = 'Special';
                break;
            case titleType === 'tvmovie' || titleType === 'video':
                resolvedCategory = 'Movie';
                break;
            case titleType === 'tvseries' || titleType === 'tvminiseries' || titleType.includes('series') || titleType.includes('tv'):
                resolvedCategory = 'Series';
                break;
            case titleType.includes('documentary'):
                resolvedCategory = 'Documentary';
                break;
            default:
                resolvedCategory = 'Movie';
                break;
        }
        const yourRating = row['Your Rating'] ? String(row['Your Rating']).trim() : '';
        resolvedRating = yourRating ? String(yourRating) : '';
        resolvedStatus = yourRating ? 'Watched' : 'To Watch';
        const dateRated = row['Date Rated'];
        if (dateRated) {
            initialWatchHistory.push({
                watchId: generateUUID(),
                date: String(dateRated).trim(),
                watchDate: String(dateRated).trim(),
                rating: resolvedRating ? parseFloat(resolvedRating) : null,
                notes: 'Imported from IMDb'
            });
        }
    } else {
        // Standard KeepMoviEZ or normalized Supabase export
        resolvedName = String(row.Name || row.name || row.default_name || row.custom_name || '').trim();
        resolvedYear = String(row.Year || row.year || '').trim();
        resolvedCategory = String(row.Category || row.category || 'Movie').trim();
        resolvedStatus = String(row.Status || row.status || 'To Watch').trim();
        resolvedRating = String(row.overallRating || row.overall_rating || '').trim();
    }
    
    let relatedEntriesFromFile = [];
    const rawRelations = row.relatedEntries || row.related_entries;
    if (typeof rawRelations === 'string' && rawRelations.trim()) {
        if (rawRelations.startsWith('[')) {
            try { relatedEntriesFromFile = JSON.parse(rawRelations); } catch (_) {}
        } else {
            relatedEntriesFromFile = rawRelations.split(',').map(id => id.trim()).filter(Boolean);
        }
    } else if (Array.isArray(rawRelations)) {
        relatedEntriesFromFile = rawRelations.filter(Boolean);
    }

    const rawPoster = String(row['Poster URL'] || row.poster_url || row.default_poster_url || row.custom_poster_url || '').trim();

    const newEntry = {
        id: entryId,
        Name: resolvedName,
        Category: resolvedCategory,
        Genre: String(row.Genre || row.genre || '').trim(),
        Status: resolvedStatus,
        currentSeason: row.currentSeason != null ? row.currentSeason : (row.current_season != null ? row.current_season : (row.seasonsCompleted != null ? (parseInt(row.seasonsCompleted, 10) + 1) : null)),
        currentEpisode: row.currentEpisode != null ? row.currentEpisode : (row.current_episode != null ? row.current_episode : (row.currentSeasonEpisodesWatched || null)),
        seasonsCompleted: row.currentSeason != null ? Math.max(0, parseInt(row.currentSeason, 10) - 1) : (row.current_season != null ? Math.max(0, parseInt(row.current_season, 10) - 1) : (row.seasonsCompleted || null)),
        currentSeasonEpisodesWatched: row.currentEpisode != null ? row.currentEpisode : (row.current_episode != null ? row.current_episode : (row.currentSeasonEpisodesWatched || null)),
        Recommendation: String(row.Recommendation || row.recommendation || '').trim(),
        overallRating: resolvedRating,
        personalRecommendation: String(row.personalRecommendation || row.personal_recommendation || '').trim(),
        Language: String(row.Language || row.language || '').trim(),
        Year: resolvedYear,
        Country: String(row.Country || row.country || '').trim(),
        Description: String(row.Description || row.description || row.default_description || row.custom_description || '').trim(),
        'Poster URL': rawPoster,
        poster_url: rawPoster,
        watchHistory: initialWatchHistory,
        relatedEntries: relatedEntriesFromFile,
        lastModifiedDate: row.lastModifiedDate || row.last_modified_date || new Date().toISOString(),
        tmdbId: String(row.tmdbId || row.tmdb_id || '').trim() || null,
        tmdbMediaType: row.tmdbMediaType || row.tmdb_media_type || null,
        tmdb_release_date: row.tmdb_release_date || null,
        imdb_id: String(row.imdb_id || row.Const || '').trim() || null,
        runtime: (typeof row.runtime === 'string' && row.runtime.startsWith('{')) ? JSON.parse(row.runtime) : (row.runtime || null),
        keywords: (typeof row.keywords === 'string' && row.keywords.startsWith('[')) ? JSON.parse(row.keywords) : (Array.isArray(row.keywords) ? row.keywords : []),
        director_info: (typeof row.director_info === 'string' && row.director_info.startsWith('{')) ? JSON.parse(row.director_info) : (row.director_info || null),
        full_cast: (typeof row.full_cast === 'string' && row.full_cast.startsWith('[')) ? JSON.parse(row.full_cast) : (Array.isArray(row.full_cast) ? row.full_cast : []),
        production_companies: (typeof row.production_companies === 'string' && row.production_companies.startsWith('[')) ? JSON.parse(row.production_companies) : (Array.isArray(row.production_companies) ? row.production_companies : []),
        episodesPerSeason: (typeof row.episodesPerSeason === 'string' && row.episodesPerSeason.startsWith('[')) ? JSON.parse(row.episodesPerSeason) : (Array.isArray(row.episodesPerSeason) ? row.episodesPerSeason : ((typeof row.episodes_per_season === 'string' && row.episodes_per_season.startsWith('[')) ? JSON.parse(row.episodes_per_season) : (Array.isArray(row.episodes_per_season) ? row.episodes_per_season : []))),
        episodes_per_season: (typeof row.episodes_per_season === 'string' && row.episodes_per_season.startsWith('[')) ? JSON.parse(row.episodes_per_season) : (Array.isArray(row.episodes_per_season) ? row.episodes_per_season : (Array.isArray(row.episodesPerSeason) ? row.episodesPerSeason : [])),
        seriesStatus: row.seriesStatus || row.series_status || null,
        series_status: row.series_status || row.seriesStatus || null,
        is_hidden: row.is_hidden === true || String(row.is_hidden).toLowerCase() === 'true' || row.isHidden === true || String(row.isHidden).toLowerCase() === 'true'
    };
    
    const rawWatchHistory = row.watchHistory || row.watch_history;
    if (typeof rawWatchHistory === 'string' && rawWatchHistory.startsWith('[')) {
        try { newEntry.watchHistory = JSON.parse(rawWatchHistory); } catch (e) { /* ignore */ }
    } else if (Array.isArray(rawWatchHistory) && rawWatchHistory.length > 0) {
        newEntry.watchHistory = rawWatchHistory;
    }

    return newEntry;
}

function generateAndDownloadFile(downloadType) {
    if (!Array.isArray(movieData) || movieData.length === 0) {
        showToast("No Data", `No data to download.`, "info"); return;
    }

    const dataForExport = movieData
        .filter(entry => !entry.is_deleted)
        .map(entry => {
            const cleanEntry = { ...entry };
            delete cleanEntry._sync_state;
            delete cleanEntry.is_deleted;
            // Ensure complex objects are stringified and formula triggers sanitized for CSV
            if (downloadType === 'csv') {
                for (const key in cleanEntry) {
                    if (typeof cleanEntry[key] === 'object' && cleanEntry[key] !== null) {
                        cleanEntry[key] = JSON.stringify(cleanEntry[key]);
                    }
                    cleanEntry[key] = typeof sanitizeCSVField === 'function' ? sanitizeCSVField(cleanEntry[key]) : cleanEntry[key];
                }
            }
            return cleanEntry;
        });

    if (dataForExport.length === 0) {
        showToast("No Data", "No visible entries to download.", "info"); return;
    }

    let fileContent, fileMimeType, fileName;

    if (downloadType === 'csv') {
        fileContent = Papa.unparse(dataForExport, { header: true });
        fileMimeType = 'text/csv;charset=utf-8;';
        fileName = 'keepmoviez_log.csv';
    } else if (downloadType === 'json') {
        fileContent = JSON.stringify(dataForExport, null, 2);
        fileMimeType = 'application/json;charset=utf-8;';
        fileName = 'keepmoviez_log.json';
    } else {
        return;
    }

    const blob = new Blob([fileContent], { type: fileMimeType });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(link.href);
}
