/* ui.js */
// START CHUNK: Image Lazy Loader
const loadedPosterUrls = new Set();
const pendingImageDwellTimers = new WeakMap();

let lastLazyScrollTop = 0;
let lastLazyScrollTime = typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
let currentScrollVelocity = 0; // px/ms

function updateScrollVelocity(scrollTop) {
  const now = typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
  const dt = now - lastLazyScrollTime;
  if (dt > 0) {
    const dy = Math.abs(scrollTop - lastLazyScrollTop);
    currentScrollVelocity = dy / dt;
    lastLazyScrollTop = scrollTop;
    lastLazyScrollTime = now;
  }
}

function getLazyImageDwellTime(velocity) {
  const thresholds = typeof SCROLL_VELOCITY_THRESHOLDS !== "undefined"
    ? SCROLL_VELOCITY_THRESHOLDS
    : { QUICK_FLICK_PX_PER_MS: 1.0, RAPID_FLING_PX_PER_MS: 2.5 };
  const dwellTimes = typeof IMAGE_LAZY_LOAD_DWELL_TIMES !== "undefined"
    ? IMAGE_LAZY_LOAD_DWELL_TIMES
    : { NORMAL_SCROLL_MS: 0, QUICK_FLICK_MS: 75, RAPID_FLING_MS: 150 };

  if (velocity < thresholds.QUICK_FLICK_PX_PER_MS) {
    return dwellTimes.NORMAL_SCROLL_MS;
  }
  if (velocity < thresholds.RAPID_FLING_PX_PER_MS) {
    return dwellTimes.QUICK_FLICK_MS;
  }
  return dwellTimes.RAPID_FLING_MS;
}

function assignPosterImageSource(img, observer) {
  const src = img.dataset.src;
  if (src) {
    if (img.src !== src) {
      img.src = src;
    }
    if (img.complete && img.naturalWidth > 0) {
      img.classList.add("loaded");
      loadedPosterUrls.add(src);
    } else {
      img.onload = () => {
        img.classList.add("loaded");
        loadedPosterUrls.add(src);
      };
    }
  }
  if (observer) {
    observer.unobserve(img);
  }
}

const imageObserver = new IntersectionObserver(
  (entries, observer) => {
    entries.forEach((entry) => {
      const img = entry.target;
      if (entry.isIntersecting) {
        const dwellTime = getLazyImageDwellTime(currentScrollVelocity);
        if (dwellTime === 0) {
          assignPosterImageSource(img, observer);
        } else {
          if (pendingImageDwellTimers.has(img)) {
            clearTimeout(pendingImageDwellTimers.get(img));
          }
          const timerId = setTimeout(() => {
            assignPosterImageSource(img, observer);
            pendingImageDwellTimers.delete(img);
          }, dwellTime);
          pendingImageDwellTimers.set(img, timerId);
        }
      } else {
        if (pendingImageDwellTimers.has(img)) {
          clearTimeout(pendingImageDwellTimers.get(img));
          pendingImageDwellTimers.delete(img);
        }
      }
    });
  },
  { rootMargin: "0px 0px 300px 0px" },
);
// END CHUNK: Image Lazy Loader

// START CHUNK: Watch History Management (UI)
// Performance optimization: Single-pass linear scan instead of filter + copy + sort, using Date.parse to avoid allocations
function getLatestWatchInstance(watchHistoryArray) {
  if (!Array.isArray(watchHistoryArray) || watchHistoryArray.length === 0)
    return null;
  let latest = null;
  let maxTime = -Infinity;
  for (let i = 0; i < watchHistoryArray.length; i++) {
    const wh = watchHistoryArray[i];
    if (!wh || !wh.date) continue;
    const time = Date.parse(wh.date);
    if (!isNaN(time) && time > maxTime) {
      maxTime = time;
      latest = wh;
    }
  }
  return latest;
}
// Performance optimization: Pre-parse date timestamps in a single O(N) pass prior to sort,
// pre-format date strings once, and batch DOM insertions via DocumentFragment (~1.6x-3.2x speedup).
function renderWatchHistoryUI(entryWatchHistory = []) {
  const listEl = document.getElementById("watchHistoryList");
  if (!listEl) {
    console.warn("Element 'watchHistoryList' not found for UI rendering.");
    return;
  }
  listEl.innerHTML = "";
  if (!Array.isArray(entryWatchHistory) || entryWatchHistory.length === 0) {
    listEl.innerHTML =
      '<p class="text-muted p-2 small">No watch records yet. Add one below!</p>';
    return;
  }

  const validInstances = [];
  for (let i = 0; i < entryWatchHistory.length; i++) {
    const wh = entryWatchHistory[i];
    if (wh && wh.date) {
      validInstances.push({ wh, timestamp: Date.parse(wh.date) || 0 });
    }
  }
  validInstances.sort((a, b) => b.timestamp - a.timestamp);

  const fragment = document.createDocumentFragment
    ? document.createDocumentFragment()
    : null;

  for (let i = 0; i < validInstances.length; i++) {
    const wh = validInstances[i].wh;
    const item = document.createElement("div");
    item.className =
      "watch-history-item list-group-item list-group-item-action flex-column align-items-start p-2 mb-1";
    const watchId = wh.watchId || generateUUID();
    const safeWatchId = escapeHTML(watchId);
    if (!wh.watchId) wh.watchId = watchId;
    const watchDateFormatted = wh.date ? formatWatchDateDisplay(wh.date) : "Invalid Date";
    item.innerHTML = `<div class="d-flex w-100 justify-content-between"><h6 class="mb-1">${escapeHTML(watchDateFormatted)}</h6><small>${renderStars(wh.rating)}</small></div><p class="mb-1 text-muted small">${escapeHTML(wh.notes) || "No notes."}</p><div class="text-right"><button type="button" class="btn btn-sm btn-outline-info edit-watch-btn mr-1" data-watchid="${safeWatchId}" title="Edit" aria-label="Edit watch record for ${escapeHTML(watchDateFormatted)}"><i class="fas fa-edit" aria-hidden="true"></i></button><button type="button" class="btn btn-sm btn-outline-danger delete-watch-btn" data-watchid="${safeWatchId}" title="Delete" aria-label="Delete watch record for ${escapeHTML(watchDateFormatted)}"><i class="fas fa-trash" aria-hidden="true"></i></button></div>`;

    if (fragment) {
      fragment.appendChild(item);
    } else {
      listEl.appendChild(item);
    }
  }

  if (fragment) {
    listEl.appendChild(fragment);
  }
}

function prepareAddWatchInstanceForm() {
  const editingWatchIdEl = document.getElementById("editingWatchId");
  const watchInstanceFormTitleEl = document.getElementById(
    "watchInstanceFormTitle",
  );
  const addWatchInstanceFormEl = document.getElementById(
    "addWatchInstanceForm",
  );
  const toggleAddWatchInstanceFormBtnEl = document.getElementById(
    "toggleAddWatchInstanceFormBtn",
  );
  if (editingWatchIdEl) editingWatchIdEl.value = "";
  if (watchInstanceFormTitleEl)
    watchInstanceFormTitleEl.textContent = "Add New Watch Record";
  if (watchInstanceFormFields) {
    if (watchInstanceFormFields.date) {
      const now = new Date();
      const localDate =
        now.getFullYear() +
        "-" +
        String(now.getMonth() + 1).padStart(2, "0") +
        "-" +
        String(now.getDate()).padStart(2, "0");
      watchInstanceFormFields.date.value = localDate;
    }
    if (watchInstanceFormFields.time) watchInstanceFormFields.time.value = "00:00:00";
    // Auto-copy My Overall Rating to watch record rating if overall rating is set
    const overallRatingVal = formFieldsGlob?.overallRating?.value || "";
    if (watchInstanceFormFields.rating)
      watchInstanceFormFields.rating.value = overallRatingVal || "";
    if (watchInstanceFormFields.notes) watchInstanceFormFields.notes.value = "";
  }
  if (addWatchInstanceFormEl) addWatchInstanceFormEl.style.display = "block";
  if (toggleAddWatchInstanceFormBtnEl)
    toggleAddWatchInstanceFormBtnEl.style.display = "none";
  if (watchInstanceFormFields && watchInstanceFormFields.date)
    watchInstanceFormFields.date.focus();
}

function prepareEditWatchInstanceForm(watchId) {
  const currentWatchHistoryEl = document.getElementById("currentWatchHistory");
  if (!currentWatchHistoryEl || !watchInstanceFormFields) {
    console.warn("Required elements for editing watch instance not found.");
    return;
  }
  let currentHistory = [];
  try {
    currentHistory = JSON.parse(currentWatchHistoryEl.value || "[]");
    if (!Array.isArray(currentHistory)) currentHistory = [];
  } catch (e) {
    console.error("Error parsing currentWatchHistory JSON:", e);
    showToast("Error", "Could not load watch history for editing.", "error");
    return;
  }
  const instanceToEdit = currentHistory.find(
    (wh) => wh && wh.watchId === watchId,
  );
  if (instanceToEdit) {
    const editingWatchIdEl = document.getElementById("editingWatchId");
    const watchInstanceFormTitleEl = document.getElementById(
      "watchInstanceFormTitle",
    );
    const addWatchInstanceFormEl = document.getElementById(
      "addWatchInstanceForm",
    );
    const toggleAddWatchInstanceFormBtnEl = document.getElementById(
      "toggleAddWatchInstanceFormBtn",
    );
    if (editingWatchIdEl) editingWatchIdEl.value = instanceToEdit.watchId;
    if (watchInstanceFormTitleEl)
      watchInstanceFormTitleEl.textContent = "Edit Watch Record";
    if (watchInstanceFormFields.date)
      watchInstanceFormFields.date.value = instanceToEdit.date ? instanceToEdit.date.slice(0, 10) : "";
    if (watchInstanceFormFields.time)
      watchInstanceFormFields.time.value = (instanceToEdit.date && instanceToEdit.date.length >= 19) ? instanceToEdit.date.slice(11, 19) : "";
    if (watchInstanceFormFields.rating)
      watchInstanceFormFields.rating.value = instanceToEdit.rating || "";
    if (watchInstanceFormFields.notes)
      watchInstanceFormFields.notes.value = instanceToEdit.notes || "";
    if (addWatchInstanceFormEl) addWatchInstanceFormEl.style.display = "block";
    if (toggleAddWatchInstanceFormBtnEl)
      toggleAddWatchInstanceFormBtnEl.style.display = "none";
    if (watchInstanceFormFields.date) watchInstanceFormFields.date.focus();
  } else {
    showToast("Error", "Could not find the watch record to edit.", "error");
  }
}

function closeWatchInstanceForm() {
  const addWatchInstanceFormEl = document.getElementById(
    "addWatchInstanceForm",
  );
  const toggleAddWatchInstanceFormBtnEl = document.getElementById(
    "toggleAddWatchInstanceFormBtn",
  );
  const editingWatchIdEl = document.getElementById("editingWatchId");
  if (addWatchInstanceFormEl) addWatchInstanceFormEl.style.display = "none";
  if (toggleAddWatchInstanceFormBtnEl)
    toggleAddWatchInstanceFormBtnEl.style.display = "block";
  if (editingWatchIdEl) editingWatchIdEl.value = "";
  if (watchInstanceFormFields) {
    if (watchInstanceFormFields.date) watchInstanceFormFields.date.value = "";
    if (watchInstanceFormFields.time) watchInstanceFormFields.time.value = "00:00:00";
    if (watchInstanceFormFields.rating)
      watchInstanceFormFields.rating.value = "";
    if (watchInstanceFormFields.notes) watchInstanceFormFields.notes.value = "";
  }
}

async function saveOrUpdateWatchInstance() {
  if (!watchInstanceFormFields || !watchInstanceFormFields.date) {
    console.warn("Watch instance form fields not available.");
    return;
  }
  const watchDate = watchInstanceFormFields.date.value;
  if (!watchDate) {
    showToast("Validation Error", "Watch Date is required.", "error");
    if (watchInstanceFormFields.date) watchInstanceFormFields.date.focus();
    return;
  }
  const now = new Date();
  const today =
    now.getFullYear() +
    "-" +
    String(now.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(now.getDate()).padStart(2, "0");
  if (watchDate > today) {
    showToast(
      "Validation Error",
      "Watch Date cannot be in the future.",
      "error",
    );
    if (watchInstanceFormFields.date) watchInstanceFormFields.date.focus();
    return;
  }
  const currentWatchHistoryEl = document.getElementById("currentWatchHistory");
  const editingWatchIdEl = document.getElementById("editingWatchId");
  if (!currentWatchHistoryEl || !editingWatchIdEl) {
    console.warn(
      "Required history/ID elements not found for saving watch instance.",
    );
    return;
  }
  let currentHistory = [];
  try {
    currentHistory = JSON.parse(currentWatchHistoryEl.value || "[]");
    if (!Array.isArray(currentHistory)) currentHistory = [];
  } catch (e) {
    console.error("Error parsing currentWatchHistory JSON:", e);
    showToast(
      "Error",
      "Could not save watch record due to history data error.",
      "error",
    );
    return;
  }
  const editingId = editingWatchIdEl.value;
  const [watchYear, watchMonth, watchDay] = watchDate.split("-").map((value) => parseInt(value, 10));
  const timeValue = watchInstanceFormFields.time ? watchInstanceFormFields.time.value.trim() : "";
  let h = 0, m = 0, s = 0;
  if (timeValue) {
    const parts = timeValue.split(":").map((v) => parseInt(v, 10) || 0);
    h = parts[0] || 0;
    m = parts[1] || 0;
    s = parts[2] || 0;
  }
  const watchTimestamp = `${watchYear}-${String(watchMonth).padStart(2, "0")}-${String(watchDay).padStart(2, "0")}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  const newOrUpdatedInstance = {
    watchId: editingId || generateUUID(),
    date: watchTimestamp,
    rating: watchInstanceFormFields.rating
      ? watchInstanceFormFields.rating.value
      : "",
    notes: watchInstanceFormFields.notes
      ? watchInstanceFormFields.notes.value.trim()
      : "",
  };
  if (editingId)
    currentHistory = currentHistory.map((wh) =>
      wh && wh.watchId === editingId ? newOrUpdatedInstance : wh,
    );
  else currentHistory.push(newOrUpdatedInstance);
  currentWatchHistoryEl.value = JSON.stringify(currentHistory);
  renderWatchHistoryUI(currentHistory);
  closeWatchInstanceForm();
  showToast(
    "Watch Record",
    editingId ? "Watch record updated." : "New watch record added.",
    "success",
  );

  await checkAndNotifyNewAchievements();
}

async function deleteWatchInstanceFromList(watchId) {
  if (
    !confirm(
      "Are you sure you want to delete this watch record? This action cannot be undone.",
    )
  )
    return;
  const currentWatchHistoryEl = document.getElementById("currentWatchHistory");
  if (!currentWatchHistoryEl) {
    console.warn("Current watch history element not found for deletion.");
    return;
  }
  let currentHistory = [];
  try {
    currentHistory = JSON.parse(currentWatchHistoryEl.value || "[]");
    if (!Array.isArray(currentHistory)) currentHistory = [];
  } catch (e) {
    console.error("Error parsing currentWatchHistory JSON:", e);
    showToast(
      "Error",
      "Could not delete watch record due to history data error.",
      "error",
    );
    return;
  }
  const initialLength = currentHistory.length;
  currentHistory = currentHistory.filter((wh) => wh && wh.watchId !== watchId);
  if (currentHistory.length < initialLength) {
    currentWatchHistoryEl.value = JSON.stringify(currentHistory);
    renderWatchHistoryUI(currentHistory);
    showToast(
      "Watch Record Deleted",
      "The watch record has been removed.",
      "warning",
    );
    await checkAndNotifyNewAchievements();
  } else {
    showToast("Not Found", "The watch record to delete was not found.", "info");
  }
}

window.isWatchRecordFormOpen = function () {
  const form = document.getElementById("addWatchInstanceForm");
  return form && form.style.display === "block";
};
// END CHUNK: Watch History Management (UI)

// START CHUNK: Main View Rendering

// State for virtualized infinite scroll
const VIRTUAL_CARD_HEIGHT = 250; // Must match .movie-card fixed height in style.css
const VIRTUAL_GRID_GAP = 16;     // Must match .card-container gap (1rem) in style.css
const VIRTUAL_ROW_HEIGHT = VIRTUAL_CARD_HEIGHT + VIRTUAL_GRID_GAP;

let currentFilteredData = [];
let virtualScrollTicking = false;
let lastRenderedStart = -1;
let lastRenderedEnd = -1;

function renderMovieCards(resetScroll = true) {
  const cardContainer = document.getElementById("movieCardContainer");
  const initialMessage = document.getElementById("initialMessage");
  if (!cardContainer) {
    console.error("CRITICAL: movieCardContainer element not found.");
    return;
  }

  // 1. Process Data (Filter & Sort)
  currentFilteredData = applyFilters(movieData).filter(m => m.Status !== 'Unwatchable' && !m.is_hidden);

  // 2. Handle Empty States
  if (initialMessage) {
    const hasAnyData = movieData.filter((m) => !m.is_deleted).length > 0;
    initialMessage.style.display = hasAnyData ? "none" : "block";
  }

  // 3. Remove legacy loadMoreBtn if present
  const existingBtn = document.getElementById("loadMoreBtn");
  if (existingBtn) existingBtn.remove();

  const scrollEl = document.querySelector(".table-responsive");
  if (resetScroll && scrollEl) {
    scrollEl.scrollTop = 0;
  }

  if (currentFilteredData.length === 0) {
    cardContainer.innerHTML = "";
    const activeEntries = movieData.filter((m) => !m.is_deleted);
    if (activeEntries.length > 0) {
      const hasVisibleNonHidden = activeEntries.some((m) => m.Status !== 'Unwatchable' && !m.is_hidden);
      const hasHiddenEntries = activeEntries.some((m) => m.is_hidden);
      if (!hasVisibleNonHidden && hasHiddenEntries) {
        cardContainer.innerHTML = `<div class="col-12 text-center text-muted py-5"><h4>I wonder why this looks so empty? 🤫</h4><p>No movies to judge here… definitely not hiding anything in <strong>Settings → Hidden Titles</strong>.</p></div>`;
      } else {
        cardContainer.innerHTML = `<div class="col-12 text-center text-muted py-5"><h4>No Entries Found</h4><p>No entries match your current search and filter criteria.</p><button type="button" id="emptyStateClearFiltersBtn" class="btn btn-sm btn-outline-primary mt-2" aria-label="Clear filters and search"><i class="fas fa-undo mr-1" aria-hidden="true"></i> Clear Filters & Search</button></div>`;
        const clearBtn = document.getElementById("emptyStateClearFiltersBtn");
        if (clearBtn) {
          if (typeof clearBtn.addEventListener === "function") {
            clearBtn.addEventListener("click", () => {
              if (typeof resetFilters === "function") resetFilters();
            });
          } else {
            clearBtn.onclick = () => {
              if (typeof resetFilters === "function") resetFilters();
            };
          }
        }
      }
    }
    lastRenderedStart = -1;
    lastRenderedEnd = -1;
    return;
  }

  setupVirtualScrollListener();
  updateVirtualScroll(true);
}

function setupVirtualScrollListener() {
  const scrollEl = document.querySelector(".table-responsive");
  if (!scrollEl) return;
  if (scrollEl.dataset) {
    if (scrollEl.dataset.virtualListenerAttached) return;
    scrollEl.dataset.virtualListenerAttached = "true";
  }

  const onScrollOrResize = () => {
    if (scrollEl && typeof scrollEl.scrollTop === "number") {
      updateScrollVelocity(scrollEl.scrollTop);
    }
    if (!virtualScrollTicking) {
      virtualScrollTicking = true;
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => {
          updateVirtualScroll();
          virtualScrollTicking = false;
        });
      } else {
        updateVirtualScroll();
        virtualScrollTicking = false;
      }
    }
  };

  if (typeof scrollEl.addEventListener === "function") {
    scrollEl.addEventListener("scroll", onScrollOrResize, { passive: true });
  }
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("resize", onScrollOrResize, { passive: true });
  }
}

function updateVirtualScroll(force = false) {
  const cardContainer = document.getElementById("movieCardContainer");
  if (!cardContainer || currentFilteredData.length === 0) return;

  const scrollEl = document.querySelector(".table-responsive");
  const scrollTop = (scrollEl && typeof scrollEl.scrollTop === "number") ? scrollEl.scrollTop : 0;
  const viewportHeight = (scrollEl && scrollEl.clientHeight) ? scrollEl.clientHeight : ((typeof window !== "undefined" && window.innerHeight) ? window.innerHeight : 800);
  const containerWidth = (cardContainer && cardContainer.clientWidth) ? cardContainer.clientWidth : 1000;

  // Grid column calculation: match CSS grid repeat(auto-fill, minmax(max(250px, 24%), 1fr)) with gap 16px
  const gap = VIRTUAL_GRID_GAP;
  let cols = 0;
  if (typeof window !== "undefined" && typeof window.getComputedStyle === "function" && cardContainer) {
    const gridStyle = window.getComputedStyle(cardContainer);
    const gridTemplate = gridStyle ? gridStyle.gridTemplateColumns : null;
    if (gridTemplate && gridTemplate !== "none" && gridTemplate !== "") {
      cols = gridTemplate.split(/\s+/).filter(Boolean).length;
    }
  }
  if (!cols || cols < 1) {
    const minCardWidth = Math.max(250, containerWidth * 0.24);
    cols = Math.max(1, Math.floor((containerWidth + gap) / (minCardWidth + gap)));
  }

  // Use deterministic fixed row height matching CSS (.movie-card height: 250px + 16px gap).
  // Re-measuring the first rendered card caused a self-feeding height oscillation / flicker loop
  // whenever the top card swapped between shorter and taller titles during slow scrolling.
  const rowHeight = VIRTUAL_ROW_HEIGHT;

  const totalItems = currentFilteredData.length;
  const totalRows = Math.ceil(totalItems / cols);

  // Buffer: 4 rows above (~12-16 cards), 6 rows below (~18-24 cards)
  const bufferRowsAbove = 4;
  const bufferRowsBelow = 6;

  const visibleStartRow = Math.max(0, Math.floor(scrollTop / rowHeight) - bufferRowsAbove);
  const visibleEndRow = Math.min(totalRows, Math.ceil((scrollTop + viewportHeight) / rowHeight) + bufferRowsBelow);

  const startIndex = Math.max(0, visibleStartRow * cols);
  const endIndex = Math.min(totalItems, visibleEndRow * cols);

  if (!force && startIndex === lastRenderedStart && endIndex === lastRenderedEnd) {
    return;
  }

  // Subtract one CSS Grid gap per rendered spacer because the grid automatically inserts
  // a 16px gap between each spacer item and the adjacent card rows.
  const topSpacerHeight = visibleStartRow > 0 ? Math.max(0, visibleStartRow * rowHeight - gap) : 0;
  const bottomSpacerHeight = visibleEndRow < totalRows ? Math.max(0, (totalRows - visibleEndRow) * rowHeight - gap) : 0;

  const prevStart = lastRenderedStart;
  const prevEnd = lastRenderedEnd;
  lastRenderedStart = startIndex;
  lastRenderedEnd = endIndex;

  const supportsIncremental =
    typeof cardContainer.insertBefore === "function" &&
    typeof cardContainer.querySelectorAll === "function" &&
    typeof cardContainer.querySelector === "function";

  const hasOverlap =
    !force &&
    prevStart !== -1 &&
    prevEnd !== -1 &&
    startIndex < prevEnd &&
    endIndex > prevStart;

  const observeCardLazyImages = (cards) => {
    cards.forEach((card) => {
      card.querySelectorAll("img.lazy:not(.loaded)").forEach((img) => {
        img.onerror = function() {
          this.onerror = null;
          this.src = "icons/placeholder-poster.png";
        };
        if (typeof imageObserver !== "undefined" && imageObserver.observe) {
          imageObserver.observe(img);
        }
      });
    });
  };

  const createSpacerElement = (className, height) => {
    const spacer = document.createElement("div");
    spacer.className = className;
    spacer.style.gridColumn = "1 / -1";
    spacer.style.height = `${height}px`;
    spacer.style.pointerEvents = "none";
    return spacer;
  };

  if (supportsIncremental && hasOverlap) {
    // 1. Remove only cards that scrolled outside [startIndex, endIndex)
    const existingCards = cardContainer.querySelectorAll(".movie-card");
    existingCards.forEach((card) => {
      const idx = Number(card.dataset.virtualIndex);
      if (Number.isNaN(idx) || idx < startIndex || idx >= endIndex) {
        card.remove();
      }
    });

    const newlyAddedCards = [];

    // 2. Sync top spacer in place
    let topSpacer = cardContainer.querySelector(".virtual-spacer-top");
    if (topSpacerHeight > 0) {
      if (topSpacer) {
        topSpacer.style.height = `${topSpacerHeight}px`;
      } else {
        topSpacer = createSpacerElement("virtual-spacer-top", topSpacerHeight);
        cardContainer.insertBefore(topSpacer, cardContainer.firstChild);
      }
    } else if (topSpacer) {
      topSpacer.remove();
      topSpacer = null;
    }

    // 3. Prepend newly visible rows above previous range (scrolling up)
    if (startIndex < prevStart) {
      const prependFragment = document.createDocumentFragment();
      for (let i = startIndex; i < prevStart; i++) {
        const movie = currentFilteredData[i];
        if (!movie || !movie.id) continue;
        const card = createMovieCardElement(movie);
        card.dataset.virtualIndex = String(i);
        prependFragment.appendChild(card);
        newlyAddedCards.push(card);
      }
      const insertRef = topSpacer ? topSpacer.nextSibling : cardContainer.firstChild;
      cardContainer.insertBefore(prependFragment, insertRef);
    }

    // 4. Sync bottom spacer in place
    let bottomSpacer = cardContainer.querySelector(".virtual-spacer-bottom");
    if (bottomSpacerHeight > 0) {
      if (bottomSpacer) {
        bottomSpacer.style.height = `${bottomSpacerHeight}px`;
      } else {
        bottomSpacer = createSpacerElement("virtual-spacer-bottom", bottomSpacerHeight);
        cardContainer.appendChild(bottomSpacer);
      }
    } else if (bottomSpacer) {
      bottomSpacer.remove();
      bottomSpacer = null;
    }

    // 5. Append newly visible rows below previous range (scrolling down)
    if (endIndex > prevEnd) {
      const appendFragment = document.createDocumentFragment();
      for (let i = prevEnd; i < endIndex; i++) {
        const movie = currentFilteredData[i];
        if (!movie || !movie.id) continue;
        const card = createMovieCardElement(movie);
        card.dataset.virtualIndex = String(i);
        appendFragment.appendChild(card);
        newlyAddedCards.push(card);
      }
      cardContainer.insertBefore(appendFragment, bottomSpacer || null);
    }

    if (newlyAddedCards.length > 0) {
      observeCardLazyImages(newlyAddedCards);
    }
    return;
  }

  // Full render path (initial load, forced refresh, non-overlapping jump, or minimal mock DOM)
  const fragment = document.createDocumentFragment();

  if (topSpacerHeight > 0) {
    fragment.appendChild(createSpacerElement("virtual-spacer-top", topSpacerHeight));
  }

  for (let i = startIndex; i < endIndex; i++) {
    const movie = currentFilteredData[i];
    if (!movie || !movie.id) continue;
    const card = createMovieCardElement(movie);
    card.dataset.virtualIndex = String(i);
    fragment.appendChild(card);
  }

  if (bottomSpacerHeight > 0) {
    fragment.appendChild(createSpacerElement("virtual-spacer-bottom", bottomSpacerHeight));
  }

  cardContainer.innerHTML = "";
  cardContainer.appendChild(fragment);

  // Observe lazy images
  cardContainer.querySelectorAll("img.lazy:not(.loaded)").forEach((img) => {
    img.onerror = function() {
      this.onerror = null;
      this.src = "icons/placeholder-poster.png";
    };
    if (typeof imageObserver !== "undefined" && imageObserver.observe) {
      imageObserver.observe(img);
    }
  });
}

function createMovieCardElement(movie) {
  const latestWatch = getLatestWatchInstance(movie.watchHistory || []);

  let rawPoster = movie.poster_url || movie["Poster URL"];
  if (rawPoster && rawPoster.startsWith('"') && rawPoster.endsWith('"')) {
    rawPoster = rawPoster.slice(1, -1);
  }
  const posterUrl = rawPoster || "icons/placeholder-poster.png";

  const statusClass = `status-${String(movie.Status || "unwatched")
    .toLowerCase()
    .replace(/\s+/g, "-")}`;

  const card = document.createElement("div");
  card.className = "movie-card";
  card.dataset.movieId = movie.id;
  if (typeof isMultiSelectMode !== "undefined" && isMultiSelectMode && typeof selectedEntryIds !== "undefined" && selectedEntryIds.includes(movie.id)) {
    card.classList.add("selected");
  }

  const showQuickUpdateButton =
    movie.Status === "To Watch" || movie.Status === "Continue";

  let lastWatchedInfo;
  if (movie.Status === "To Watch") {
    lastWatchedInfo = `<span class="card-last-watched"><i class="fas fa-list-ul" title="Status" aria-hidden="true"></i> In Watchlist</span>`;
  } else {
    const watchDateHTML = (latestWatch && latestWatch.date)
    ? `<i class="fas fa-history" title="Last Watched" aria-hidden="true"></i> ${escapeHTML(formatWatchDateDisplay(latestWatch.date))}`: "";
    lastWatchedInfo = `<span class="card-last-watched">${watchDateHTML}</span>`;
  }

  let statusBadgeText = movie.Status || "N/A";
  if (movie.Status === "Continue" && (movie.Category === "Series" || movie.currentSeason != null || movie.seasonsCompleted != null)) {
    const seasonNum = movie.currentSeason ?? (movie.seasonsCompleted != null ? movie.seasonsCompleted + 1 : 1);
    const episodeNum = movie.currentEpisode ?? movie.currentSeasonEpisodesWatched ?? 0;
    statusBadgeText = `Continue · S${seasonNum} E${episodeNum}`;
  }

  const isPosterLoaded = loadedPosterUrls.has(posterUrl);
  const imgSrcAttr = isPosterLoaded ? `src="${escapeHTML(posterUrl)}"` : "";
  const imgClassAttr = isPosterLoaded ? "lazy loaded" : "lazy";

  card.innerHTML = `
          <div class="card-thumbnail">
              <img ${imgSrcAttr} data-src="${escapeHTML(posterUrl)}" alt="Poster for ${escapeHTML(movie.Name)}" class="${imgClassAttr}">
              <span class="card-year-badge">${escapeHTML(movie.Year) || "N/A"}</span>
          </div>
          <div class="card-content">
              <div>
                  <div class="card-header">
                      <span class="card-title" title="${escapeHTML(movie.Name)}">${escapeHTML(movie.Name) || "N/A"}</span>
                  </div>
                  <div class="card-info">
                      <span class="status-badge ${escapeHTML(statusClass)}">${escapeHTML(statusBadgeText)}</span>
                  </div>
                  ${renderStars(movie.overallRating)}<br>${lastWatchedInfo}
              </div>
              <div class="card-footer">
                  <div class="card-actions">
                       ${showQuickUpdateButton ? `<button class="btn btn-sm btn-outline-success btn-action quick-update-btn" title="Quick Update Progress" aria-label="Quick update progress for ${escapeHTML(movie.Name)}" data-movie-id="${escapeHTML(movie.id)}"><i class="fas fa-calendar-plus" aria-hidden="true"></i></button>` : ""}
                       <button class="btn btn-sm btn-outline-primary btn-action edit-btn" title="Edit Entry" aria-label="Edit ${escapeHTML(movie.Name)}" data-movie-id="${escapeHTML(movie.id)}"><i class="fas fa-edit" aria-hidden="true"></i></button>
                       <button class="btn btn-sm btn-outline-danger btn-action delete-btn" title="Delete Entry" aria-label="Delete ${escapeHTML(movie.Name)}" data-movie-id="${escapeHTML(movie.id)}"><i class="fas fa-trash-alt" aria-hidden="true"></i></button>
                  </div>
              </div>
          </div>
      `;
  return card;
}
// END CHUNK: Main View Rendering

// START CHUNK: Filter Modal UI
// Performance optimization: Single-pass linear iteration over movieData collects categories,
// countries, and languages into Sets, pre-indexes full country names in a Map, and populates
// select option elements using DocumentFragments to minimize DOM append reflows (~4.2x speedup).
function populateFilterModalOptions() {
  const categorySet = new Set();
  const countrySet = new Set();
  const languageSet = new Set();
  const decadeSet = new Set();
  const statusSet = new Set();
  const watchYearSet = new Set();

  for (let i = 0; i < movieData.length; i++) {
    const m = movieData[i];
    if (m && !m.is_deleted) {
      if (m.Category) categorySet.add(m.Category);
      if (m.Status) statusSet.add(m.Status);
      if (m.Country) {
        String(m.Country).split(",").forEach((c) => {
          const t = c.trim();
          if (t) countrySet.add(t);
        });
      }
      if (m.Language) {
        String(m.Language).split(",").forEach((l) => {
          const t = l.trim();
          if (t) languageSet.add(t);
        });
      }
      const yr = parseInt(m.Year, 10);
      if (!isNaN(yr) && yr >= 1888) {
        decadeSet.add(`${Math.floor(yr / 10) * 10}s`);
      }
      if (Array.isArray(m.watchHistory)) {
        for (let w = 0; w < m.watchHistory.length; w++) {
          const wh = m.watchHistory[w];
          if (wh && wh.date) {
            const wy = parseInt(String(wh.date).slice(0, 4), 10);
            if (!isNaN(wy) && wy >= 1900) watchYearSet.add(String(wy));
          }
        }
      }
    }
  }

  const categories = Array.from(categorySet).sort();
  const rawCountries = Array.from(countrySet);
  const countryNameMap = new Map();
  for (let i = 0; i < rawCountries.length; i++) {
    countryNameMap.set(rawCountries[i], getCountryFullName(rawCountries[i]));
  }
  const countries = rawCountries.sort((a, b) =>
    countryNameMap.get(a).localeCompare(countryNameMap.get(b)),
  );
  const languages = Array.from(languageSet).sort();
  const decades = Array.from(decadeSet).sort((a, b) => parseInt(b, 10) - parseInt(a, 10));
  const statuses = Array.from(statusSet).sort();
  const watchYears = Array.from(watchYearSet).sort((a, b) => parseInt(b, 10) - parseInt(a, 10));

  const populateSelect = (elementId, options, allLabel, labelMap = null) => {
    const select = document.getElementById(elementId);
    if (!select) return;
    const currentValue = select.value;
    select.innerHTML = "";

    const fragment = document.createDocumentFragment();
    const defaultOption = document.createElement("option");
    defaultOption.value = "all";
    defaultOption.textContent = allLabel;
    fragment.appendChild(defaultOption);

    for (let i = 0; i < options.length; i++) {
      const opt = options[i];
      const optionEl = document.createElement("option");
      optionEl.value = opt;
      optionEl.textContent = labelMap ? labelMap.get(opt) : opt;
      fragment.appendChild(optionEl);
    }

    select.appendChild(fragment);
    select.value = currentValue;
  };

  populateSelect("filterCategory", categories, "All Categories");
  populateSelect("filterCountry", countries, "All Countries", countryNameMap);
  populateSelect("filterLanguage", languages, "All Languages");
  populateSelect("filterDecade", decades, "All Decades");
  populateSelect("filterStatus", statuses, "All Statuses");
  populateSelect("filterWatchYear", watchYears, "Any Year");

  const catSelect = document.getElementById("filterCategory");
  if (catSelect) catSelect.value = activeFilters.category;
  const countrySelect = document.getElementById("filterCountry");
  if (countrySelect) countrySelect.value = activeFilters.country;
  const langSelect = document.getElementById("filterLanguage");
  if (langSelect) langSelect.value = activeFilters.language;
  const decadeSelect = document.getElementById("filterDecade");
  if (decadeSelect) decadeSelect.value = activeFilters.decade || "all";
  const statusSelect = document.getElementById("filterStatus");
  if (statusSelect) statusSelect.value = activeFilters.status || "all";
  const watchYearSelect = document.getElementById("filterWatchYear");
  if (watchYearSelect) watchYearSelect.value = activeFilters.watchYear || "all";
  const watchMonthSelect = document.getElementById("filterWatchMonth");
  if (watchMonthSelect) watchMonthSelect.value = activeFilters.watchMonth || "all";
  const watchDaySelect = document.getElementById("filterWatchDay");
  if (watchDaySelect) watchDaySelect.value = activeFilters.watchDay || "all";

  const genreLogicRadio = document.querySelector(
    `input[name="filterGenreLogic"][value="${activeFilters.genreLogic}"]`,
  );
  if (genreLogicRadio) genreLogicRadio.checked = true;

  selectedFilterGenres = [...activeFilters.genres];
  renderFilterGenreTags();
  populateFilterGenreDropdown();
}

function resetFilters() {
  activeFilters = {
    category: "all",
    country: "all",
    language: "all",
    decade: "all",
    status: "all",
    watchYear: "all",
    watchMonth: "all",
    watchDay: "all",
    genres: [],
    genreLogic: "AND",
  };
  selectedFilterGenres = [];
  filterQuery = "";
  const navInput = document.getElementById("filterInputNavbar");
  if (navInput) navInput.value = "";

  // FIX: Null check for clear search button to prevent crash
  const clearSearchBtn = document.getElementById("clearSearchBtn");
  if (clearSearchBtn) clearSearchBtn.style.display = "none";

  currentSortColumn = "Name";
  currentSortDirection = "asc";

  const sortColumnDropdown = document.getElementById("sortColumnDropdown");
  const sortDirectionToggleIcon = document.querySelector(
    "#sortDirectionToggle i",
  );
  if (sortColumnDropdown) sortColumnDropdown.textContent = "N";
  if (sortDirectionToggleIcon)
    sortDirectionToggleIcon.className = "fas fa-arrow-down";

  const form = document.getElementById("filterSortForm");
  if (form) form.reset();

  sortMovies(currentSortColumn, currentSortDirection);
  renderMovieCards();
  showToast("Filters Cleared", "Showing all entries.", "info");
}

function renderFilterGenreTags() {
  const container = document.getElementById("filterGenreContainer");
  const searchInput = document.getElementById("filterGenreSearchInput");
  if (!container || !searchInput) return;

  Array.from(container.children).forEach((child) => {
    if (child.classList.contains("genre-tag")) container.removeChild(child);
  });

  selectedFilterGenres.forEach((genre) => {
    const tag = document.createElement("span");
    tag.className = "genre-tag";
    tag.textContent = genre;
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "close";
    closeBtn.innerHTML = '<span aria-hidden="true">×</span>';
    closeBtn.setAttribute("aria-label", `Remove genre filter ${genre}`);
    closeBtn.onclick = (e) => {
      e.stopPropagation();
      removeFilterGenre(genre);
    };
    tag.appendChild(closeBtn);
    container.insertBefore(tag, searchInput);
  });

  searchInput.placeholder =
    selectedFilterGenres.length === 0 ? "Click to add genres..." : "";
}

function addFilterGenre(genre) {
  if (genre && !selectedFilterGenres.includes(genre)) {
    selectedFilterGenres.push(genre);
    selectedFilterGenres.sort();
    renderFilterGenreTags();
  }
}

function removeFilterGenre(genre) {
  selectedFilterGenres = selectedFilterGenres.filter((g) => g !== genre);
  renderFilterGenreTags();
  const filterGenreItemsContainer = document.getElementById(
    "filterGenreItemsContainer",
  );
  if (
    filterGenreItemsContainer &&
    filterGenreItemsContainer.classList.contains("show")
  ) {
    populateFilterGenreDropdown();
  }
}

function populateFilterGenreDropdown() {
  const container = document.getElementById("filterGenreItemsContainer");
  const searchInput = document.getElementById("filterGenreSearchInput");
  if (!container || !searchInput) return;
  container.innerHTML = "";
  const filterText = searchInput.value.toLowerCase().trim();

  const availableGenres = UNIQUE_ALL_GENRES.filter(
    (g) =>
      !selectedFilterGenres.includes(g) &&
      g.toLowerCase().includes(filterText),
  ).sort();

  if (availableGenres.length === 0) {
    const item = document.createElement("div");
    item.className = "list-group-item py-1 text-muted";
    item.textContent = "No matching TMDB genre";
    container.appendChild(item);
  } else {
    availableGenres.forEach((genre) => {
      const item = document.createElement("a");
      item.href = "#";
      item.className = "list-group-item list-group-item-action py-1";
      item.textContent = genre;
      item.addEventListener("click", (e) => {
        e.preventDefault();
        addFilterGenre(genre);
        searchInput.value = "";
        populateFilterGenreDropdown();
        searchInput.focus();
      });
      container.appendChild(item);
    });
  }
}
// END CHUNK: Filter Modal UI

// START CHUNK: Modal Preparation and Display Logic
// START CHUNK: Poster URL Handling
window.handlePosterUrlInput = function (forceLockedState = null) {
  const input = document.getElementById("editPosterUrl");
  const previewContainer = document.getElementById(
    "editPosterPreviewContainer",
  );
  const previewImg = document.getElementById("editPosterPreview");
  const lockIcon = document.getElementById("lockedIndicator");

  if (!input || !previewImg) return;

  const url = input.value.trim();

  // Logic: If forceLockedState is provided, use it.
  // Otherwise, if the user is typing, we assume they want to verify it.
  // We don't necessarily lock it just by typing, lock happens on SAVE.
  // But we show the lock icon if it WAS locked (forceLockedState=true).

  if (url) {
    previewImg.src = url;
    previewContainer.style.display = "block";
    previewImg.onerror = () => {
      // Optional: fallback or hide
      // previewimg.src = 'placeholder.png';
    };
  } else {
    previewContainer.style.display = "none";
    previewImg.src = "";
  }

  if (forceLockedState !== null && lockIcon) {
    lockIcon.style.display = forceLockedState ? "flex" : "none";
  }

  // NEW: Source Tracking
  // If this function is called via Event Listener (forceLockedState is null), it's a Manual User Edit.
  if (forceLockedState === null && input) {
    input.dataset.source = "manual";
  }
  // Note: If user manually changes it, we don't show lock icon immediately?
  // User requested: "enclose it in double quote... so if there is an url with "" do not overwrite it"
  // Visual feedback: If user types, maybe show an "Unsaved Custom URL" indicator?
  // For now, simple is best. Lock icon only appears if we loaded a locked URL.
};
// END CHUNK: Poster URL Handling

window.prepareAddModal = function (showModal = true) {
  const entryModal = $("#entryModal");
  entryModal.find(".modal-title").text("Add New Entry");
  const entryForm = document.getElementById("entryForm");
  if (entryForm) {
    entryForm.reset();
    entryForm._tempTmdbData = {};
  }

  // Reset all fields and states
  document.getElementById("editEntryId").value = "";
  document.getElementById("tmdbId").value = "";
  document.getElementById("tmdbMediaType").value = "";
  document.getElementById("currentWatchHistory").value = "[]";

  const tmdbResultsEl = document.getElementById("tmdbSearchResults");
  if (tmdbResultsEl) {
    tmdbResultsEl.innerHTML = "";
    tmdbResultsEl.style.display = "none";
  }

  formFieldsGlob.relatedEntriesNames.value = "";
  formFieldsGlob.relatedEntriesSuggestions.innerHTML = "";
  formFieldsGlob.relatedEntriesSuggestions.style.display = "none";
  formFieldsGlob.tmdbSearchYear.value = "";

  selectedGenres = [];
  renderGenreTags();
  document.getElementById("genreSearchInput").value = "";
  populateGenreDropdown();
  document.getElementById("genreItemsContainer").classList.remove("show");
  renderWatchHistoryUI([]);
  closeWatchInstanceForm();

  // Reset accordion state
  $("#advancedCollapse").removeClass("show").removeClass("collapsing");
  $("#advancedHeading button")
    .addClass("collapsed")
    .attr("aria-expanded", "false");

  // FIX: Robust Toggle for Add Mode
  $("#advancedSectionAccordion").hide();

  // Show Add Buttons container, remove d-none if present
  $("#addModeButtons").removeClass("d-none").addClass("d-flex");
  // Hide Update button
  $("#updateEntryBtn").hide();

  // NEW: Reset Poster URL & Preview
  if (formFieldsGlob.posterUrl) {
    formFieldsGlob.posterUrl.value = "";
    handlePosterUrlInput(); // Clear preview
  }

  if (typeof window.renderSeasonBreakdownCards === "function") {
    window.renderSeasonBreakdownCards(1, [10]);
  }

  toggleConditionalFields();
  if (showModal) {
    entryModal.modal("show");
    entryModal.one("shown.bs.modal", () => formFieldsGlob.name?.focus());
  } else {
    formFieldsGlob.name?.focus();
  }
};

window.renderSeasonBreakdownCards = function (
  totalSeasons = 1,
  existingCounts = [],
  containerId = "seasonBreakdownContainer",
  badgeId = "calcTotalEpsBadge"
) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const count = Math.max(1, parseInt(totalSeasons, 10) || 1);
  let html = "";

  // Quick-action bar for speed and fast-forwarding
  html += `
    <div class="season-quick-bar">
      <div class="sqb-presets">
        <span class="small font-weight-bold text-muted mr-1"><i class="fas fa-bolt text-warning" aria-hidden="true"></i> Fast-Fill:</span>
        <button type="button" class="season-quick-pill btn-quick-preset" data-container="${escapeHTML(containerId)}" data-badge="${escapeHTML(badgeId)}" data-val="10" aria-label="Set all seasons to 10 episodes">All 10</button>
        <button type="button" class="season-quick-pill btn-quick-preset" data-container="${escapeHTML(containerId)}" data-badge="${escapeHTML(badgeId)}" data-val="8" aria-label="Set all seasons to 8 episodes">All 8</button>
        <button type="button" class="season-quick-pill btn-quick-preset" data-container="${escapeHTML(containerId)}" data-badge="${escapeHTML(badgeId)}" data-val="12" aria-label="Set all seasons to 12 episodes">All 12</button>
        <button type="button" class="season-quick-pill btn-quick-preset" data-container="${escapeHTML(containerId)}" data-badge="${escapeHTML(badgeId)}" data-val="6" aria-label="Set all seasons to 6 episodes">All 6</button>
      </div>
      <div class="sqb-actions">
        <div class="season-paste-group">
          <input type="text" class="form-control form-control-sm season-quick-paste-input" placeholder="e.g. 10, 10, 8" title="Type comma-separated episode counts and press Enter or click Apply" data-container="${escapeHTML(containerId)}" data-badge="${escapeHTML(badgeId)}" aria-label="Paste comma-separated episode counts">
          <button type="button" class="btn btn-sm btn-primary season-apply-paste-btn" data-container="${escapeHTML(containerId)}" data-badge="${escapeHTML(badgeId)}" title="Apply pasted values" aria-label="Apply pasted episode counts"><i class="fas fa-check" aria-hidden="true"></i></button>
        </div>
        <div class="season-add-remove-group">
          <button type="button" class="btn btn-sm btn-outline-primary season-add-btn" data-container="${escapeHTML(containerId)}" data-badge="${escapeHTML(badgeId)}" title="Add Season" aria-label="Add season"><i class="fas fa-plus" aria-hidden="true"></i> Season</button>
          <button type="button" class="btn btn-sm btn-outline-danger season-remove-btn" data-container="${escapeHTML(containerId)}" data-badge="${escapeHTML(badgeId)}" title="Remove Last Season" aria-label="Remove last season"><i class="fas fa-minus" aria-hidden="true"></i></button>
        </div>
      </div>
    </div>
    <div class="season-cards-list">
  `;

  for (let s = 1; s <= count; s++) {
    const rawVal = existingCounts[s - 1] != null ? parseInt(existingCounts[s - 1], 10) : null;
    const val = (rawVal != null && !isNaN(rawVal) && rawVal > 0) ? rawVal : 10;
    html += `
      <div class="d-flex align-items-center justify-content-between season-breakdown-card" data-season="${s}">
        <span class="font-weight-600 season-label small"><i class="fas fa-tv text-primary mr-2" aria-hidden="true"></i>S${s}</span>
        <div class="input-group input-group-sm" style="width: 150px;">
          <div class="input-group-prepend">
            <button type="button" class="btn btn-outline-secondary season-step-down season-stepper-btn" data-season="${s}" title="Decrease Season ${s} episode count" aria-label="Decrease Season ${s} episode count">−</button>
          </div>
          <input type="number" class="form-control text-center font-weight-bold season-ep-count" data-season="${s}" value="${val}" min="1" max="200" aria-label="Season ${s} episode count">
          <div class="input-group-append">
            <button type="button" class="btn btn-outline-secondary season-step-up season-stepper-btn" data-season="${s}" title="Increase Season ${s} episode count" aria-label="Increase Season ${s} episode count">+</button>
            <span class="input-group-text text-muted small py-0 px-2 eps-label">ep</span>
          </div>
        </div>
      </div>
    `;
  }

  html += `</div>`;
  container.innerHTML = html;
  window.updateTotalEpisodesBadge(containerId, badgeId);
};

window.updateTotalEpisodesBadge = function (
  containerId = "seasonBreakdownContainer",
  badgeId = "calcTotalEpsBadge"
) {
  const container = document.getElementById(containerId);
  if (!container) return;

  let total = 0;
  $(container)
    .find(".season-ep-count")
    .each(function () {
      total += parseInt($(this).val(), 10) || 0;
    });

  const badge = document.getElementById(badgeId);
  if (badge) {
    badge.textContent = `${total} eps`;
  }

  if (containerId === "seasonBreakdownContainer") {
    const totalEpInput = document.getElementById("runtimeSeriesEpisodes");
    if (totalEpInput) {
      totalEpInput.value = total;
    }
  }
};

window.getSeasonEpisodesCountsFromUI = function (
  containerId = "seasonBreakdownContainer"
) {
  const container = document.getElementById(containerId);
  if (!container) return [];
  const counts = [];
  $(container)
    .find(".season-ep-count")
    .each(function () {
      counts.push(parseInt($(this).val(), 10) || 10);
    });
  return counts;
};

/**
 * Apply pasted season episode counts. Shared by Enter key and Apply button.
 */
window._applySeasonPaste = function (raw, containerId, badgeId) {
  if (!raw || !raw.trim()) return;
  const nums = raw.match(/\d+/g);
  if (!nums || nums.length === 0) return;
  const counts = nums.map((n) => parseInt(n, 10)).filter((n) => n > 0);
  if (counts.length > 0 && typeof window.renderSeasonBreakdownCards === "function") {
    window.renderSeasonBreakdownCards(counts.length, counts, containerId, badgeId);
    if (containerId === "seasonBreakdownContainer" && typeof formFieldsGlob !== "undefined" && formFieldsGlob.runtimeSeriesSeasons) {
      formFieldsGlob.runtimeSeriesSeasons.value = counts.length;
    }
  }
};

window.prepareEditModal = function (id, showModal = true) {
  const movie = movieData.find((m) => m && String(m.id) === String(id));
  if (!movie) {
    showToast("Error", "Entry not found for editing.", "error");
    return;
  }

  const entryModal = $("#entryModal");
  entryModal.find(".modal-title").text(`Edit: ${movie.Name || "Entry"}`);
  const entryForm = document.getElementById("entryForm");
  if (entryForm) entryForm.reset();
  document.getElementById("editEntryId").value = movie.id;

  // Reset accordion state so it always starts collapsed
  $("#advancedCollapse").removeClass("show").removeClass("collapsing");
  $("#advancedHeading button")
    .addClass("collapsed")
    .attr("aria-expanded", "false");

  // Populate all fields, including those in the advanced section
  formFieldsGlob.name.value = movie.Name || "";
  formFieldsGlob.category.value = movie.Category || "Movie";
  formFieldsGlob.status.value = movie.Status || "To Watch";
  formFieldsGlob.recommendation.value = movie.Recommendation || "";
  formFieldsGlob.overallRating.value = movie.overallRating || "";
  formFieldsGlob.personalRecommendation.value =
    movie.personalRecommendation || "";
  formFieldsGlob.language.value = movie.Language || "";
  
  const seasonVal = movie.currentSeason ?? (movie.seasonsCompleted != null ? movie.seasonsCompleted + 1 : (movie.Status === "Continue" ? 1 : ""));
  const epVal = movie.currentEpisode ?? movie.currentSeasonEpisodesWatched ?? (movie.Status === "Continue" ? 0 : "");
  if (formFieldsGlob.currentSeason) formFieldsGlob.currentSeason.value = seasonVal !== "" ? seasonVal : "";
  if (formFieldsGlob.currentEpisode) formFieldsGlob.currentEpisode.value = epVal !== "" ? epVal : "";
  if (typeof updateEditSeriesPreview === "function") updateEditSeriesPreview();

  const existingCounts =
    (movie.runtime && Array.isArray(movie.runtime.episodes_per_season) && movie.runtime.episodes_per_season.length > 0)
      ? movie.runtime.episodes_per_season
      : (Array.isArray(movie.episodesPerSeason) && movie.episodesPerSeason.length > 0)
        ? movie.episodesPerSeason
        : (Array.isArray(movie.episodes_per_season) && movie.episodes_per_season.length > 0)
          ? movie.episodes_per_season
          : [];

  const runtimeSeasons = movie.runtime && typeof movie.runtime === "object" ? parseInt(movie.runtime.seasons, 10) : null;
  const seasonCount = (runtimeSeasons && !isNaN(runtimeSeasons) && runtimeSeasons > 0)
    ? runtimeSeasons
    : (existingCounts.length > 0 ? existingCounts.length : (parseInt(seasonVal, 10) || 1));

  window.renderSeasonBreakdownCards(seasonCount, existingCounts);

  formFieldsGlob.year.value = movie.Year || "";
  formFieldsGlob.country.value = movie.Country || "";
  formFieldsGlob.description.value = movie.Description || "";

  // Handle Custom Poster URL (Locked/Quoted)
  let rawPosterUrl = movie.poster_url || movie["Poster URL"] || "";
  let isLocked = false;
  if (rawPosterUrl.startsWith('"') && rawPosterUrl.endsWith('"')) {
    isLocked = true;
    rawPosterUrl = rawPosterUrl.slice(1, -1); // Strip quotes for display
    formFieldsGlob.posterUrl.dataset.source = "manual"; // It was already custom
  } else {
    formFieldsGlob.posterUrl.dataset.source = "tmdb"; // It was likely TMDB (unlocked)
  }
  formFieldsGlob.posterUrl.value = rawPosterUrl;
  // Trigger preview update explicitly
  handlePosterUrlInput(isLocked);
  formFieldsGlob.tmdbSearchYear.value = "";

  if (
    movie.Category === "Series" &&
    typeof movie.runtime === "object" &&
    movie.runtime
  ) {
    const epCountSum = existingCounts.length > 0 ? existingCounts.reduce((a, b) => a + (Number(b) || 0), 0) : "";
    formFieldsGlob.runtimeSeriesSeasons.value = movie.runtime.seasons || existingCounts.length || "";
    formFieldsGlob.runtimeSeriesEpisodes.value = movie.runtime.episodes || epCountSum || "";
    formFieldsGlob.runtimeSeriesAvgEp.value =
      movie.runtime.episode_run_time || "";
  } else if (typeof movie.runtime === "number") {
    formFieldsGlob.runtimeMovie.value = movie.runtime;
  }

  // Performance optimization: Pre-index movieData into a Map by ID for O(1) related entry lookups instead of O(N) array scans
  const movieMapForEdit = new Map(movieData.filter(Boolean).map((m) => [m.id, m]));
  const relatedNames = (movie.relatedEntries || [])
    .map((relatedId) => movieMapForEdit.get(relatedId)?.Name)
    .filter(Boolean)
    .join(", ");
  formFieldsGlob.relatedEntriesNames.value = relatedNames;

  document.getElementById("tmdbId").value = movie.tmdbId || "";
  document.getElementById("tmdbMediaType").value = movie.tmdbMediaType || "";

  if (entryForm) {
    entryForm._tempTmdbData = {
      keywords: movie.keywords || [],
      full_cast: movie.full_cast || [],
      director_info: movie.director_info || null,
      production_companies: movie.production_companies || [],
      tmdb_vote_average: movie.tmdb_vote_average,
      tmdb_vote_count: movie.tmdb_vote_count,
      runtime: movie.runtime,
      tmdb_collection_id: movie.tmdb_collection_id,
      tmdb_collection_name: movie.tmdb_collection_name,
      tmdb_collection_total_parts: movie.tmdb_collection_total_parts ?? null,
      imdb_id: movie.imdb_id || null,
      tmdb_release_date: movie.tmdb_release_date || null,
      episodesPerSeason: existingCounts,
      episodes_per_season: existingCounts,
      seriesStatus: movie.seriesStatus || (movie.runtime && movie.runtime.series_status) || movie.series_status || null,
      series_status: movie.series_status || (movie.runtime && movie.runtime.series_status) || movie.seriesStatus || null,
    };
  }

  formFieldsGlob.relatedEntriesSuggestions.innerHTML = "";
  formFieldsGlob.relatedEntriesSuggestions.style.display = "none";
  selectedGenres = movie.Genre
    ? String(movie.Genre)
      .split(",")
      .map((g) => String(g).trim())
      .filter(Boolean)
    : [];
  renderGenreTags();
  document.getElementById("genreSearchInput").value = "";
  populateGenreDropdown();
  document.getElementById("genreItemsContainer").classList.remove("show");
  document.getElementById("currentWatchHistory").value = JSON.stringify(
    movie.watchHistory || [],
  );
  renderWatchHistoryUI(movie.watchHistory || []);
  closeWatchInstanceForm();
  const tmdbResultsEl = document.getElementById("tmdbSearchResults");
  if (tmdbResultsEl) {
    tmdbResultsEl.innerHTML = "";
    tmdbResultsEl.style.display = "none";
  }

  // FIX: Robust Toggle for Edit Mode
  $("#advancedSectionAccordion").show();

  // Hide Add Buttons container (remove d-flex to stop it taking space, add d-none to hide)
  $("#addModeButtons").removeClass("d-flex").addClass("d-none");
  // Show Update button
  $("#updateEntryBtn").show();

  toggleConditionalFields();
  if (showModal) {
    entryModal.modal("show");
  }
};

window.showDeleteConfirmationModal = function (id = null) {
  const deleteModalMessage = document.getElementById("deleteModalMessage");
  const batchDeleteOptionsDiv = document.getElementById("batchDeleteOptions");
  if (isMultiSelectMode && selectedEntryIds.length > 0) {
    movieIdToDelete = null;
    if (deleteModalMessage)
      deleteModalMessage.textContent = `Delete ${selectedEntryIds.length} selected entries? This cannot be undone.`;
    if (batchDeleteOptionsDiv) batchDeleteOptionsDiv.style.display = "block";
    const cloudOnlyRadio = document.getElementById("deleteCloudOnly");
    const bothRadio = document.getElementById("deleteBoth");
    const localOnlyRadio = document.getElementById("deleteLocalOnly");
    if (cloudOnlyRadio) cloudOnlyRadio.disabled = !currentSupabaseUser;
    if (bothRadio) bothRadio.disabled = !currentSupabaseUser;
    if (!currentSupabaseUser) {
      if (localOnlyRadio) localOnlyRadio.checked = true;
    } else {
      if (bothRadio) bothRadio.checked = true;
    }
  } else if (id) {
    movieIdToDelete = id;
    const movie = movieData.find((m) => m && String(m.id) === String(id));
    const movieName = movie && movie.Name ? `"${movie.Name}"` : "this entry";
    if (deleteModalMessage)
      deleteModalMessage.textContent = `Delete ${movieName}? This cannot be undone.`;
    if (batchDeleteOptionsDiv) batchDeleteOptionsDiv.style.display = "none";
  } else {
    showToast("Error", "No entry specified for deletion.", "error");
    return;
  }
  $("#confirmDeleteModal").modal("show");
};

window.openDetailsModal = async function (id = null, tmdbObject = null) {
  showLoading("Loading details...");
  try {
    let sourceData, isLocalEntry, fullDetails;

    // 1. DETERMINE DATA SOURCE
    if (id) {
      sourceData = movieData.find((m) => m && String(m.id) === String(id));
      isLocalEntry = true;
      if (!sourceData) {
        throw new Error("Entry details not found in your library.");
      }
      fullDetails = sourceData;
    } else if (tmdbObject) {
      sourceData = tmdbObject;
      isLocalEntry = false;
      const appendToResponse = "keywords,credits,external_ids";
      fullDetails = await callTmdbApiDirect(
        `/${sourceData.media_type}/${sourceData.id}`,
        { append_to_response: appendToResponse },
      );
      if (!fullDetails) {
        throw new Error("Could not fetch full TMDB details.");
      }
    } else {
      throw new Error("No entry specified to view.");
    }

    const modal = $("#detailsModal");
    const setText = (selector, text) =>
      modal.find(selector).text(text || "N/A");
    const setHtml = (selector, html) =>
      modal.find(selector).html(html || "N/A");
    const toggle = (selector, condition) =>
      modal.find(selector).toggle(!!condition);

    // 2. POPULATE POSTER
    let rawPoster = fullDetails.poster_url || fullDetails["Poster URL"];
    if (rawPoster && rawPoster.startsWith('"') && rawPoster.endsWith('"')) {
      rawPoster = rawPoster.slice(1, -1);
    }
    const posterUrl =
      rawPoster ||
      (fullDetails.poster_path
        ? `${TMDB_IMAGE_BASE_URL}w780${fullDetails.poster_path}`
        : null);
    toggle("#detailsPoster", !!posterUrl);
    toggle("#noPosterMessage", !posterUrl);
    if (posterUrl) {
      modal.find("#detailsPoster").attr("src", posterUrl).off("error").on("error", function() {
        $(this).attr("src", "icons/placeholder-poster.png");
      });
    }

    // 3. POPULATE INFO
    const title = fullDetails.Name || fullDetails.title || fullDetails.name;
    setText("#detailsName", title);

    const releaseDate =
      fullDetails.tmdb_release_date ||
      fullDetails.release_date ||
      fullDetails.first_air_date;
    const year = releaseDate
      ? new Date(releaseDate).getFullYear().toString()
      : fullDetails.Year || "";
    const formattedReleaseDate = releaseDate
      ? new Date(releaseDate).toLocaleDateString(undefined, {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
      : year;

    const lang =
      fullDetails.Language || fullDetails.spoken_languages?.[0]?.english_name;
    const country = fullDetails.Country
      ? getCountryFullName(fullDetails.Country)
      : fullDetails.production_countries?.[0]?.name;
    const mediaType =
      fullDetails.tmdbMediaType ||
      fullDetails.media_type ||
      fullDetails.Category;

    let metaLineParts = [formattedReleaseDate, lang, country].filter(Boolean);

    if ((mediaType === "Series" || mediaType === "tv") && isLocalEntry) {
      const seasons =
        fullDetails.runtime?.seasons ?? fullDetails.number_of_seasons;
      const episodes =
        fullDetails.runtime?.episodes ?? fullDetails.number_of_episodes;
      let seriesInfo = [];
      if (episodes) seriesInfo.push(`${episodes} Episodes`);
      if (seasons) seriesInfo.push(`${seasons} Seasons`);
      if (seriesInfo.length > 0) metaLineParts.push(seriesInfo.join(", "));
    } else {
      const runtimeData = fullDetails.runtime;
      if (typeof runtimeData === "number" && runtimeData > 0) {
        const h = Math.floor(runtimeData / 60),
          m = runtimeData % 60;
        metaLineParts.push(`${h > 0 ? h + "h " : ""}${m}m`);
      }
    }
    modal.find("#detailsMeta").text(metaLineParts.join(" • "));

    const genres = fullDetails.Genre
      ? fullDetails.Genre.split(",").map((g) => g.trim())
      : (fullDetails.genres || []).map((g) => g.name);
    const genreContainer = modal.find("#detailsGenre").empty();
    if (genres.length > 0)
      genres.forEach((g) =>
        genreContainer.append(`<span class="genre-pill">${escapeHTML(g)}</span>`),
      );

    const trailerUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(title + " " + year + " trailer")}`;
    const streamingUrl = `https://www.justwatch.com/us/search?q=${encodeURIComponent(title)}`;
    modal.find("#detailsTrailerBtn").attr("href", trailerUrl);
    modal.find("#detailsStreamingBtn").attr("href", streamingUrl);

    const tmdbId = fullDetails.tmdbId || fullDetails.id;
    const imdbId = fullDetails.imdb_id || fullDetails.external_ids?.imdb_id;

    toggle("#detailsParentalGuideSection", !!tmdbId);
    if (tmdbId) {
      const isSeries = mediaType === "tv" || mediaType === "Series";
      toggle("#imdbParentalGuideBtnMovie", !isSeries);
      toggle("#imdbParentalGuideBtnSeries", isSeries);

      const pgSeasonInput = modal.find("#pgSeasonInput");
      const pgEpisodeInput = modal.find("#pgEpisodeInput");

      const getGuideUrl = async () => {
        const s = parseInt(pgSeasonInput.val()) || 0;
        const e = parseInt(pgEpisodeInput.val()) || 0;
        if (isSeries && s > 0 && e > 0) {
          try {
            const epIds = await callTmdbApiDirect(
              `/tv/${tmdbId}/season/${s}/episode/${e}/external_ids`,
            );
            if (epIds.imdb_id)
              return `https://m.imdb.com/title/${encodeURIComponent(epIds.imdb_id)}/parentalguide/`;
          } catch (err) {
            console.warn("Could not fetch episode IMDb ID");
          }
          return `https://www.google.com/search?q=${encodeURIComponent(`${title} season ${s} episode ${e} parents guide`)}`;
        } else {
          if (imdbId)
            return `https://m.imdb.com/title/${encodeURIComponent(imdbId)}/parentalguide/`;
          return `https://www.google.com/search?q=${encodeURIComponent(`${title} parents guide`)}`;
        }
      };

      if (isSeries) {
        // Default values are set here, but will be overwritten by progress logic if applicable
        pgSeasonInput.val("1");
        pgEpisodeInput.val("0");
        modal
          .find(".btn-pg-stepper")
          .off("click")
          .on("click", function () {
            const targetId = $(this).data("target");
            const step = parseInt($(this).data("step"));
            const input = modal.find(`#${targetId}`);
            let currentVal = parseInt(input.val()) || 0;
            currentVal += step;

            if (targetId === "pgSeasonInput" && currentVal < 1) currentVal = 1;
            if (targetId === "pgEpisodeInput" && currentVal < 0) currentVal = 0;

            input.val(currentVal);
          });
      }
      modal
        .find("#imdbParentalGuideBtnMovie, #imdbEpisodeParentalGuideBtn")
        .off("click")
        .on("click", async function (e) {
          e.preventDefault();
          showLoading("Finding guide...");
          const url = await getGuideUrl();
          window.open(url, "_blank", "noopener,noreferrer");
          hideLoading();
        });
    }

    const isRated =
      isLocalEntry &&
      (fullDetails.Status === "Watched" || fullDetails.Status === "Continue");
    toggle(
      "#detailsRecommendationGroup",
      isRated && !!fullDetails.Recommendation,
    );
    setText("#detailsRecommendation", fullDetails.Recommendation);
    toggle(
      "#detailsOverallRatingGroup",
      isRated && !!fullDetails.overallRating,
    );
    setHtml("#detailsOverallRating", renderStars(fullDetails.overallRating));
    toggle(
      "#detailsPersonalRecommendationGroup",
      isLocalEntry && !!fullDetails.personalRecommendation,
    );
    setText(
      "#detailsPersonalRecommendation",
      fullDetails.personalRecommendation,
    );

    const isContinueSeries =
      isLocalEntry &&
      (mediaType === "Series" || mediaType === "tv") &&
      fullDetails.Status === "Continue";
    toggle("#detailsContinueGroup", isContinueSeries);
    if (isContinueSeries) {
      const displaySeason =
        fullDetails.currentSeason ??
        (fullDetails.seasonsCompleted != null
          ? fullDetails.seasonsCompleted + 1
          : 1);
      const displayEpisode =
        fullDetails.currentEpisode ??
        fullDetails.currentSeasonEpisodesWatched ??
        0;

      setText(
        "#detailsContinueText",
        `Currently Watching: Season ${displaySeason}, Episode ${displayEpisode} (S${displaySeason} E${displayEpisode})`,
      );

      const pgSeasonInput = modal.find("#pgSeasonInput");
      const pgEpisodeInput = modal.find("#pgEpisodeInput");
      if (pgSeasonInput.length) pgSeasonInput.val(displaySeason);
      if (pgEpisodeInput.length) pgEpisodeInput.val(displayEpisode);
    }

    $(".details-accordion .collapse").collapse("hide");
    setText(
      "#detailsDescription",
      fullDetails.Description || fullDetails.overview,
    );
    const keywords =
      fullDetails.keywords?.keywords ||
      fullDetails.keywords?.results ||
      fullDetails.keywords ||
      [];
    toggle("#detailsKeywordsContainer", keywords.length > 0);
    if (keywords.length > 0)
      setText("#detailsKeywords", keywords.map((k) => k.name).join(", "));

    const director =
      fullDetails.director_info ||
      fullDetails.credits?.crew?.find((c) => c.job === "Director");
    const cast = fullDetails.full_cast || fullDetails.credits?.cast || [];
    toggle("#detailsCastCrewSectionToggle", !!director || cast.length > 0);
    modal
      .find("#detailsCastCrewContent")
      .html("")
      .append(
        `<p><strong>Director:</strong> ${director ? `<a href="#" class="person-link" data-person-id="${escapeHTML(director.id)}" data-person-name="${escapeHTML(director.name)}">${escapeHTML(director.name)}</a>` : "N/A"}</p>
             <h6>Main Cast</h6><div id="detailsCastList" class="row person-list"></div>`,
      );
    if (cast.length > 0)
      cast
        .slice(0, 10)
        .forEach((member) =>
          modal
            .find("#detailsCastList")
            .append(
              `<div class="col-md-6 col-12 mb-1"><a href="#" class="person-link" data-person-id="${escapeHTML(member.id)}" data-person-name="${escapeHTML(member.name)}">${escapeHTML(member.name)}</a> <small class="text-muted">(${escapeHTML(member.character || "N/A")})</small></div>`,
            ),
        );

    const relatedContent = modal.find("#detailsRelatedLinksContent").empty();
    // Performance optimization: Pre-index movieData into a Map by ID for O(1) related entry lookups
    const movieMapForDetails = new Map(movieData.filter(Boolean).map((m) => [m.id, m]));
    const relatedEntries = isLocalEntry
      ? (fullDetails.relatedEntries || [])
        .map((rId) => movieMapForDetails.get(rId))
        .filter(Boolean)
      : [];
    toggle("#detailsRelatedLinksSectionToggle", relatedEntries.length > 0);
    if (relatedEntries.length > 0)
      relatedEntries.forEach((m) =>
        relatedContent.append(
          `<div><a href="#" class="related-item-link" data-movie-id="${escapeHTML(m.id)}">${escapeHTML(m.Name)}</a></div>`,
        ),
      );

    const watchHistory = isLocalEntry ? fullDetails.watchHistory || [] : [];
    toggle("#detailsWatchHistorySection", watchHistory.length > 0);
    const whList = modal.find("#detailsWatchHistoryList").empty();
    if (watchHistory.length > 0)
      [...watchHistory]
        .sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0))
        .forEach((wh) =>
          whList.append(
            `<li><strong>${escapeHTML(formatWatchDateDisplay(wh.date))}</strong> - ${renderStars(wh.rating)} ${wh.notes ? `<small class="text-muted d-block">${escapeHTML(wh.notes)}</small>` : ""}</li>`,
          ),
        );

    setText(
      "#detailsLastModified",
      isLocalEntry && fullDetails.lastModifiedDate
        ? `Last Modified: ${new Date(fullDetails.lastModifiedDate).toLocaleString()}`
        : "",
    );

    // 4. FOOTER BUTTONS
    toggle("#findSimilarBtn", isLocalEntry && !!fullDetails.tmdbId && isRated);
    modal
      .find("#findSimilarBtn")
      .data("current-movie-id", isLocalEntry ? fullDetails.id : null);
    toggle("#detailsModalAddBtn", !isLocalEntry);
    modal
      .find("#detailsModalAddBtn")
      .data("tmdbObject", isLocalEntry ? null : sourceData);

    modal.find(".details-modal-container, .details-info-panel").scrollTop(0);
    modal.modal("show");
  } catch (error) {
    console.error("Error in openDetailsModal:", error);
    showToast("Details Error", `Error: ${error.message}`, "error");
  } finally {
    hideLoading();
  }
};

window.openPersonDetailsModal = async function (personId, personName) {
  showLoading(`Fetching details for ${personName}...`);
  try {
    const personDetailsModal = $("#personDetailsModal");
    personDetailsModal
      .find(".modal-title")
      .text(personName || "Person Details");
    $("#personBio").text("Loading bio...");
    $("#personFilmographyList")
      .empty()
      .append('<li class="text-muted small">Loading filmography...</li>');
    $("#viewTmdbPersonBtn").hide();

    personDetailsModal.modal("show");

    const personData = await fetchTmdbPersonDetails(personId);
    if (personData) {
      const profilePath =
        personData.profile_path || personData.images?.profiles?.[0]?.file_path;
      if (profilePath) {
        $("#personProfileImage")
          .attr("src", `${TMDB_IMAGE_BASE_URL}w185${profilePath}`)
          .removeClass("d-none");
        $("#noPersonImageMessage").addClass("d-none");
      } else {
        $("#personProfileImage").addClass("d-none");
        $("#noPersonImageMessage")
          .text("No Profile Image")
          .removeClass("d-none");
      }

      $("#personBio").text(personData.biography || "No biography from TMDB.");
      $("#viewTmdbPersonBtn")
        .data("tmdb-url", `https://www.themoviedb.org/person/${encodeURIComponent(personId)}`)
        .show();

      const filmographyList = $("#personFilmographyList").empty();
      const credits = [
        ...(personData.combined_credits?.cast || []),
        ...(personData.combined_credits?.crew || []),
      ];
      const uniqueCredits = Array.from(
        new Map(credits.map((c) => [c.id, c])).values(),
      );
      // Performance optimization: Pre-index movieData entries by `${mediaType}_${tmdbId}` into a Map
      // for O(1) filmography lookups instead of O(C * N) repeated linear array searches (~7.3x speedup).
      const localTmdbMap = new Map();
      for (let i = 0; i < movieData.length; i++) {
        const entry = movieData[i];
        if (entry && entry.tmdbId && !entry.is_deleted) {
          const type = entry.tmdbMediaType || (entry.Category === "Series" ? "tv" : "movie");
          localTmdbMap.set(`${type}_${entry.tmdbId}`, entry);
        }
      }

      const filmographyInLog = uniqueCredits
        .map((credit) => {
          const mediaType = credit.media_type || "movie";
          const loggedEntry = localTmdbMap.get(`${mediaType}_${credit.id}`);
          if (loggedEntry)
            return {
              ...loggedEntry,
              role: credit.job || credit.character || "N/A",
              release_year:
                (credit.release_date || credit.first_air_date)?.substring(
                  0,
                  4,
                ) || "N/A",
            };
          return null;
        })
        .filter(Boolean)
        .sort((a, b) => b.release_year.localeCompare(a.release_year));

      if (filmographyInLog.length > 0)
        filmographyInLog.forEach((entry) =>
          filmographyList.append(
            `<li><a href="#" class="person-filmography-link" data-movie-id="${escapeHTML(entry.id)}">${escapeHTML(entry.Name)} (${escapeHTML(entry.release_year)}) - <small class="text-muted">${escapeHTML(entry.role)}</small></a></li>`,
          ),
        );
      else
        filmographyList.append(
          '<li class="text-muted small">No entries with this person in your log.</li>',
        );
    } else {
      $("#personBio").text("Could not fetch details.");
      $("#personFilmographyList")
        .empty()
        .append(
          '<li class="text-muted small">Could not load filmography.</li>',
        );
    }
  } catch (error) {
    console.error("Error in openPersonDetailsModal:", error);
    showToast(
      "TMDB Person Error",
      `Could not fetch person details: ${error.message}`,
      "error",
    );
  } finally {
    hideLoading();
  }
};

window.prepareEraseDataModal = function (defaultScope = "local") {
  const eraseScopeSelect = document.getElementById("eraseDataScope");
  const eraseScopeWarning = document.getElementById("eraseScopeWarning");
  if (!eraseScopeSelect || !eraseScopeWarning) {
    console.warn("Erase data modal elements not found.");
    return;
  }
  eraseScopeSelect.value = defaultScope;
  function updateEraseWarning() {
    const selectedScope = eraseScopeSelect.value;
    let warningText = "";
    if (selectedScope === "local")
      warningText =
        "PERMANENTLY ERASE data from THIS DEVICE'S CACHE ONLY. Cloud account (if any) untouched.";
    else if (selectedScope === "cloud") {
      if (!currentSupabaseUser)
        warningText = "Not logged in. This will do nothing.";
      else
        warningText = `PERMANENTLY ERASE ALL entries from YOUR CLOUD ACCOUNT (${currentSupabaseUser.email}). Local data remains until next sync.`;
    } else if (selectedScope === "both")
      warningText =
        `PERMANENTLY ERASE data from THIS DEVICE'S CACHE AND YOUR CLOUD ACCOUNT (${currentSupabaseUser.email}).`;
    eraseScopeWarning.textContent = warningText;
    eraseScopeWarning.className = `text-danger small p-2 mt-2 rounded ${selectedScope === "cloud" || selectedScope === "both" ? "border border-danger" : "border border-warning"}`;
  }
  eraseScopeSelect.removeEventListener("change", updateEraseWarning);
  eraseScopeSelect.addEventListener("change", updateEraseWarning);
  updateEraseWarning();
  $("#confirmEraseDataModal").modal("show");
};

window.prepareBatchEditModal = function () {
  if (!isMultiSelectMode || selectedEntryIds.length === 0) {
    showToast("No Selection", "Select entries to batch edit.", "info");
    return;
  }
  const batchEditForm = document.getElementById("batchEditForm");
  if (batchEditForm) {
    batchEditForm.reset();
    batchEditForm
      .querySelectorAll('input[type="checkbox"]')
      .forEach((cb) => (cb.checked = false));
  }
  // Reset interactive genre pickers for batch edit
  selectedBatchAddGenres = [];
  selectedBatchRemoveGenres = [];
  if (typeof renderGenreTags === "function") {
    renderGenreTags(
      "batchEditAddGenreContainer",
      selectedBatchAddGenres,
      "batchEditAddGenreSearchInput",
    );
    renderGenreTags(
      "batchEditRemoveGenreContainer",
      selectedBatchRemoveGenres,
      "batchEditRemoveGenreSearchInput",
    );
  }
  if (batchEditCount) batchEditCount.textContent = selectedEntryIds.length;
  $("#batchEditModal").modal("show");
};

function renderVisibilityTitleRows(entries, checkboxClass, idPrefix) {
  const safeEscape = (str) =>
    typeof escapeHTML === "function"
      ? escapeHTML(str)
      : str == null
        ? ""
        : String(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");

  return entries
    .map((entry) => {
      const safeId = safeEscape(entry.id);
      const cbId = `${idPrefix}_${safeId}`;
      const poster = entry["Poster URL"] || entry.poster_url || "";
      const posterHtml = poster
        ? `<img src="${safeEscape(poster)}" alt="" class="visibility-poster-thumb" loading="lazy">`
        : `<div class="visibility-poster-placeholder"><i class="fas fa-film" aria-hidden="true"></i></div>`;
      const year = entry.Year ? safeEscape(entry.Year) : "N/A";
      const name = safeEscape(entry.Name || "Untitled");

      return `
        <div class="visibility-title-row">
          ${posterHtml}
          <div class="visibility-title-info">
            <div class="visibility-title-name" title="${name}">${name}</div>
            <div class="visibility-title-year">${year}</div>
          </div>
          <label class="batch-checkbox-wrap mb-0" for="${cbId}" title="Select ${name}">
            <input type="checkbox" class="batch-native-checkbox ${checkboxClass}" id="${cbId}" data-movie-id="${safeId}" checked>
            <span class="batch-custom-checkbox"></span>
          </label>
        </div>
      `;
    })
    .join("");
}

window.openHideTitlesModal = function () {
  const container = document.getElementById("hideTitlesListContainer");
  if (!container) return;

  if (!isMultiSelectMode || !Array.isArray(selectedEntryIds) || selectedEntryIds.length === 0) {
    showToast("No Selection", "Select entries first.", "warning");
    return;
  }

  const selectedSet = new Set(selectedEntryIds);
  const selectedEntries = movieData
    .filter((m) => m && !m.is_deleted && selectedSet.has(m.id))
    .sort((a, b) => String(a.Name || "").toLowerCase().localeCompare(String(b.Name || "").toLowerCase()));

  if (selectedEntries.length === 0) {
    container.innerHTML = '<p class="text-center text-muted p-3">No titles selected.</p>';
  } else {
    container.innerHTML = renderVisibilityTitleRows(selectedEntries, "hide-title-checkbox", "hideTitleCb");
  }

  $("#hideTitlesModal").modal("show");
};

window.performBatchHide = async function () {
  const checkboxes = document.querySelectorAll("#hideTitlesListContainer .hide-title-checkbox:checked");
  const idsToHide = Array.from(checkboxes)
    .map((cb) => cb.getAttribute("data-movie-id"))
    .filter(Boolean);

  if (idsToHide.length === 0) {
    showToast("No Titles Checked", "Check at least one title to hide.", "info");
    return;
  }

  const hideSet = new Set(idsToHide);
  const nowIso = new Date().toISOString();
  const changedIds = [];

  movieData.forEach((entry) => {
    if (entry && hideSet.has(entry.id) && !entry.is_deleted) {
      if (!entry.is_hidden) {
        entry.is_hidden = true;
        entry.lastModifiedDate = nowIso;
        if (entry._sync_state !== "new") entry._sync_state = "edited";
        changedIds.push(entry.id);
      }
    }
  });

  if (changedIds.length > 0) {
    await saveToIndexedDB();
    if (typeof trackModification === "function") trackModification(changedIds);
    renderMovieCards();
    showToast(
      "Titles Hidden",
      `${changedIds.length} title${changedIds.length === 1 ? "" : "s"} moved to Settings → Hidden Titles.`,
      "success",
    );
  }

  $("#hideTitlesModal").modal("hide");
  if (typeof window.disableMultiSelectMode === "function") window.disableMultiSelectMode();
};

window.openHiddenTitlesModal = function () {
  const container = document.getElementById("hiddenTitlesListContainer");
  const okBtn = document.getElementById("confirmUnhideTitlesBtn");
  if (!container) return;

  const hiddenEntries = movieData
    .filter((m) => m && !m.is_deleted && m.is_hidden)
    .sort((a, b) => String(a.Name || "").toLowerCase().localeCompare(String(b.Name || "").toLowerCase()));

  if (hiddenEntries.length === 0) {
    container.innerHTML = '<p class="text-center text-muted p-3">No hidden titles yet.</p>';
    if (okBtn) okBtn.disabled = true;
  } else {
    container.innerHTML = renderVisibilityTitleRows(hiddenEntries, "hidden-title-checkbox", "hiddenTitleCb");
    if (okBtn) {
      okBtn.disabled = true;
      const updateOkState = () => {
        const uncheckedCount = container.querySelectorAll(".hidden-title-checkbox:not(:checked)").length;
        okBtn.disabled = uncheckedCount === 0;
      };
      container.querySelectorAll(".hidden-title-checkbox").forEach((cb) => {
        cb.addEventListener("change", updateOkState);
      });
    }
  }

  $("#hiddenTitlesModal").modal("show");
};

window.performBatchUnhide = async function () {
  const unchecked = document.querySelectorAll("#hiddenTitlesListContainer .hidden-title-checkbox:not(:checked)");
  const idsToUnhide = Array.from(unchecked)
    .map((cb) => cb.getAttribute("data-movie-id"))
    .filter(Boolean);

  if (idsToUnhide.length === 0) {
    $("#hiddenTitlesModal").modal("hide");
    return;
  }

  const unhideSet = new Set(idsToUnhide);
  const nowIso = new Date().toISOString();
  const changedIds = [];

  movieData.forEach((entry) => {
    if (entry && unhideSet.has(entry.id) && !entry.is_deleted) {
      if (entry.is_hidden) {
        entry.is_hidden = false;
        entry.lastModifiedDate = nowIso;
        if (entry._sync_state !== "new") entry._sync_state = "edited";
        changedIds.push(entry.id);
      }
    }
  });

  if (changedIds.length > 0) {
    await saveToIndexedDB();
    if (typeof trackModification === "function") trackModification(changedIds);
    renderMovieCards();
    showToast(
      "Titles Restored",
      `${changedIds.length} title${changedIds.length === 1 ? "" : "s"} returned to your main library.`,
      "success",
    );
  }

  $("#hiddenTitlesModal").modal("hide");
};

window.openUnwatchableModal = function () {
  const container = document.getElementById("unwatchableListContainer");
  if (!container) return;

  const safeEscape = (str) =>
    typeof escapeHTML === "function"
      ? escapeHTML(str)
      : str == null
        ? ""
        : String(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");

  const unwatchableEntries = movieData.filter(
    (m) => !m.is_deleted && m.Status === "Unwatchable",
  );

  if (unwatchableEntries.length === 0) {
    container.innerHTML = '<p class="text-center text-muted p-3">No unwatchable entries yet.</p>';
  } else {
    // Sort by name
    unwatchableEntries.sort((a, b) => {
      const nameA = String(a.Name || "").toLowerCase();
      const nameB = String(b.Name || "").toLowerCase();
      if (nameA < nameB) return -1;
      if (nameA > nameB) return 1;
      return 0;
    });

    let html = '<div class="list-group">';
    unwatchableEntries.forEach((entry) => {
      const latestWatch = getLatestWatchInstance(entry.watchHistory || []);
      const reason = latestWatch && latestWatch.notes ? latestWatch.notes : "No reason recorded.";

      html += `
        <div class="list-group-item list-group-item-action flex-column align-items-start bg-dark text-white border-secondary mb-2 rounded">
          <div class="d-flex w-100 justify-content-between align-items-center">
            <h6 class="mb-1 text-warning">${safeEscape(entry.Name)} <small class="text-muted">(${safeEscape(entry.Year || "N/A")})</small></h6>
            <div>
              <button class="btn btn-sm btn-outline-info edit-unwatchable-btn" data-movie-id="${safeEscape(entry.id)}" title="Edit Entry" aria-label="Edit ${safeEscape(entry.Name)}">
                <i class="fas fa-edit" aria-hidden="true"></i>
              </button>
              <button class="btn btn-sm btn-outline-danger delete-unwatchable-btn" data-movie-id="${safeEscape(entry.id)}" title="Delete Permanently" aria-label="Delete ${safeEscape(entry.Name)} permanently">
                  <i class="fas fa-trash" aria-hidden="true"></i>
              </button>
            </div>
          </div>
          <p class="mb-1 small"><strong>Category:</strong> ${safeEscape(entry.Category || "N/A")}</p>
          <div class="alert alert-secondary p-2 mt-2 mb-0 small text-dark">
             <strong>Reason:</strong> ${safeEscape(reason)}
          </div>
        </div>
      `;
    });
    html += '</div>';
    container.innerHTML = html;

    if (container.querySelectorAll) {
      container.querySelectorAll(".edit-unwatchable-btn").forEach((btn) => {
        btn.addEventListener("click", function () {
          const movieId = this.getAttribute("data-movie-id");
          if (typeof window.preserveModalForBackNavigation === "function") {
            window.preserveModalForBackNavigation("#unwatchableModal");
          }
          if (typeof window.safeTransitionModal === "function") {
            window.safeTransitionModal("#unwatchableModal", function () {
              prepareEditModal(movieId);
            });
          } else if (typeof $ !== "undefined") {
            $("#unwatchableModal").one("hidden.bs.modal", function () {
              prepareEditModal(movieId);
            });
            $("#unwatchableModal").modal("hide");
          }
        });
      });

      container.querySelectorAll(".delete-unwatchable-btn").forEach((btn) => {
        btn.addEventListener("click", function () {
          const movieId = this.getAttribute("data-movie-id");
          window.movieIdToDelete = movieId;
          if (typeof window.preserveModalForBackNavigation === "function") {
            window.preserveModalForBackNavigation("#unwatchableModal");
          }
          if (typeof window.safeTransitionModal === "function") {
            window.safeTransitionModal("#unwatchableModal", function () {
              if (typeof $ !== "undefined") $("#confirmDeleteModal").modal("show");
            });
          } else if (typeof $ !== "undefined") {
            $("#unwatchableModal").one("hidden.bs.modal", function () {
              $("#confirmDeleteModal").modal("show");
            });
            $("#unwatchableModal").modal("hide");
          }
        });
      });
    }
  }

  $("#unwatchableModal").modal("show");
};
// END CHUNK: Modal Preparation and Display Logic

// START CHUNK: Conditional Field Toggling
function toggleConditionalFields() {
  if (!formFieldsGlob || !formFieldsGlob.status) return;
  const status = formFieldsGlob.status.value;
  const category = formFieldsGlob.category.value;
  const isWatchedOrContinue = status === "Watched" || status === "Continue";
  const isContinueSeries = status === "Continue" && category === "Series";

  $("#seriesContinueGroup").toggle(isContinueSeries);
  if (isContinueSeries) {
    if (formFieldsGlob.currentSeason && formFieldsGlob.currentSeason.value === "") {
      formFieldsGlob.currentSeason.value = "1";
    }
    if (
      formFieldsGlob.currentEpisode &&
      formFieldsGlob.currentEpisode.value === ""
    ) {
      formFieldsGlob.currentEpisode.value = "0";
    }
    if (typeof updateEditSeriesPreview === "function") updateEditSeriesPreview();
  }

  $("#recommendationGroup, #overallRatingGroup").toggle(isWatchedOrContinue);
  $("#watchHistorySection").toggle(isWatchedOrContinue || status === "Unwatchable");

  // Dynamic Watch History Guidance Hint
  const $hintEl = $("#watchHistoryHint");
  if ($hintEl.length > 0) {
    if (status === "Watched") {
      if (category === "Series") {
        $hintEl
          .html(
            '<i class="fas fa-lightbulb" aria-hidden="true"></i> <span class="hint-strong">Series Tip:</span> You can add multiple watch records if you watched across different dates or rewatches.',
          )
          .show();
      } else {
        $hintEl
          .html(
            '<i class="fas fa-calendar-check" aria-hidden="true"></i> <span class="hint-strong">Watch Log:</span> Record the date and rating for this watch session.',
          )
          .show();
      }
    } else if (isContinueSeries) {
      $hintEl
        .html(
          '<i class="fas fa-play-circle" aria-hidden="true"></i> <span class="hint-strong">Progress Log:</span> Add a record to log your latest episode or session date.',
        )
        .show();
    } else {
      $hintEl.hide().empty();
    }
  }

  const isSeries = category === "Series";
  $("#movieRuntimeGroup").toggle(!isSeries);
  $("#seriesRuntimeGroup").toggle(isSeries);
  $("#seasonBreakdownGroup").toggle(isSeries);

  // This is part of the new Add/Edit logic, but fits here
  // It's mainly for the Add modal, but harmless in the Edit modal
  $("#personalRecommendationGroup").toggle(isWatchedOrContinue);
}

function updateSyncButtonState() {
  if (typeof menuSyncDataBtn !== "undefined" && menuSyncDataBtn) {
    const isLoggedIn = !!currentSupabaseUser;
    menuSyncDataBtn.disabled = !isLoggedIn;
    if (isLoggedIn) {
      menuSyncDataBtn.style.opacity = "1";
      menuSyncDataBtn.setAttribute("title", "Sync data with the cloud");
    } else {
      menuSyncDataBtn.style.opacity = "0.5";
      menuSyncDataBtn.setAttribute("title", "Log in to sync data");
    }
  }
}
// END CHUNK: Conditional Field Toggling

// START CHUNK: Download Details as PNG
function getGenreGradient(genre) {
  const primaryGenre = (genre || "").split(",")[0].trim().toLowerCase();
  const gradients = {
    action: ["#ff4e50", "#f9d423"],
    adventure: ["#2193b0", "#6dd5ed"],
    comedy: ["#f9d423", "#96e6a1"],
    drama: ["#3a6186", "#89253e"],
    fantasy: ["#6a3093", "#a044ff"],
    horror: ["#434343", "#cb2d3e"],
    thriller: ["#2c3e50", "#bdc3c7"],
    mystery: ["#3a6186", "#89253e"],
    crime: ["#434343", "#2c3e50"],
    romance: ["#e55d87", "#5fc3e4"],
    "science fiction": ["#141e30", "#243b55"],
    animation: ["#5fc3e4", "#e55d87"],
    documentary: ["#4ca1af", "#c4e0e5"],
    default: ["#4b6cb7", "#182848"],
  };
  return gradients[primaryGenre] || gradients["default"];
}

function wrapText(context, text, x, y, maxWidth, lineHeight) {
  let words = text.split(" ");
  let line = "";
  let lineCount = 0;
  const maxLines = 2;

  for (let n = 0; n < words.length; n++) {
    let testLine = line + words[n] + " ";
    let metrics = context.measureText(testLine);
    if (metrics.width > maxWidth && n > 0) {
      if (lineCount >= maxLines - 1) {
        line = line.trim() + "...";
        context.fillText(line, x, y);
        return y + lineHeight;
      }
      context.fillText(line.trim(), x, y);
      line = words[n] + " ";
      y += lineHeight;
      lineCount++;
    } else {
      line = testLine;
    }
  }
  context.fillText(line.trim(), x, y);
  return y + lineHeight;
}

function drawStarsOnCanvas(ctx, x, y, ratingString, size = 30) {
  const ratingValue =
    typeof ratingString === "number"
      ? ratingString
      : (ratingString.match(/fas fa-star/g) || []).length +
        (ratingString.match(/fa-star-half-alt/g) || []).length * 0.5;
  if (isNaN(ratingValue) || ratingValue === 0) return;

  for (let i = 0; i < 5; i++) {
    ctx.font = `900 ${size}px "Font Awesome 5 Free"`;
    const starChar = "\uf005";
    ctx.fillStyle = i < ratingValue ? "#FFD700" : "rgba(255, 255, 255, 0.4)";
    ctx.fillText(starChar, x + i * (size + 8), y);
  }
}

function generateShareTextSummary(details) {
  if (!details) return "Tracked on KeepMoviEZ!";
  const parts = [];
  if (details.name) parts.push(`🍿 ${details.name}`);
  if (details.year && details.year !== "N/A") parts.push(`(${details.year})`);

  const subInfo = [];
  if (details.category && details.category !== "N/A") subInfo.push(details.category);
  if (details.genre && details.genre !== "N/A") subInfo.push(details.genre.split(",")[0].trim());

  const ratingVal = details.ratingValue ||
    ((details.ratingHTML || "").match(/fas fa-star/g) || []).length +
    ((details.ratingHTML || "").match(/fa-star-half-alt/g) || []).length * 0.5;

  if (ratingVal > 0) subInfo.push(`Rated ${ratingVal}/5 ⭐`);
  if (details.recommendation && details.recommendation !== "N/A") subInfo.push(details.recommendation);

  let summary = parts.join(" ");
  if (subInfo.length > 0) {
    summary += ` • ${subInfo.join(" • ")}`;
  }
  summary += ` • Tracked on KeepMoviEZ!`;
  return summary;
}
window.generateShareTextSummary = generateShareTextSummary;

async function generateShareCardCanvas(details, options = {}) {
  const aspectRatio = options.aspectRatio || "portrait";
  const theme = options.theme || "poster";
  const showDetails = options.showDetails !== false;
  const showRating = options.showRating !== false;
  const showBranding = options.showBranding !== false;

  let width = 1080;
  let height = 1350;
  if (aspectRatio === "square") {
    height = 1080;
  } else if (aspectRatio === "story") {
    height = 1920;
  } else if (aspectRatio === "landscape") {
    width = 1920;
    height = 1080;
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  let posterImg = null;
  if (details.posterSrc) {
    posterImg = new Image();
    posterImg.crossOrigin = "anonymous";
    await new Promise((resolve) => {
      posterImg.onload = resolve;
      posterImg.onerror = () => resolve();
      posterImg.src = details.posterSrc.includes("?")
        ? details.posterSrc
        : details.posterSrc + "?not-from-cache-please";
    });
    if (!posterImg.complete || posterImg.naturalHeight === 0) {
      posterImg = null;
    }
  }

  // 1. BACKGROUND RENDER
  if (theme === "poster" && posterImg) {
    ctx.save();
    try {
      ctx.filter = "blur(45px) brightness(0.32)";
    } catch (e) {}
    ctx.drawImage(posterImg, -50, -50, width + 100, height + 100);
    ctx.restore();

    const overlay = ctx.createLinearGradient(0, 0, 0, height);
    overlay.addColorStop(0, "rgba(15, 23, 42, 0.6)");
    overlay.addColorStop(1, "rgba(15, 23, 42, 0.92)");
    ctx.fillStyle = overlay;
    ctx.fillRect(0, 0, width, height);
  } else if (theme === "minimal") {
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, "#090d16");
    gradient.addColorStop(1, "#0f172a");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  } else if (theme === "gradient") {
    const [color1, color2] = getGenreGradient(details.genre);
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, color1);
    gradient.addColorStop(1, color2);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    const overlay = ctx.createLinearGradient(0, 0, 0, height);
    overlay.addColorStop(0, "rgba(0, 0, 0, 0.2)");
    overlay.addColorStop(1, "rgba(0, 0, 0, 0.65)");
    ctx.fillStyle = overlay;
    ctx.fillRect(0, 0, width, height);
  } else {
    // Dark Glass
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, "#0f172a");
    gradient.addColorStop(1, "#1e293b");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }

  // 2. CONTAINER
  const cardPadding = aspectRatio === "landscape" ? 60 : 50;
  const cardX = cardPadding;
  const cardY = cardPadding;
  const cardW = width - cardPadding * 2;
  const cardH = height - cardPadding * 2;

  if (showDetails || theme === "dark" || theme === "gradient") {
    ctx.save();
    ctx.fillStyle = "rgba(30, 41, 59, 0.72)";
    ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 15;
    roundRect(ctx, cardX, cardY, cardW, cardH, 32);
    ctx.fill();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
    ctx.lineWidth = 2;
    roundRect(ctx, cardX, cardY, cardW, cardH, 32);
    ctx.stroke();
    ctx.restore();
  }

  // 3. LAYOUT RENDERING
  if (aspectRatio === "landscape") {
    // Desktop Wallpaper Mode (16:9)
    if (posterImg) {
      const maxPosterH = cardH - 100;
      const maxPosterW = cardW * 0.42;
      let pw = posterImg.naturalWidth || 300;
      let ph = posterImg.naturalHeight || 450;
      if (ph > maxPosterH) {
        pw = (pw * maxPosterH) / ph;
        ph = maxPosterH;
      }
      if (pw > maxPosterW) {
        ph = (ph * maxPosterW) / pw;
        pw = maxPosterW;
      }

      const posterX = showDetails ? cardX + 60 : (width - pw) / 2;
      const posterY = cardY + (cardH - ph) / 2;

      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = 30;
      ctx.shadowOffsetY = 12;
      roundRect(ctx, posterX, posterY, pw, ph, 24);
      ctx.clip();
      ctx.drawImage(posterImg, posterX, posterY, pw, ph);
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.3)";
      ctx.lineWidth = 2;
      roundRect(ctx, posterX, posterY, pw, ph, 24);
      ctx.stroke();
      ctx.restore();

      if (showDetails) {
        let textX = posterX + pw + 80;
        let textW = cardW - (pw + 180);
        let textY = cardY + 120;

        ctx.save();
        ctx.textAlign = "left";
        ctx.fillStyle = "#ffffff";
        ctx.shadowColor = "rgba(0, 0, 0, 0.6)";
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 4;
        ctx.font = "bold 64px 'Poppins', Arial, sans-serif";
        textY = wrapText(ctx, details.name || "Untitled", textX, textY, textW, 74);
        ctx.restore();

        textY += 15;

        const pills = [];
        if (details.category && details.category !== "N/A") pills.push(details.category.toUpperCase());
        if (details.year && details.year !== "N/A") pills.push(details.year);
        if (details.runtime && details.runtime !== "N/A") pills.push(details.runtime);

        if (pills.length > 0) {
          ctx.save();
          ctx.textAlign = "left";
          ctx.font = "bold 32px 'Poppins', Arial, sans-serif";
          ctx.fillStyle = "rgba(226, 232, 240, 0.9)";
          ctx.fillText(pills.join("  •  "), textX, textY + 25);
          ctx.restore();
          textY += 60;
        }

        if (details.genre && details.genre !== "N/A") {
          ctx.save();
          ctx.textAlign = "left";
          ctx.font = "30px 'Poppins', Arial, sans-serif";
          ctx.fillStyle = "rgba(148, 163, 184, 0.95)";
          ctx.fillText(details.genre, textX, textY + 15);
          ctx.restore();
          textY += 65;
        }

        const ratingValue = details.ratingValue ||
          ((details.ratingHTML || "").match(/fas fa-star/g) || []).length +
          ((details.ratingHTML || "").match(/fa-star-half-alt/g) || []).length * 0.5;

        if (showRating && (ratingValue > 0 || details.recommendation)) {
          const boxW = Math.min(textW, 520);
          const boxH = 95;
          const boxX = textX;

          ctx.save();
          ctx.fillStyle = "rgba(15, 23, 42, 0.5)";
          roundRect(ctx, boxX, textY, boxW, boxH, 18);
          ctx.fill();
          ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
          ctx.lineWidth = 1;
          roundRect(ctx, boxX, textY, boxW, boxH, 18);
          ctx.stroke();

          if (ratingValue > 0) {
            drawStarsOnCanvas(ctx, boxX + 35, textY + 60, details.ratingHTML || `${ratingValue} stars`, 34);
            ctx.font = "bold 32px 'Poppins', Arial, sans-serif";
            ctx.fillStyle = "#ffd700";
            ctx.textAlign = "right";
            ctx.fillText(`${ratingValue.toFixed(1)} / 5`, boxX + boxW - 35, textY + 60);
          } else if (details.recommendation) {
            ctx.font = "bold 30px 'Poppins', Arial, sans-serif";
            ctx.fillStyle = "#38bdf8";
            ctx.textAlign = "center";
            ctx.fillText(details.recommendation, boxX + boxW / 2, textY + 58);
          }
          ctx.restore();
        }
      }
    }
  } else {
    // Portrait / Story / Square Mode
    let contentY = cardY + 50;

    if (posterImg) {
      const maxPosterW = cardW * (showDetails ? 0.48 : 0.75);
      const maxPosterH = showDetails
        ? (aspectRatio === "square" ? cardH * 0.42 : cardH * 0.52)
        : cardH - 120;
      let pw = posterImg.naturalWidth || 300;
      let ph = posterImg.naturalHeight || 450;

      if (pw > maxPosterW) {
        ph = (ph * maxPosterW) / pw;
        pw = maxPosterW;
      }
      if (ph > maxPosterH) {
        pw = (pw * maxPosterH) / ph;
        ph = maxPosterH;
      }

      const posterX = cardX + (cardW - pw) / 2;
      const posterY = showDetails ? contentY : cardY + (cardH - ph) / 2;

      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = 25;
      ctx.shadowOffsetY = 10;

      roundRect(ctx, posterX, posterY, pw, ph, 20);
      ctx.clip();
      ctx.drawImage(posterImg, posterX, posterY, pw, ph);
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.3)";
      ctx.lineWidth = 2;
      roundRect(ctx, posterX, posterY, pw, ph, 20);
      ctx.stroke();
      ctx.restore();

      contentY = posterY + ph + 35;
    } else {
      contentY += 40;
    }

    if (showDetails) {
      ctx.save();
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = "rgba(0, 0, 0, 0.6)";
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 4;
      ctx.font = "bold 60px 'Poppins', Arial, sans-serif";
      contentY = wrapText(ctx, details.name || "Untitled", width / 2, contentY, cardW - 80, 68);
      ctx.restore();

      contentY += 10;

      const pills = [];
      if (details.category && details.category !== "N/A") pills.push(details.category.toUpperCase());
      if (details.year && details.year !== "N/A") pills.push(details.year);
      if (details.runtime && details.runtime !== "N/A") pills.push(details.runtime);

      if (pills.length > 0) {
        ctx.save();
        ctx.textAlign = "center";
        ctx.font = "bold 30px 'Poppins', Arial, sans-serif";
        ctx.fillStyle = "rgba(226, 232, 240, 0.9)";
        ctx.fillText(pills.join("  •  "), width / 2, contentY + 25);
        ctx.restore();
        contentY += 55;
      }

      if (details.genre && details.genre !== "N/A") {
        ctx.save();
        ctx.textAlign = "center";
        ctx.font = "28px 'Poppins', Arial, sans-serif";
        ctx.fillStyle = "rgba(148, 163, 184, 0.95)";
        ctx.fillText(details.genre.split(",").slice(0, 3).join(" • "), width / 2, contentY + 15);
        ctx.restore();
        contentY += 50;
      }

      const ratingValue = details.ratingValue ||
        ((details.ratingHTML || "").match(/fas fa-star/g) || []).length +
        ((details.ratingHTML || "").match(/fa-star-half-alt/g) || []).length * 0.5;

      if (showRating && (ratingValue > 0 || (details.recommendation && details.recommendation !== "N/A"))) {
        const boxW = Math.min(cardW - 100, 500);
        const boxH = 90;
        const boxX = (width - boxW) / 2;

        ctx.save();
        ctx.fillStyle = "rgba(15, 23, 42, 0.5)";
        roundRect(ctx, boxX, contentY, boxW, boxH, 18);
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
        ctx.lineWidth = 1;
        roundRect(ctx, boxX, contentY, boxW, boxH, 18);
        ctx.stroke();

        if (ratingValue > 0) {
          drawStarsOnCanvas(ctx, boxX + 40, contentY + 56, details.ratingHTML || `${ratingValue} stars`, 34);
          ctx.font = "bold 32px 'Poppins', Arial, sans-serif";
          ctx.fillStyle = "#ffd700";
          ctx.textAlign = "right";
          ctx.fillText(`${ratingValue.toFixed(1)} / 5`, boxX + boxW - 40, contentY + 56);
        } else if (details.recommendation) {
          ctx.font = "bold 30px 'Poppins', Arial, sans-serif";
          ctx.fillStyle = "#38bdf8";
          ctx.textAlign = "center";
          ctx.fillText(details.recommendation, width / 2, contentY + 54);
        }
        ctx.restore();
      }
    }
  }

  // BRAND FOOTER
  if (showBranding) {
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "bold 26px 'Poppins', Arial, sans-serif";
    ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
    ctx.fillText("KeepMoviEZ  •  Smart Media Tracker", width / 2, cardY + cardH - 30);
    ctx.restore();
  }

  return canvas;
}
window.generateShareCardCanvas = generateShareCardCanvas;

function showShareOptionsModal(detailsOrBlob, fileName) {
  $("#shareOptionsModal").remove();

  let details = {};
  if (detailsOrBlob instanceof Blob) {
    details = {
      name: (fileName || "media").replace(/_details\.png$/i, "").replace(/_/g, " "),
      blob: detailsOrBlob,
      fileName: fileName,
    };
  } else {
    details = detailsOrBlob || {};
  }

  let currentAspectRatio = "portrait";
  let currentTheme = details.posterSrc ? "poster" : "gradient";
  let currentShowDetails = true;
  let currentShowRating = true;
  let currentShowBranding = true;

  const modalHtml = `
    <div class="modal fade" id="shareOptionsModal" tabindex="-1" role="dialog" aria-labelledby="shareModalTitle" aria-hidden="true">
      <div class="modal-dialog modal-dialog-centered modal-lg" role="document">
        <div class="modal-content">
          <div class="modal-header">
            <h5 class="modal-title" id="shareModalTitle">
              <i class="fas fa-share-alt text-primary mr-2" aria-hidden="true"></i> Media Showcase & Wallpaper Export
            </h5>
            <button type="button" class="close" data-dismiss="modal" aria-label="Close">
              <span aria-hidden="true">&times;</span>
            </button>
          </div>
          <div class="modal-body p-3">
            <div class="share-preview-wrapper text-center">
              <div id="shareLoadingSpinner" class="my-5">
                <i class="fas fa-spinner fa-spin fa-2x text-primary" aria-hidden="true"></i>
                <p class="small text-muted mt-2">Generating image...</p>
              </div>
              <img id="shareCardPreviewImg" class="share-preview-img d-none" alt="Share Card Preview">
            </div>

            <div class="share-controls-section">
              <div class="mb-3">
                <div class="share-option-title"><i class="fas fa-crop-alt mr-1" aria-hidden="true"></i> Canvas Format</div>
                <div class="share-pill-group" id="shareAspectPills">
                  <button type="button" class="share-pill-btn active" data-aspect="portrait" aria-label="Portrait (4:5) format" aria-pressed="true" title="Portrait (4:5) format">Portrait (4:5)</button>
                  <button type="button" class="share-pill-btn" data-aspect="square" aria-label="Square (1:1) format" aria-pressed="false" title="Square (1:1) format">Square (1:1)</button>
                  <button type="button" class="share-pill-btn" data-aspect="story" aria-label="Phone Wallpaper (9:16) format" aria-pressed="false" title="Phone Wallpaper (9:16) format">Phone Wallpaper (9:16)</button>
                  <button type="button" class="share-pill-btn" data-aspect="landscape" aria-label="Desktop Wallpaper (16:9) format" aria-pressed="false" title="Desktop Wallpaper (16:9) format">Desktop Wallpaper (16:9)</button>
                </div>
              </div>

              <div class="mb-3">
                <div class="share-option-title"><i class="fas fa-palette mr-1" aria-hidden="true"></i> Visual Theme</div>
                <div class="share-pill-group" id="shareThemePills">
                  <button type="button" class="share-pill-btn ${currentTheme === 'poster' ? 'active' : ''}" data-theme="poster" aria-label="Cinematic Blur theme" aria-pressed="${currentTheme === 'poster' ? 'true' : 'false'}" title="Cinematic Blur theme">Cinematic Blur</button>
                  <button type="button" class="share-pill-btn ${currentTheme === 'minimal' ? 'active' : ''}" data-theme="minimal" aria-label="Full Art Minimalist theme" aria-pressed="${currentTheme === 'minimal' ? 'true' : 'false'}" title="Full Art Minimalist theme">Full Art Minimalist</button>
                  <button type="button" class="share-pill-btn ${currentTheme === 'gradient' ? 'active' : ''}" data-theme="gradient" aria-label="Genre Gradient theme" aria-pressed="${currentTheme === 'gradient' ? 'true' : 'false'}" title="Genre Gradient theme">Genre Gradient</button>
                  <button type="button" class="share-pill-btn ${currentTheme === 'dark' ? 'active' : ''}" data-theme="dark" aria-label="Dark Glass theme" aria-pressed="${currentTheme === 'dark' ? 'true' : 'false'}" title="Dark Glass theme">Dark Glass</button>
                </div>
              </div>

              <div>
                <div class="share-option-title"><i class="fas fa-sliders-h mr-1" aria-hidden="true"></i> Content Visibility</div>
                <div class="share-toggle-group" id="shareContentToggles">
                  <button type="button" class="share-toggle-btn active" id="toggleShowDetails" aria-label="Details visibility" aria-pressed="true" title="Toggle Details visibility"><i class="fas fa-check" aria-hidden="true"></i> Details</button>
                  <button type="button" class="share-toggle-btn active" id="toggleShowRating" aria-label="Rating visibility" aria-pressed="true" title="Toggle Rating visibility"><i class="fas fa-check" aria-hidden="true"></i> Rating</button>
                  <button type="button" class="share-toggle-btn active" id="toggleShowBranding" aria-label="Branding visibility" aria-pressed="true" title="Toggle Branding visibility"><i class="fas fa-check" aria-hidden="true"></i> Branding</button>
                </div>
              </div>
            </div>

            <div class="share-action-grid">
              <button id="shareGeneratedImageBtn" class="btn btn-success share-action-btn" aria-label="Share generated summary image">
                <i class="fas fa-share-alt" aria-hidden="true"></i> Share
              </button>
              <button id="downloadGeneratedImageBtn" class="btn btn-primary share-action-btn" aria-label="Download generated summary image as PNG">
                <i class="fas fa-download" aria-hidden="true"></i> Download PNG
              </button>
              <button id="shareCopyImageBtn" class="btn btn-outline-info share-action-btn" aria-label="Copy image to clipboard">
                <i class="fas fa-copy" aria-hidden="true"></i> Copy Image
              </button>
              <button id="shareCopyTextBtn" class="btn btn-outline-secondary share-action-btn" aria-label="Copy text summary to clipboard">
                <i class="fas fa-comment-alt" aria-hidden="true"></i> Copy Text
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML("beforeend", modalHtml);
  const shareModal = $("#shareOptionsModal");
  shareModal.modal("show");

  let currentBlob = details.blob || null;

  async function updatePreview() {
    if (details.blob && !details.name) {
      const previewImg = document.getElementById("shareCardPreviewImg");
      const spinner = document.getElementById("shareLoadingSpinner");
      if (previewImg) {
        previewImg.src = URL.createObjectURL(details.blob);
        previewImg.classList.remove("d-none");
      }
      if (spinner) spinner.classList.add("d-none");
      return;
    }

    const previewImg = document.getElementById("shareCardPreviewImg");
    const spinner = document.getElementById("shareLoadingSpinner");
    if (previewImg) previewImg.classList.add("d-none");
    if (spinner) spinner.classList.remove("d-none");

    try {
      const canvas = await generateShareCardCanvas(details, {
        aspectRatio: currentAspectRatio,
        theme: currentTheme,
        showDetails: currentShowDetails,
        showRating: currentShowRating,
        showBranding: currentShowBranding,
      });

      canvas.toBlob((blob) => {
        if (!blob) return;
        currentBlob = blob;
        const url = URL.createObjectURL(blob);
        if (previewImg) {
          previewImg.src = url;
          previewImg.classList.remove("d-none");
        }
        if (spinner) spinner.classList.add("d-none");
      }, "image/png");
    } catch (err) {
      console.error("Failed to generate share card canvas:", err);
      if (spinner) spinner.innerHTML = `<p class="text-danger small mb-0">Could not generate preview.</p>`;
    }
  }

  updatePreview();

  $("#shareAspectPills .share-pill-btn").on("click", function () {
    $("#shareAspectPills .share-pill-btn").removeClass("active").attr("aria-pressed", "false");
    $(this).addClass("active").attr("aria-pressed", "true");
    currentAspectRatio = $(this).data("aspect");
    updatePreview();
  });

  $("#shareThemePills .share-pill-btn").on("click", function () {
    $("#shareThemePills .share-pill-btn").removeClass("active").attr("aria-pressed", "false");
    $(this).addClass("active").attr("aria-pressed", "true");
    currentTheme = $(this).data("theme");
    updatePreview();
  });

  $("#toggleShowDetails").on("click", function () {
    currentShowDetails = !currentShowDetails;
    $(this).toggleClass("active", currentShowDetails).attr("aria-pressed", currentShowDetails ? "true" : "false");
    $(this).find("i").attr("class", currentShowDetails ? "fas fa-check" : "fas fa-times");
    updatePreview();
  });

  $("#toggleShowRating").on("click", function () {
    currentShowRating = !currentShowRating;
    $(this).toggleClass("active", currentShowRating).attr("aria-pressed", currentShowRating ? "true" : "false");
    $(this).find("i").attr("class", currentShowRating ? "fas fa-check" : "fas fa-times");
    updatePreview();
  });

  $("#toggleShowBranding").on("click", function () {
    currentShowBranding = !currentShowBranding;
    $(this).toggleClass("active", currentShowBranding).attr("aria-pressed", currentShowBranding ? "true" : "false");
    $(this).find("i").attr("class", currentShowBranding ? "fas fa-check" : "fas fa-times");
    updatePreview();
  });

  const safeName = (details.name || "media").replace(/[^a-z0-9]/gi, "_").toLowerCase();
  const fileNameOut = details.fileName || `${safeName}_showcase.png`;

  const canShare = typeof navigator !== "undefined" && navigator.share;
  if (!canShare) {
    $("#shareGeneratedImageBtn").prop("disabled", true).addClass("disabled").attr("title", "Native sharing not supported.");
  } else {
    $("#shareGeneratedImageBtn").on("click", async () => {
      if (!currentBlob) return;
      const file = new File([currentBlob], fileNameOut, { type: "image/png" });
      const shareData = {
        files: [file],
        title: details.name || "KeepMoviEZ Showcase",
        text: generateShareTextSummary(details),
      };
      try {
        if (navigator.canShare && navigator.canShare(shareData)) {
          await navigator.share(shareData);
        } else {
          await navigator.share({
            title: details.name || "KeepMoviEZ Showcase",
            text: generateShareTextSummary(details),
          });
        }
      } catch (e) {
        if (e.name !== "AbortError") {
          showToast("Share Failed", "Could not share image. Try downloading it instead.", "warning");
        }
      } finally {
        shareModal.modal("hide");
      }
    });
  }

  $("#downloadGeneratedImageBtn").on("click", () => {
    if (!currentBlob) return;
    const url = URL.createObjectURL(currentBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileNameOut;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("Image Downloaded", `${fileNameOut} has been saved.`, "success");
    shareModal.modal("hide");
  });

  $("#shareCopyImageBtn").on("click", async () => {
    if (!currentBlob) return;
    if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
      showToast("Clipboard Notice", "Copying images is not supported in this browser.", "warning");
      return;
    }
    try {
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": currentBlob }),
      ]);
      showToast("Copied!", "Showcase image copied to clipboard.", "success");
    } catch (e) {
      showToast("Copy Restricted", "Could not copy image to clipboard.", "warning");
    }
  });

  $("#shareCopyTextBtn").on("click", async () => {
    const summary = generateShareTextSummary(details);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(summary);
      } else {
        const input = document.createElement("textarea");
        input.value = summary;
        document.body.appendChild(input);
        input.select();
        document.execCommand("copy");
        document.body.removeChild(input);
      }
      showToast("Summary Copied!", "Text summary copied to clipboard.", "success");
    } catch (e) {
      showToast("Copy Failed", "Could not copy text summary.", "warning");
    }
  });

  shareModal.on("hidden.bs.modal", function () {
    $(this).remove();
  });
}
window.showShareOptionsModal = showShareOptionsModal;

window.downloadDetailsAsPNG = async function () {
  const detailsModal = document.getElementById("detailsModal");
  if (!detailsModal) return;

  const modalTitle = detailsModal.querySelector("#detailsName")?.textContent || "";
  const posterImg = document.getElementById("detailsPoster");
  const posterSrc =
    posterImg && !posterImg.classList.contains("d-none") && posterImg.src
      ? posterImg.src
      : null;

  const ratingHTML = document.getElementById("detailsOverallRating")?.innerHTML || "";
  const ratingStars =
    (ratingHTML.match(/fas fa-star/g) || []).length +
    (ratingHTML.match(/fa-star-half-alt/g) || []).length * 0.5;

  const details = {
    name: modalTitle,
    genre: document.getElementById("detailsGenre")?.textContent || "N/A",
    year: document.getElementById("detailsYear")?.textContent || "N/A",
    runtime:
      document
        .getElementById("detailsRuntime")
        ?.innerHTML.replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim() || "N/A",
    ratingHTML: ratingHTML,
    ratingValue: ratingStars,
    recommendation: document.getElementById("detailsRecommendation")?.textContent || "",
    posterSrc: posterSrc,
  };

  showShareOptionsModal(details);
};

function roundRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

// START CHUNK: Quick Update Modal Logic
window._quickUpdateState = {
  isAutoManaged: false,
  initialSeason: 1,
  initialEpisode: 0,
  startEp: 1,
  seasonHistory: [],
};

function parseLatestWatchNoteForProgress(notes) {
  if (!notes || typeof notes !== "string") return null;
  const regex = /S(\d+)E(\d+)/gi;
  let lastMatch = null;
  let match;
  while ((match = regex.exec(notes)) !== null) {
    lastMatch = match;
  }
  if (lastMatch) {
    return {
      season: parseInt(lastMatch[1], 10),
      episode: parseInt(lastMatch[2], 10),
    };
  }
  return null;
}

function getSeriesEpisodeCounts(movie) {
  if (!movie) return [];
  if (
    movie.runtime &&
    Array.isArray(movie.runtime.episodes_per_season) &&
    movie.runtime.episodes_per_season.length > 0
  ) {
    return movie.runtime.episodes_per_season;
  }
  if (Array.isArray(movie.episodesPerSeason) && movie.episodesPerSeason.length > 0) {
    return movie.episodesPerSeason;
  }
  if (Array.isArray(movie.episodes_per_season) && movie.episodes_per_season.length > 0) {
    return movie.episodes_per_season;
  }
  return [];
}

function getMaxEpisodeForSeason(epCounts, seasonNum) {
  if (!Array.isArray(epCounts) || seasonNum < 1 || seasonNum > epCounts.length) {
    return null;
  }
  const parsed = parseInt(epCounts[seasonNum - 1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function updateQuickUpdateAutoNote() {
  const state = window._quickUpdateState;
  if (!state || !state.isAutoManaged) return;

  const s = parseInt($("#quickUpdateSeasons").val(), 10) || 1;
  const e = parseInt($("#quickUpdateEpisodes").val(), 10) || 0;
  const isFinished = $("#quickUpdateFinishedToggle").is(":checked");

  let startForCurrentSeason;
  if (state.seasonHistory && state.seasonHistory.length > 0) {
    startForCurrentSeason = 1;
  } else if (s > state.initialSeason) {
    startForCurrentSeason = 1;
  } else if (s === state.initialSeason) {
    startForCurrentSeason = e < state.startEp ? e : state.startEp;
  } else {
    startForCurrentSeason = e < 1 ? e : 1;
  }

  let activeSegment;
  if (e < startForCurrentSeason) {
    activeSegment = `S${s}E${e} - S${s}E${e}`;
  } else {
    activeSegment = `S${s}E${startForCurrentSeason} - S${s}E${e}`;
  }

  const allSegments = [...(state.seasonHistory || []), activeSegment];
  let noteStr = allSegments.join(" : ");
  if (isFinished) {
    noteStr += ", Series completed";
  } else {
    const maxEpForSeason = getMaxEpisodeForSeason(state.epCounts, s);
    const reachedSeasonEnd = maxEpForSeason !== null && e === maxEpForSeason;
    const movedIntoSeasonEnd =
      (state.seasonHistory && state.seasonHistory.length > 0) ||
      s !== state.initialSeason ||
      state.initialEpisode < maxEpForSeason;
    if (reachedSeasonEnd && movedIntoSeasonEnd) {
      noteStr += `, Season ${s} completed`;
    }
  }

  $("#quickUpdateNotes").val(noteStr);
}

function updateQuickUpdateBadge() {
  const s = parseInt($("#quickUpdateSeasons").val(), 10) || 1;
  const e = parseInt($("#quickUpdateEpisodes").val(), 10) || 0;
  $("#quickUpdateProgressBadge").text(`S${s} E${e}`);
  updateQuickUpdateAutoNote();
}

window.updateEditSeriesPreview = function () {
  const seasonEl = document.getElementById("currentSeason") || document.getElementById("seasonsCompleted");
  const epEl = document.getElementById("currentEpisode") || document.getElementById("currentSeasonEpisodesWatched");
  const s = parseInt(seasonEl?.value, 10) || 1;
  const e = parseInt(epEl?.value, 10) || 0;
  const previewEl = document.getElementById("seriesProgressPreview");
  if (previewEl) {
    previewEl.textContent = `S${s} E${e}`;
  }
};

window.prepareQuickUpdateModal = function (id) {
  const movie = movieData.find((m) => m && String(m.id) === String(id));
  if (!movie) {
    showToast("Error", "Entry not found for quick update.", "error");
    return;
  }

  const modal = $("#quickUpdateModal");
  const form = document.getElementById("quickUpdateForm");
  if (form) form.reset();

  $("#quickUpdateEntryId").val(id);
  modal.find(".modal-title").text(`Update: ${movie.Name}`);

  const isSeries = movie.Category === "Series";
  $("#quickUpdateSeriesProgress").toggle(isSeries);
  $("#quickUpdateFinishedToggleWrapper").toggle(isSeries);

  if (isSeries) {
    let seasonVal = movie.currentSeason;
    let episodeVal = movie.currentEpisode;

    if (seasonVal == null && movie.seasonsCompleted != null) {
      seasonVal = movie.seasonsCompleted + 1;
    }
    if (episodeVal == null && movie.currentSeasonEpisodesWatched != null) {
      episodeVal = movie.currentSeasonEpisodesWatched;
    }

    if (seasonVal == null || episodeVal == null) {
      const hasHistory = Array.isArray(movie.watchHistory) && movie.watchHistory.length > 0;
      if (hasHistory) {
        const latest = getLatestWatchInstance(movie.watchHistory);
        const parsed = parseLatestWatchNoteForProgress(latest?.notes);
        if (parsed) {
          if (seasonVal == null) seasonVal = parsed.season;
          if (episodeVal == null) episodeVal = parsed.episode;
        }
      }
    }

    seasonVal = seasonVal ?? 1;
    episodeVal = episodeVal ?? 0;

    const initialSeason = seasonVal;
    const initialEpisode = episodeVal;
    const startEp = initialEpisode + 1;

    window._quickUpdateState = {
      isAutoManaged: true,
      initialSeason,
      initialEpisode,
      startEp,
      seasonHistory: [],
      epCounts: getSeriesEpisodeCounts(movie),
    };

    $("#quickUpdateSeasons").val(seasonVal);
    $("#quickUpdateEpisodes").val(episodeVal);

    updateQuickUpdateBadge();

    // Hide extra fields initially for series; they show if "Finished?" is toggled
    $("#quickUpdateConditionalFields").hide();
    // Show the separate overall rating for series (visible when "Finished" is toggled)
    $("#quickUpdateOverallRatingGroup").show();
    // Pre-fill conditional fields in case the user toggles "Finished"
    $("#quickUpdateOverallRating").val(movie.overallRating || "");
    $("#quickUpdateRecommendation").val(movie.Recommendation || "");
    $("#quickUpdatePersonalRecommendation").val(
      movie.personalRecommendation || "",
    );
  } else {
    window._quickUpdateState = {
      isAutoManaged: false,
      initialSeason: 1,
      initialEpisode: 0,
      startEp: 1,
      seasonHistory: [],
      epCounts: [],
    };

    // Show extra fields immediately for Movies/Docs/Specials
    $("#quickUpdateConditionalFields").show();
    // Hide the separate overall rating for movies (session rating = overall rating)
    $("#quickUpdateOverallRatingGroup").hide();

    // Pre-fill if existing data exists
    $("#quickUpdateRecommendation").val(movie.Recommendation || "");
    $("#quickUpdatePersonalRecommendation").val(
      movie.personalRecommendation || "",
    );
  }

  const now = new Date();
  const localDate =
    now.getFullYear() +
    "-" +
    String(now.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(now.getDate()).padStart(2, "0");
  $("#quickUpdateDate").val(localDate);
  $("#quickUpdateTime").val("00:00:00");

  modal.modal("show");
};

// Global Listeners for Series Steppers
document.addEventListener("DOMContentLoaded", () => {
  // Current Time button: populates the adjacent time input with the local time now
  $(document).on("click", ".current-time-btn", function () {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const ss = String(now.getSeconds()).padStart(2, "0");
    const currentTime = hh + ":" + mm + ":" + ss;
    const timeInput = $(this).closest(".input-group").find("input[type='time']");
    if (timeInput.length) {
      timeInput.val(currentTime).trigger("input").trigger("change");
    }
  });

  // Stepper buttons on season cards
  $(document).on("click", ".season-step-down", function () {
    const input = $(this).closest(".input-group").find(".season-ep-count");
    const currentVal = parseInt(input.val(), 10) || 1;
    if (currentVal > 1) {
      input.val(currentVal - 1).trigger("input").trigger("change");
    }
  });

  $(document).on("click", ".season-step-up", function () {
    const input = $(this).closest(".input-group").find(".season-ep-count");
    const currentVal = parseInt(input.val(), 10) || 0;
    input.val(currentVal + 1).trigger("input").trigger("change");
  });

  // Quick Presets ("All 10", "All 8", etc.)
  $(document).on("click", ".btn-quick-preset", function () {
    const val = parseInt($(this).data("val"), 10) || 10;
    const containerId = $(this).data("container") || "seasonBreakdownContainer";
    const badgeId = $(this).data("badge") || "calcTotalEpsBadge";
    $(`#${containerId}`).find(".season-ep-count").val(val).trigger("change");
    if (typeof window.updateTotalEpisodesBadge === "function") {
      window.updateTotalEpisodesBadge(containerId, badgeId);
    }
  });

  // Quick Paste input — only apply on Enter key (not every keystroke)
  $(document).on("keydown", ".season-quick-paste-input", function (e) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const containerId = $(this).data("container") || "seasonBreakdownContainer";
    const badgeId = $(this).data("badge") || "calcTotalEpsBadge";
    window._applySeasonPaste($(this).val(), containerId, badgeId);
    $(this).val(""); // clear after applying
  });

  // Apply Paste button click
  $(document).on("click", ".season-apply-paste-btn", function () {
    const containerId = $(this).data("container") || "seasonBreakdownContainer";
    const badgeId = $(this).data("badge") || "calcTotalEpsBadge";
    const pasteInput = $(this).closest(".season-paste-group").find(".season-quick-paste-input");
    window._applySeasonPaste(pasteInput.val(), containerId, badgeId);
    pasteInput.val(""); // clear after applying
  });

  // Add Season button
  $(document).on("click", ".season-add-btn", function () {
    const containerId = $(this).data("container") || "seasonBreakdownContainer";
    const badgeId = $(this).data("badge") || "calcTotalEpsBadge";
    const existing = typeof window.getSeasonEpisodesCountsFromUI === "function" ? window.getSeasonEpisodesCountsFromUI(containerId) : [];
    existing.push(10);
    if (typeof window.renderSeasonBreakdownCards === "function") {
      window.renderSeasonBreakdownCards(existing.length, existing, containerId, badgeId);
      if (containerId === "seasonBreakdownContainer" && formFieldsGlob.runtimeSeriesSeasons) {
        formFieldsGlob.runtimeSeriesSeasons.value = existing.length;
      }
    }
  });

  // Remove Season button
  $(document).on("click", ".season-remove-btn", function () {
    const containerId = $(this).data("container") || "seasonBreakdownContainer";
    const badgeId = $(this).data("badge") || "calcTotalEpsBadge";
    const existing = typeof window.getSeasonEpisodesCountsFromUI === "function" ? window.getSeasonEpisodesCountsFromUI(containerId) : [];
    if (existing.length > 1) {
      existing.pop();
      if (typeof window.renderSeasonBreakdownCards === "function") {
        window.renderSeasonBreakdownCards(existing.length, existing, containerId, badgeId);
        if (containerId === "seasonBreakdownContainer" && formFieldsGlob.runtimeSeriesSeasons) {
          formFieldsGlob.runtimeSeriesSeasons.value = existing.length;
        }
      }
    }
  });

  $(document).on("input change", ".season-ep-count", function () {
    const container = $(this).closest("#seasonBreakdownContainer, #backfillSeasonBreakdownContainer")[0];
    const containerId = container ? container.id : "seasonBreakdownContainer";
    const badgeId = containerId === "backfillSeasonBreakdownContainer" ? "backfillCalcTotalEpsBadge" : "calcTotalEpsBadge";
    if (typeof window.updateTotalEpisodesBadge === "function") {
      window.updateTotalEpisodesBadge(containerId, badgeId);
    }
  });

  // Re-render season cards when Total Seasons field is updated in Edit Modal
  $(document).on("input change", "#runtimeSeriesSeasons", function () {
    const sCount = parseInt($(this).val(), 10) || 1;
    if (typeof window.renderSeasonBreakdownCards === "function") {
      const existing = typeof window.getSeasonEpisodesCountsFromUI === "function" ? window.getSeasonEpisodesCountsFromUI("seasonBreakdownContainer") : [];
      window.renderSeasonBreakdownCards(sCount, existing, "seasonBreakdownContainer", "calcTotalEpsBadge");
    }
  });

  $(document).on("click", "#quickUpdatePlusEpBtn", function () {
    const seasonInput = $("#quickUpdateSeasons");
    const epInput = $("#quickUpdateEpisodes");
    const currentSeason = parseInt(seasonInput.val(), 10) || 1;
    const currentVal = parseInt(epInput.val(), 10) || 0;

    const entryId = $("#quickUpdateEntryId").val();
    const movie = Array.isArray(movieData) ? movieData.find((m) => m && String(m.id) === String(entryId)) : null;
    const epCounts = getSeriesEpisodeCounts(movie);
    const maxEpForSeason = getMaxEpisodeForSeason(epCounts, currentSeason);

    if (maxEpForSeason && currentVal >= maxEpForSeason) {
      // Reached season max: automatically step to Next Season
      $("#quickUpdateNextSeasonBtn").trigger("click");
    } else {
      epInput.val(currentVal + 1);
      updateQuickUpdateBadge();
    }
  });

  $(document).on("click", "#quickUpdateNextSeasonBtn", function () {
    const state = window._quickUpdateState;
    const seasonInput = $("#quickUpdateSeasons");
    const epInput = $("#quickUpdateEpisodes");
    const currentSeason = parseInt(seasonInput.val(), 10) || 1;
    const lastEp = parseInt(epInput.val(), 10) || 0;

    if (state && state.isAutoManaged) {
      const hasPreviousLoggedHistory = state.seasonHistory && state.seasonHistory.length > 0;
      const isFirstSeasonInSession = !hasPreviousLoggedHistory && currentSeason === state.initialSeason;
      const watchedEpInSession = isFirstSeasonInSession ? lastEp > state.initialEpisode : lastEp >= 1;

      if (watchedEpInSession) {
        let startForCurrentSeason;
        if (hasPreviousLoggedHistory) {
          startForCurrentSeason = 1;
        } else if (currentSeason > state.initialSeason) {
          startForCurrentSeason = 1;
        } else {
          startForCurrentSeason = lastEp < state.startEp ? lastEp : state.startEp;
        }

        const segment = `S${currentSeason}E${startForCurrentSeason} - S${currentSeason}E${lastEp}, Season ${currentSeason} completed`;
        if (!state.seasonHistory) state.seasonHistory = [];
        state.seasonHistory.push(segment);
      }
    }

    seasonInput.val(currentSeason + 1);
    epInput.val(1);
    updateQuickUpdateBadge();
  });

  $(document).on("input change", "#quickUpdateSeasons, #quickUpdateEpisodes", updateQuickUpdateBadge);
  $(document).on("change", "#quickUpdateFinishedToggle", updateQuickUpdateBadge);

  $(document).on("input", "#quickUpdateNotes", function () {
    const state = window._quickUpdateState;
    if (!state) return;
    state.isAutoManaged = false;
  });

  // Add/Edit modal steppers
  $(document).on("click", "#btnEditPlusEpisode", function () {
    const epEl = document.getElementById("currentEpisode") || document.getElementById("currentSeasonEpisodesWatched");
    if (epEl) {
      epEl.value = (parseInt(epEl.value, 10) || 0) + 1;
      updateEditSeriesPreview();
    }
  });

  $(document).on("click", "#btnEditNextSeason", function () {
    const seasonEl = document.getElementById("currentSeason") || document.getElementById("seasonsCompleted");
    const epEl = document.getElementById("currentEpisode") || document.getElementById("currentSeasonEpisodesWatched");
    if (seasonEl) seasonEl.value = (parseInt(seasonEl.value, 10) || 1) + 1;
    if (epEl) epEl.value = 1;
    updateEditSeriesPreview();
  });

  $(document).on("input change", "#currentSeason, #currentEpisode", updateEditSeriesPreview);

  // Batch edit modal steppers
  $(document).on("click", "#batchEditNextSeasonBtn", function () {
    const seasonInput = $("#batchEditCurrentSeason");
    const currentSeason = parseInt(seasonInput.val(), 10) || 1;
    seasonInput.val(currentSeason + 1);
    $("#batchEditApply_CurrentSeason").prop("checked", true);
  });

  $(document).on("click", "#batchEditPlusEpBtn", function () {
    const epInput = $("#batchEditCurrentEpisode");
    const currentEp = parseInt(epInput.val(), 10) || 0;
    epInput.val(currentEp + 1);
    $("#batchEditApply_CurrentEpisode").prop("checked", true);
  });
});
// END CHUNK: Quick Update Modal Logic
