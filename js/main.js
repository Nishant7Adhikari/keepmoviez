/* main.js */
//START CHUNK: 1: Application Entry Point
document.addEventListener("DOMContentLoaded", () => {
  // --- Initial Setup ---
  if (typeof initializeDOMElements === "function") {
    initializeDOMElements();
  } else {
    document.body.innerHTML =
      '<p style="color:red; text-align:center; padding-top: 20px;">Critical Error: Application UI cannot be initialized.</p>';
    return;
  }
  if (typeof showLoading === "function") {
    showLoading("Initializing application...");
  }

  //START CHUNK: 2: Theme & Sync Settings Setup
  const menuThemeToggleBtn = document.getElementById("menuThemeToggleBtn");
  const body = document.body;
  const LIGHT_THEME = "light-theme";
  const DARK_THEME = "dark-theme";
  const THEME_STORAGE_KEY = "currentTheme";

  // Theme Init
  const savedTheme = localStorage.getItem(THEME_STORAGE_KEY) || LIGHT_THEME;
  body.classList.add(savedTheme);
  if (menuThemeToggleBtn) {
    const themeIcon = menuThemeToggleBtn.querySelector("i");
    if (themeIcon)
      themeIcon.className = `fas ${savedTheme === DARK_THEME ? "fa-moon" : "fa-sun"} mr-2`;
  }

  // --- MODIFIED: Sync Mode Init (Namespaced) ---
  const getLocalSyncModeKey = () => window.currentSupabaseUser ? window.currentSupabaseUser.id + "_sync_mode" : "keepmoviez_sync_mode";
  // Default to 'strict_privacy' if not set
  let currentSyncMode = localStorage.getItem(getLocalSyncModeKey()) || "strict_privacy";

  window.refreshSyncModeGlobal = () => {
    currentSyncMode = localStorage.getItem(getLocalSyncModeKey()) || "strict_privacy";
    if (typeof updateSyncUI === "function") updateSyncUI();
    if (typeof updateCustomSyncUI === "function") updateCustomSyncUI();
  };

  // Function to Update UI based on Sync Mode
  const updateSyncUI = () => {
    const syncBtn = document.getElementById("menuSyncDataBtn");
    const badge = document.getElementById("menuSyncModeBadge");

    // Update Badge Text & Color
    if (badge) {
      let label = "Manual";
      let badgeClass = "badge-secondary";

      if (currentSyncMode === "normal") {
        label = "Auto-Sync";
        badgeClass = "badge-info";
      } else if (currentSyncMode === "strict_privacy") {
        label = "Privacy";
        badgeClass = "badge-dark";
      }

      badge.textContent = label;
      badge.className = `badge badge-pill ${badgeClass} ml-1`;
    }

    if (syncBtn) {
      if (currentSyncMode === "normal") {
        syncBtn.classList.remove("d-flex");
        syncBtn.style.setProperty("display", "none", "important");
      } else {
        if (!syncBtn.classList.contains("d-flex"))
          syncBtn.classList.add("d-flex");
        syncBtn.style.removeProperty("display"); // Remove inline override
        syncBtn.style.display = ""; // Reset to default (flex via class)
      }
    }

    // Update Radio Buttons in Settings Modal (to match current state)
    const radio = document.querySelector(
      `input[name="syncMode"][value="${currentSyncMode}"]`,
    );
    if (radio) radio.checked = true;
  };

  // Initialize UI immediately
  updateSyncUI();
  // --- Modal History / Back Navigation ---
  // Keeps a lightweight stack of modal ids to allow "back" navigation between modals
  window.modalHistory = {
    stack: [],
    navigating: false,
    preserveOnHide: new Set(),
    push(id) {
      if (!this.navigating && id) this.stack.push(id);
    },
    pop() {
      return this.stack.pop();
    },
    peek() {
      return this.stack.length ? this.stack[this.stack.length - 1] : null;
    },
    previous() {
      return this.stack.length > 1 ? this.stack[this.stack.length - 2] : null;
    },
    clear() {
      this.stack = [];
    },
  };

  window.preserveModalForBackNavigation = function (modalSelector) {
    if (!modalSelector || !window.modalHistory?.preserveOnHide) return;
    window.modalHistory.preserveOnHide.add(modalSelector);
  };

  // Add / remove back button when modals show
  $(document).on("show.bs.modal", ".modal", function (e) {
    const id = this.id ? `#${this.id}` : null;
    if (window.modalHistory.navigating) {
      // If we are programmatically navigating back, ignore pushing
      setTimeout(() => {
        window.modalHistory.navigating = false;
      }, 50);
    } else {
      if (id) window.modalHistory.push(id);
    }
    // update back button appearance for this modal header
    updateModalBackButton(this);
  });

  // Clean up stack on hide
  $(document).on("hidden.bs.modal", ".modal", function (e) {
    const id = this.id ? `#${this.id}` : null;
    if (!id) return;
    if (window.modalHistory.preserveOnHide.has(id)) {
      window.modalHistory.preserveOnHide.delete(id);
      return;
    }
    // remove trailing instances of this id from the stack
    while (window.modalHistory.stack.length && window.modalHistory.peek() === id) {
      window.modalHistory.pop();
    }
    if ($(".modal.show").length === 0 && !window.modalHistory.navigating) {
      window.modalHistory.clear();
    }
  });

  // --- Modal-Gated Sync (Sync-Hold) Lifecycle Management ---
  window.isModalSyncHold = false;
  window.isModalTransitioning = false;

  $(document).on(
    "show.bs.modal",
    "#entryModal, #quickUpdateModal, #backfillModal, #batchEditModal, #confirmDeleteModal, #hideTitlesModal, #hiddenTitlesModal",
    function () {
      window.isModalSyncHold = true;
      window.isModalTransitioning = false;
    },
  );

  $(document).on(
    "hidden.bs.modal",
    "#entryModal, #quickUpdateModal, #backfillModal, #batchEditModal, #confirmDeleteModal, #hideTitlesModal, #hiddenTitlesModal",
    function () {
      if (window.isModalTransitioning) return;
      setTimeout(() => {
        if (
          !window.isModalTransitioning &&
          $(
            "#entryModal.show, #quickUpdateModal.show, #backfillModal.show, #batchEditModal.show, #confirmDeleteModal.show, #hideTitlesModal.show, #hiddenTitlesModal.show",
          ).length === 0
        ) {
          if (typeof window.releaseModalSyncHoldAndFlush === "function") {
            window.releaseModalSyncHoldAndFlush();
          }
        }
      }, 100);
    },
  );

  function updateModalBackButton(modalEl) {
    const $modal = $(modalEl);
    const $header = $modal.find(".modal-header").first();
    const hasPreviousModal = window.modalHistory.stack.length > 1;

    // Clean old back controls first
    $modal.find(".modal-back-button").remove();
    $modal.find(".details-modal-back-btn").remove();
    $header.removeClass("has-modal-back");

    // Standard Bootstrap headers
    if ($header && $header.length > 0) {
      if (hasPreviousModal) {
        $header.addClass("has-modal-back");
        const $btn = $(
          '<button type="button" class="modal-back-button btn btn-link p-0" title="Back" aria-label="Back"><span class="modal-back-icon" aria-hidden="true">←</span></button>',
        );
        const $title = $header.find(".modal-title").first();
        if ($title.length > 0) {
          $title.before($btn);
        } else {
          $header.prepend($btn);
        }
        $btn.on("click", function (ev) {
          ev.preventDefault();
          navigateBackFromModal(modalEl);
        });
      }
      return;
    }

    // Custom Details modal (no .modal-header in markup)
    if (modalEl.id === "detailsModal") {
      const $content = $modal.find(".details-modal-content").first();
      if (!$content || $content.length === 0 || !hasPreviousModal) return;
      const $detailsBackBtn = $(
        '<button type="button" class="details-modal-back-btn" title="Back" aria-label="Back"><span aria-hidden="true">←</span></button>',
      );
      $detailsBackBtn.on("click", function (ev) {
        ev.preventDefault();
        navigateBackFromModal(modalEl);
      });
      $content.prepend($detailsBackBtn);
    }
  }

  function navigateBackFromModal(currentModalEl) {
    const curId = currentModalEl.id ? `#${currentModalEl.id}` : null;
    // Pop current if it's on top
    if (curId && window.modalHistory.peek() === curId) {
      window.modalHistory.pop();
    }
    const prev = window.modalHistory.peek();
    if (prev) {
      window.modalHistory.navigating = true;
      // hide current and show previous after a short delay
      $(currentModalEl).modal("hide");
      setTimeout(() => {
        $(prev).modal("show");
      }, 180);
    }
  }
  //END CHUNK: 2: Theme & Sync Settings Setup

  //START CHUNK: 3: Off-Canvas Menu Logic
  const appMenu = document.getElementById("appMenu");
  const appMenuBackdrop = document.getElementById("appMenuBackdrop");
  const navbarToggler = document.querySelector(
    '.navbar-toggler[data-target="#appMenu"]',
  );
  const menuCloseButton = appMenu
    ? appMenu.querySelector(".offcanvas-header .close")
    : null;

  const openMenu = () => {
    if (!appMenu || !appMenuBackdrop) return;
    appMenu.classList.add("show");
    appMenuBackdrop.classList.add("show");
    document.body.style.overflow = "hidden";

    // Sync menu email and Login vs Logout buttons
    if (typeof window.updateMenuAuthDisplay === "function") {
      window.updateMenuAuthDisplay();
    } else {
      document.getElementById("menuLoggedInUserEmail").textContent =
        currentSupabaseUser?.email || "Guest (Local Mode)";
      const loginBtn = document.getElementById("menuSupabaseLoginBtn");
      const logoutBtn = document.getElementById("menuSupabaseLogoutBtn");
      if (currentSupabaseUser) {
        if (loginBtn) loginBtn.style.display = "none";
        if (logoutBtn) logoutBtn.style.display = "block";
      } else {
        if (loginBtn) loginBtn.style.display = "block";
        if (logoutBtn) logoutBtn.style.display = "none";
      }
    }

    // Seasonal Year in Review availability (Dec 15 - Jan 15 inclusive)
    if (typeof window.updateYearInReviewMenuVisibility === "function") {
      window.updateYearInReviewMenuVisibility();
    }

    const isOnline = navigator.onLine;
    const onlineIndicator = document.getElementById(
      "menuOnlineStatusIndicator",
    );
    onlineIndicator.textContent = isOnline ? "Online" : "Offline";
    onlineIndicator.className = `badge badge-pill ${isOnline ? "badge-success" : "badge-danger"}`;

    // Update Last Synced Text
    const lastSyncedText = document.getElementById("lastSyncedText");
    const lastTime = localStorage.getItem("last_synced_time");
    if (lastSyncedText) {
      if (lastTime) {
        // Formatting: "Last Synced: Jan 10, 10:30 PM"
        const dateObj = new Date(lastTime);
        const dateStr = dateObj.toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
        });
        const timeStr = dateObj.toLocaleTimeString(undefined, {
          hour: "2-digit",
          minute: "2-digit",
        });
        lastSyncedText.textContent = `Last Synced: ${dateStr}, ${timeStr}`;
      } else {
        lastSyncedText.textContent = "Not synced yet";
      }
    }
  };

  // START CHUNK: Custom Sync Mode Logic
  // Load Custom Threshold
  let customSyncThreshold = parseInt(
    localStorage.getItem(CUSTOM_SYNC_THRESHOLD_KEY) || "5",
  );
  if (isNaN(customSyncThreshold) || customSyncThreshold < 2)
    customSyncThreshold = 5;

  // Load Pending Changes
  let modifiedEntriesList = new Set();
  try {
    const storedList = JSON.parse(
      localStorage.getItem(MODIFIED_ENTRIES_LIST_KEY) || "[]",
    );
    if (Array.isArray(storedList)) modifiedEntriesList = new Set(storedList);
  } catch (e) {
    console.error("Error loading modified entries list", e);
  }

  // Update Custom Mode UI
  const updateCustomSyncUI = () => {
    const panel = document.getElementById("customSyncSettingsPanel");
    if (currentSyncMode === "custom") {
      if (panel) panel.style.display = "block";
      // Update Threshold Slider/Text
      const rangeInput = document.getElementById("customSyncThresholdRange");
      const valDisplay = document.getElementById("customSyncThresholdValue");
      const textDisplay = document.getElementById("customSyncThresholdDisplay");
      if (rangeInput) {
        rangeInput.value = customSyncThreshold;
        rangeInput.oninput = (e) => {
          customSyncThreshold = parseInt(e.target.value);
          localStorage.setItem(CUSTOM_SYNC_THRESHOLD_KEY, customSyncThreshold);
          if (valDisplay) valDisplay.textContent = customSyncThreshold;
          if (textDisplay) textDisplay.textContent = customSyncThreshold;
          updateCustomSyncUI(); // Re-check threshold logic immediately if lowered
        };
      }
      if (valDisplay) valDisplay.textContent = customSyncThreshold;
      if (textDisplay) textDisplay.textContent = customSyncThreshold;

      // Update Counter
      const countBadge = document.getElementById("pendingChangesCounter");
      const targetBadge = document.getElementById("pendingChangesTarget");
      if (countBadge) countBadge.textContent = modifiedEntriesList.size;
      if (targetBadge) targetBadge.textContent = customSyncThreshold;
    } else {
      if (panel) panel.style.display = "none";
    }
  };

  // Global Helper to Release Sync-Hold and Flush any pending dirty modifications in one consolidated call
  window.releaseModalSyncHoldAndFlush = function () {
    window.isModalSyncHold = false;
    window.isModalTransitioning = false;
    if (currentSyncMode === "strict_privacy") return;

    // Check if there are un-synced dirty entries locally in memory
    const hasDirtyEntries =
      Array.isArray(window.movieData) &&
      window.movieData.some(
        (e) =>
          e &&
          (e._sync_state === "new" ||
            e._sync_state === "edited" ||
            e._sync_state === "deleted"),
      );

    if (hasDirtyEntries) {
      if (typeof comprehensiveSync === "function" && currentSupabaseUser) {
        console.log(
          "Modal Sync-Hold released: Flushing consolidated batch sync...",
        );
        comprehensiveSync(true);
      }
    }
  };

  // Global Tracker Function (Exposed for app.js)
  window.trackModification = function (entryIds) {
    if (currentSyncMode === "strict_privacy") return;

    // If modal sync-hold is active, pause auto-sync debounce timer (bulk on finish/exit approach)
    if (window.isModalSyncHold) {
      return;
    }

    // Normal mode: Trigger auto-sync with debounce
    if (currentSyncMode === "normal") {
      if (typeof comprehensiveSync === "function" && currentSupabaseUser) {
        clearTimeout(window.autoSyncTimer);
        window.autoSyncTimer = setTimeout(() => {
          console.log("Auto-Sync (Normal Mode) Triggered...");
          comprehensiveSync(true);
        }, 3000); // 3 second delay
      }
      return;
    }

    if (currentSyncMode !== "custom") return;

    const ids = Array.isArray(entryIds) ? entryIds : [entryIds];
    let added = false;
    ids.forEach((id) => {
      if (id && !modifiedEntriesList.has(id)) {
        modifiedEntriesList.add(id);
        added = true;
      }
    });

    if (added) {
      localStorage.setItem(
        MODIFIED_ENTRIES_LIST_KEY,
        JSON.stringify([...modifiedEntriesList]),
      );
      updateCustomSyncUI();
    }

    // Check Threshold
    if (modifiedEntriesList.size >= customSyncThreshold) {
      console.log(
        `Custom Sync Threshold Met (${modifiedEntriesList.size}/${customSyncThreshold}). Triggering Sync...`,
      );
      if (typeof comprehensiveSync === "function") {
        comprehensiveSync(true);
      }
    }
  };

  // Global Clearer (Called by comprehensiveSync on success)
  window.clearModifiedEntriesList = function () {
    modifiedEntriesList.clear();
    localStorage.setItem(MODIFIED_ENTRIES_LIST_KEY, "[]");
    updateCustomSyncUI();
  };

  // Initialize UI immediately
  updateSyncUI();
  updateCustomSyncUI(); // Init Custom UI
  const closeMenu = () => {
    if (!appMenu || !appMenuBackdrop) return;
    appMenu.classList.remove("show");
    appMenuBackdrop.classList.remove("show");
    document.body.style.overflow = "";
  };

  if (navbarToggler)
    navbarToggler.addEventListener("click", (e) => {
      e.stopPropagation();
      openMenu();
    });
  if (menuCloseButton) menuCloseButton.addEventListener("click", closeMenu);
  if (appMenuBackdrop) appMenuBackdrop.addEventListener("click", closeMenu);
  if (appMenu)
    appMenu
      .querySelectorAll('[data-dismiss-menu="true"]')
      .forEach((item) => item.addEventListener("click", closeMenu));
  // END CHUNK: 3: Off-Canvas Menu Logic

  //START CHUNK: 4: UI Event Listeners (Vanilla)
  if (menuThemeToggleBtn) {
    menuThemeToggleBtn.addEventListener("click", () => {
      const isDark = body.classList.contains(DARK_THEME);
      const targetTheme = isDark ? LIGHT_THEME : DARK_THEME;

      body.classList.remove(isDark ? DARK_THEME : LIGHT_THEME);
      body.classList.add(targetTheme);

      if (window.themeTransitionOverlay) {
        themeTransitionOverlay.classList.add("active");
        setTimeout(() => {
          localStorage.setItem(THEME_STORAGE_KEY, targetTheme);
          const themeIcon = menuThemeToggleBtn.querySelector("i");
          if (themeIcon)
            themeIcon.className = `fas ${targetTheme === DARK_THEME ? "fa-moon" : "fa-sun"} mr-2`;
        }, 50);
        setTimeout(
          () => themeTransitionOverlay.classList.remove("active"),
          550,
        );
      } else {
        localStorage.setItem(THEME_STORAGE_KEY, targetTheme);
        const themeIcon = menuThemeToggleBtn.querySelector("i");
        if (themeIcon)
          themeIcon.className = `fas ${targetTheme === DARK_THEME ? "fa-moon" : "fa-sun"} mr-2`;
      }
      closeMenu();
    });
  }

  document
    .getElementById("menuCsvFileUploader")
    ?.addEventListener("change", async (e) => {
      closeMenu();
      showLoading("Processing file...");
      try {
        await handleFileUpload(e);
      } catch (error) {
        showToast("Upload Error", `Error: ${error.message}`, "error");
      } finally {
        hideLoading();
      }
    });

  // Forms - Action Button Listeners (Direct Click)
  document
    .getElementById("quickSaveBtn")
    ?.addEventListener("click", (e) => window.handleFormSubmit(e, "quickSave"));
  document
    .getElementById("saveAndAddAnotherBtn")
    ?.addEventListener("click", (e) =>
      window.handleFormSubmit(e, "saveAndAddAnother"),
    );
  document
    .getElementById("saveAndEditBtn")
    ?.addEventListener("click", (e) =>
      window.handleFormSubmit(e, "saveAndEdit"),
    );

  document
    .getElementById("updateEntryBtn")
    ?.addEventListener("click", (e) => window.handleFormSubmit(e, "quickSave")); // Edit mode also uses quickSave logic (just save and close)
  const batchEditFormEl = document.getElementById("batchEditForm");
  if (batchEditFormEl) {
    batchEditFormEl.addEventListener("submit", window.handleBatchEditFormSubmit);
    // Auto-check field checkbox when user interacts with its input/select
    const autoCheckField = (e) => {
      if (e.target.type === "checkbox") return;
      const unit = e.target.closest(".batch-field-unit");
      if (unit) {
        const cb = unit.querySelector(".batch-native-checkbox");
        if (cb && !cb.checked) cb.checked = true;
      }
    };
    batchEditFormEl.addEventListener("input", autoCheckField);
    batchEditFormEl.addEventListener("change", autoCheckField);
  }
  document
    .getElementById("quickUpdateForm")
    ?.addEventListener("submit", window.handleQuickUpdateSave);


  // Navbar Search
  document
    .getElementById("navbarSearchForm")
    ?.addEventListener("submit", (event) => {
      event.preventDefault();
      document.getElementById("filterInputNavbar")?.blur();
    });
  const filterInputNavbar = document.getElementById("filterInputNavbar");
  const clearSearchBtn = document.getElementById("clearSearchBtn");
  if (filterInputNavbar) {
    filterInputNavbar.addEventListener(
      "input",
      debounce((e) => {
        filterQuery = e.target.value;
        renderMovieCards();
        if (clearSearchBtn)
          clearSearchBtn.style.display = filterQuery ? "block" : "none";
      }, 250),
    );
  }
  if (clearSearchBtn) {
    clearSearchBtn.addEventListener("click", () => {
      if (filterInputNavbar) {
        filterInputNavbar.value = "";
        filterInputNavbar.focus();
      }
      filterQuery = "";
      renderMovieCards();
      clearSearchBtn.style.display = "none";
    });
  }

  // Card Container
  const movieCardContainer = document.getElementById("movieCardContainer");
  if (movieCardContainer) {
    movieCardContainer.addEventListener("click", window.handleCardClick);
    movieCardContainer.addEventListener(
      "mousedown",
      window.handleCardMouseDown,
    );
    movieCardContainer.addEventListener("mouseup", window.handleCardMouseUp);
    movieCardContainer.addEventListener(
      "touchstart",
      window.handleCardMouseDown,
      { passive: true },
    );
    movieCardContainer.addEventListener("touchend", window.handleCardMouseUp);
    movieCardContainer.addEventListener("touchmove", () => {
      if (longPressTimer) clearTimeout(longPressTimer);
    });
  }
  //END CHUNK: 4: UI Event Listeners (Vanilla)

  //START CHUNK: 5: Interactive Genre Picker Wiring
  function wireUpGenrePicker(
    containerId,
    inputId,
    itemsId,
    addFn,
    removeFn,
    filterFn,
    getSelectedFn,
  ) {
    const container = document.getElementById(containerId);
    const input = document.getElementById(inputId);
    const items = document.getElementById(itemsId);
    if (!container || !input || !items) return;

    container.addEventListener("click", (e) => {
      if (
        e.target.tagName !== "BUTTON" &&
        e.target.parentElement.tagName !== "BUTTON"
      ) {
        input.focus();
      }
    });

    input.addEventListener("focus", () => {
      filterFn();
      items.classList.add("show");
    });

    input.addEventListener("input", () => {
      filterFn();
      items.classList.add("show");
    });

    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const val = input.value.trim();
        if (!val) return;
        const lower = val.toLowerCase();
        const match = UNIQUE_ALL_GENRES.find((g) => g.toLowerCase() === lower);
        if (!match) return;
        addFn(match);
        input.value = "";
        filterFn();
        items.classList.add("show");
      } else if (e.key === "Backspace" && input.value === "") {
        const selected = getSelectedFn();
        if (selected && selected.length > 0) {
          removeFn(selected[selected.length - 1]);
          filterFn();
        }
      } else if (e.key === "ArrowDown") {
        const first = items.querySelector("a.list-group-item");
        if (first) {
          e.preventDefault();
          first.focus();
        }
      }
    });

    items.addEventListener("keydown", (e) => {
      if (e.target.matches("a.list-group-item")) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          const next = e.target.nextElementSibling;
          if (next && next.matches("a.list-group-item")) next.focus();
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          const prev = e.target.previousElementSibling;
          if (prev && prev.matches("a.list-group-item")) prev.focus();
          else input.focus();
        }
      }
    });

    document.addEventListener("click", (e) => {
      if (!container.contains(e.target) && !items.contains(e.target)) {
        items.classList.remove("show");
      }
    });
  }

  wireUpGenrePicker(
    "genreInputContainer",
    "genreSearchInput",
    "genreItemsContainer",
    addGenre,
    removeGenre,
    filterGenreDropdown,
    () => selectedGenres,
  );
  wireUpGenrePicker(
    "filterGenreContainer",
    "filterGenreSearchInput",
    "filterGenreItemsContainer",
    addFilterGenre,
    removeFilterGenre,
    populateFilterGenreDropdown,
    () => selectedFilterGenres,
  );
  wireUpGenrePicker(
    "batchEditAddGenreContainer",
    "batchEditAddGenreSearchInput",
    "batchEditAddGenreItemsContainer",
    (g) => addGenre(g, "batchEditAddGenreContainer", selectedBatchAddGenres, "batchEditAddGenreSearchInput"),
    (g) => removeGenre(g, "batchEditAddGenreContainer", selectedBatchAddGenres, "batchEditAddGenreSearchInput"),
    () => filterGenreDropdown("batchEditAddGenreContainer", selectedBatchAddGenres, "batchEditAddGenreSearchInput", "batchEditAddGenreItemsContainer"),
    () => selectedBatchAddGenres,
  );
  wireUpGenrePicker(
    "batchEditRemoveGenreContainer",
    "batchEditRemoveGenreSearchInput",
    "batchEditRemoveGenreItemsContainer",
    (g) => addGenre(g, "batchEditRemoveGenreContainer", selectedBatchRemoveGenres, "batchEditRemoveGenreSearchInput"),
    (g) => removeGenre(g, "batchEditRemoveGenreContainer", selectedBatchRemoveGenres, "batchEditRemoveGenreSearchInput"),
    () => filterGenreDropdown("batchEditRemoveGenreContainer", selectedBatchRemoveGenres, "batchEditRemoveGenreSearchInput", "batchEditRemoveGenreItemsContainer"),
    () => selectedBatchRemoveGenres,
  );
  // END CHUNK: 5: Interactive Genre Picker Wiring

  //START CHUNK: 6: jQuery-Dependent Event Listeners
  if (typeof $ !== "undefined") {
    $(document).on("hidden.bs.modal", ".modal", function () {
      if ($(".modal.show").length > 0) {
        $("body").addClass("modal-open");
      } else {
        $("body").removeClass("modal-open");
        $(".modal-backdrop").remove();
      }
    });

    $(document).on("hidden.bs.modal hide.bs.modal", "#entryModal", function () {
      // Ensure accordion state is strictly reset to collapsed whenever Add/Edit modal closes (via X, Cancel, ESC, or backdrop)
      const $advCollapse = $("#advancedCollapse");
      if ($advCollapse.length) {
        $advCollapse.removeClass("show collapsing");
      }
      $("#advancedHeading button")
        .addClass("collapsed")
        .attr("aria-expanded", "false");
    });

    $("#addNewEntryBtn").on("click", prepareAddModal);
    $("#menuDownloadCsvBtn").on("click", () => {
      generateAndDownloadFile("csv");
      closeMenu();
    });
    $("#menuDownloadJsonBtn").on("click", () => {
      generateAndDownloadFile("json");
      closeMenu();
    });

    // Settings modal buttons (moved from main menu)
    $("#settingsEraseDataBtn").on("click", () => {
      $("#settingsModal").modal("hide");
      prepareEraseDataModal();
    });
    $("#settingsBackfillBtn").on("click", () => {
      $("#settingsModal").modal("hide");
      openBackfillModal();
    });
    $("#settingsUnwatchableBtn").on("click", () => {
      if (typeof window.safeTransitionModal === "function") {
        window.safeTransitionModal("#settingsModal", () => openUnwatchableModal());
      } else {
        $("#settingsModal").one("hidden.bs.modal", () => {
          openUnwatchableModal();
        });
        $("#settingsModal").modal("hide");
      }
    });
    $("#settingsHiddenTitlesBtn").on("click", () => {
      if (typeof window.safeTransitionModal === "function") {
        window.safeTransitionModal("#settingsModal", () => openHiddenTitlesModal());
      } else {
        $("#settingsModal").one("hidden.bs.modal", () => {
          openHiddenTitlesModal();
        });
        $("#settingsModal").modal("hide");
      }
    });

    $("#filterSortModal").on("show.bs.modal", populateFilterModalOptions);

    const setupStatsModalListener = (selector, displayFunction) => {
      $(document).on("click", `button[data-target="${selector}"]`, async () => {
        showLoading("Loading Insights...");
        try {
          incrementLocalStorageCounter("stats_modal_opened_count");
          await displayFunction();
        } catch (e) {
          console.error(`Error displaying modal ${selector}:`, e);
          showToast("Error", "Could not load insights.", "error");
        } finally {
          hideLoading();
        }
      });
    };

    setupStatsModalListener(
      "#dailyRecommendationModal",
      displayDailyRecommendationModal,
    );
    setupStatsModalListener(
      "#personalizedSuggestionsModal",
      displayPersonalizedSuggestionsModal,
    );
    setupStatsModalListener("#achievementsModal", displayAchievementsModal);
    setupStatsModalListener("#chartsModal", displayChartsModal);
    setupStatsModalListener("#detailedStatsModal", displayDetailedStatsModal);

    // Initialize seasonal Year in Review sidebar button & click handler
    if (typeof window.updateYearInReviewMenuVisibility === "function") {
      window.updateYearInReviewMenuVisibility();
    }
    const menuYearInReviewBtn = document.getElementById("menuYearInReviewBtn");
    if (menuYearInReviewBtn) {
      menuYearInReviewBtn.addEventListener("click", () => {
        if (typeof closeMenu === "function") closeMenu();
        if (typeof window.openYearInReview === "function") {
          window.openYearInReview();
        }
      });
    }

    $(document).on(
      "click",
      "#detailsModal .person-link, #detailsModal .related-item-link, #personDetailsModal .person-filmography-link",
      async function (e) {
        e.preventDefault();
        const target = $(this);
        const personId = target.data("person-id");
        const movieId = target.data("movie-id");
        const personName = target.data("person-name");
        const parentModal = target.closest(".modal");

        if (movieId) {
          const parentModalId = $(parentModal).attr("id");
          if (parentModalId && typeof window.preserveModalForBackNavigation === "function") {
            window.preserveModalForBackNavigation(`#${parentModalId}`);
          }
          if (typeof window.safeTransitionModal === "function") {
            window.safeTransitionModal(parentModal, () => openDetailsModal(movieId));
          } else {
            $(parentModal).one("hidden.bs.modal", () =>
              openDetailsModal(movieId),
            );
            $(parentModal).modal("hide");
          }
        } else if (personId) {
          openPersonDetailsModal(personId, personName);
        }
      },
    );

    $(document).on("click", "#viewTmdbPersonBtn", function () {
      const url = $(this).data("tmdb-url");
      if (url) window.open(url, "_blank", "noopener,noreferrer");
    });

    $("#findSimilarBtn").on("click", function () {
      const currentMovieId = $(this).data("current-movie-id");
      if (typeof window.preserveModalForBackNavigation === "function") {
        window.preserveModalForBackNavigation("#detailsModal");
      }
      if (typeof window.safeTransitionModal === "function") {
        window.safeTransitionModal("#detailsModal", () => {
          displayPersonalizedSuggestionsModal(currentMovieId);
          $("#personalizedSuggestionsModal").modal("show");
        });
      } else {
        $("#detailsModal").one("hidden.bs.modal", () => {
          displayPersonalizedSuggestionsModal(currentMovieId);
          $("#personalizedSuggestionsModal").modal("show");
        });
        $("#detailsModal").modal("hide");
      }
    });

    $(document).on("click", ".achievement-badge", function () {
      const badge = $(this);
      const name = badge.data("name");
      const description = badge.data("description");
      const progress = badge.data("progress");
      const threshold = badge.data("threshold");
      const isAchieved = badge.data("achieved");
      const message = `${description} (Progress: ${progress}/${threshold})`;
      const type = isAchieved ? "success" : "info";
      showToast(name, message, type, 5000);
    });

    $("#detailsModalAddBtn").on("click", function () {
      const tmdbObject = $(this).data("tmdbObject");
      if (!tmdbObject) {
        showToast("Error", "No TMDB data found to add.", "error");
        return;
      }
      const openAddForm = async () => {
        prepareAddModal();
        await applyTmdbSelection(tmdbObject);
        const statusSelect = document.getElementById("status");
        if (statusSelect) {
          statusSelect.value = "To Watch";
          toggleConditionalFields();
        }
        $("#entryModal").modal("show");
      };
      if (typeof window.safeTransitionModal === "function") {
        window.safeTransitionModal("#detailsModal", openAddForm);
      } else {
        $("#detailsModal").one("hidden.bs.modal", openAddForm);
        $("#detailsModal").modal("hide");
      }
    });

    $(document).on("click", ".person-link", function (e) {
      e.preventDefault();
      const personId = $(this).data("person-id");
      const personName = $(this).data("person-name");
      if (personId && personName) openPersonDetailsModal(personId, personName);
    });

    $(document).on("click", "#downloadDetailsImageBtn", function (e) {
      e.preventDefault();
      if (typeof downloadDetailsAsPNG === "function") downloadDetailsAsPNG();
    });
  } else {
    console.warn("jQuery not loaded. Some features may not work.");
  }
  // END CHUNK: 6: jQuery-Dependent Event Listeners

  //START CHUNK: 7: Final Event Listener Wiring & Global Listeners
  document
    .getElementById("confirmEraseDataBtn")
    ?.addEventListener("click", window.eraseAllData);
  document
    .getElementById("checkRepairDataBtn")
    ?.addEventListener("click", window.performDataCheckAndRepair);
  document
    .getElementById("status")
    ?.addEventListener("change", toggleConditionalFields);
  document
    .getElementById("category")
    ?.addEventListener("change", toggleConditionalFields);

  // FIX: Live Search Implementation (Debounced 350ms)
  formFieldsGlob.name?.addEventListener(
    "input",
    debounce((e) => {
      const query = e.target.value.trim();
      const year = formFieldsGlob.tmdbSearchYear
        ? formFieldsGlob.tmdbSearchYear.value
        : "";

      if (query.length >= 2) {
        // Task 2.2: Gate TMDB search for guest users
        if (!window.currentSupabaseUser && typeof window.showTmdbGateModal === 'function') {
          window.showTmdbGateModal();
          return;
        }
        fetchMovieInfoFromTmdb(query, year);
      } else {
        // Clear results AND Spinner if input is cleared/too short
        const resultsEl = document.getElementById("tmdbSearchResults");
        const spinner = document.getElementById("liveSearchStatus");
        if (resultsEl) {
          resultsEl.innerHTML = "";
          resultsEl.style.display = "none";
        }
        if (spinner) spinner.style.display = "none";
      }
    }, 350),
  );

  formFieldsGlob.tmdbSearchYear?.addEventListener(
    "input",
    debounce(() => {
      const query = formFieldsGlob.name.value.trim();
      if (query.length >= 2) {
        fetchMovieInfoFromTmdb(query, formFieldsGlob.tmdbSearchYear.value);
      }
    }, 350),
  );

  formFieldsGlob.relatedEntriesNames?.addEventListener(
    "input",
    debounce(populateRelatedEntriesSuggestions, 300),
  );

  // NEW: Close Search Results when clicking outside
  document.addEventListener("click", (event) => {
    const searchContainer = document.getElementById("tmdbSearchResults");
    const searchInput = document.getElementById("movieName");
    // If click is NOT on the results AND NOT on the input
    if (
      searchContainer &&
      searchInput &&
      !searchContainer.contains(event.target) &&
      event.target !== searchInput
    ) {
      searchContainer.style.display = "none";
    }
  });

  // NEW: Sort Control Listeners
  const abbreviationMap = {
    Name: "N",
    lastModifiedDate: "M",
    LastWatchedDate: "W",
    Year: "Y",
    overallRating: "R",
  };

  const columnNameMap = {
    Name: "Name",
    lastModifiedDate: "Last Modified",
    LastWatchedDate: "Last Watched",
    Year: "Year",
    overallRating: "Rating",
  };

  // Function to update UI to reflect current sort state
  window.updateSortUI = function () {
    const sortColumnBtn = document.getElementById("sortColumnDropdown");
    const sortDirectionToggle = document.getElementById("sortDirectionToggle");
    const sortDirectionIcon = document.querySelector("#sortDirectionToggle i");

    if (sortColumnBtn) {
      const colName = columnNameMap[currentSortColumn] || "Name";
      sortColumnBtn.textContent = abbreviationMap[currentSortColumn] || "N";
      sortColumnBtn.setAttribute("aria-label", `Sort by column: ${colName}`);
      sortColumnBtn.setAttribute("title", `Sort by column: ${colName}`);
    }
    if (sortDirectionToggle && sortDirectionIcon) {
      const isAsc = currentSortDirection === "asc";
      sortDirectionIcon.className = `fas fa-arrow-${isAsc ? "down" : "up"}`;
      const dirLabel = isAsc ? "Ascending (click to sort descending)" : "Descending (click to sort ascending)";
      sortDirectionToggle.setAttribute("aria-label", `Sort direction: ${dirLabel}`);
      sortDirectionToggle.setAttribute("title", `Sort direction: ${dirLabel}`);
    }
  };

  document
    .querySelectorAll(
      '.dropdown-menu[aria-labelledby="sortColumnDropdown"] .dropdown-item',
    )
    .forEach((item) => {
      item.addEventListener("click", (e) => {
        e.preventDefault();
        currentSortColumn = e.target.dataset.sortBy;
        window.updateSortUI();
        // Save sort preference to localStorage
        localStorage.setItem("keepmoviez_sortColumn", currentSortColumn);
        sortMovies(currentSortColumn, currentSortDirection);
        renderMovieCards();
      });
    });
  document
    .getElementById("sortDirectionToggle")
    ?.addEventListener("click", (e) => {
      currentSortDirection = currentSortDirection === "asc" ? "desc" : "asc";
      window.updateSortUI();
      // Save sort direction preference to localStorage
      localStorage.setItem("keepmoviez_sortDirection", currentSortDirection);
      sortMovies(currentSortColumn, currentSortDirection);
      renderMovieCards();
    });

  // Filter Modal
  document.getElementById("applyFiltersBtn")?.addEventListener("click", () => {
    activeFilters.category = document.getElementById("filterCategory").value;
    activeFilters.country = document.getElementById("filterCountry").value;
    activeFilters.language = document.getElementById("filterLanguage").value;
    const decadeEl = document.getElementById("filterDecade");
    activeFilters.decade = decadeEl ? decadeEl.value : "all";
    const statusEl = document.getElementById("filterStatus");
    activeFilters.status = statusEl ? statusEl.value : "all";
    const watchYearEl = document.getElementById("filterWatchYear");
    activeFilters.watchYear = watchYearEl ? watchYearEl.value : "all";
    const watchMonthEl = document.getElementById("filterWatchMonth");
    activeFilters.watchMonth = watchMonthEl ? watchMonthEl.value : "all";
    const watchDayEl = document.getElementById("filterWatchDay");
    activeFilters.watchDay = watchDayEl ? watchDayEl.value : "all";
    activeFilters.genres = [...selectedFilterGenres];
    activeFilters.genreLogic = document.querySelector(
      'input[name="filterGenreLogic"]:checked',
    ).value;
    renderMovieCards(); // Filter is applied in renderMovieCards
    $("#filterSortModal").modal("hide");
    showToast("Filters Applied", "The movie list has been updated.", "success");
  });
  document.getElementById("clearFiltersBtn")?.addEventListener("click", () => {
    resetFilters();
    $("#filterSortModal").modal("hide");
  });

  // Confirmation Modals
  document
    .getElementById("confirmDeleteBtn")
    ?.addEventListener("click", async () => {
      if (isMultiSelectMode) await window.performBatchDelete();
      else await window.performDeleteEntry();
    });
  document
    .getElementById("confirmDuplicateSaveBtn")
    ?.addEventListener("click", async () => {
      if (window.duplicateModalMode === "tmdb_fetch") {
        $("#duplicateNameConfirmModal").modal("hide");
        window.duplicateModalMode = "save"; // reset
        if (window.pendingTmdbItem) {
          applyTmdbSelection(window.pendingTmdbItem, true); // true = force fetch
        }
      } else {
        if (pendingEntryForConfirmation)
          await window.proceedWithEntrySave(
            pendingEntryForConfirmation,
            pendingEditIdForConfirmation,
            "quickSave",
          );
        $("#duplicateNameConfirmModal").modal("hide");
      }
    });
  document
    .getElementById("cancelDuplicateSaveBtn")
    ?.addEventListener("click", () => {
      if (window.duplicateModalMode === "tmdb_fetch") {
        window.duplicateModalMode = "save"; // reset
        window.pendingTmdbItem = null;
      } else {
        pendingEntryForConfirmation = null;
        pendingEditIdForConfirmation = null;
      }
    });
  // Unwatchable duplicate warning: Save Anyway
  document
    .getElementById("confirmUnwatchableSaveBtn")
    ?.addEventListener("click", async () => {
      if (pendingEntryForConfirmation)
        await window.proceedWithEntrySave(
          pendingEntryForConfirmation,
          pendingEditIdForConfirmation,
          "quickSave",
        );
      $("#unwatchableDuplicateModal").modal("hide");
    });
  // Reset the "view why" button when the unwatchable duplicate modal opens
  $("#unwatchableDuplicateModal").on("show.bs.modal", () => {
    const whyBtn = document.getElementById("unwatchableViewWhyBtn");
    const whyContainer = document.getElementById("unwatchableDuplicateWhy");
    if (whyBtn) whyBtn.style.display = "block";
    if (whyContainer) whyContainer.style.display = "none";
  });
  document.getElementById("unwatchableViewWhyBtn")?.addEventListener("click", function () {
    const whyContainer = document.getElementById("unwatchableDuplicateWhy");
    if (whyContainer) whyContainer.style.display = "block";
    this.style.display = "none";
  });

  // Modal Backfill Footer buttons
  document.getElementById("modalBackfillAutoFetchBtn")?.addEventListener("click", () => {
    // Task 2.2: Gate auto-fetch for guest users
    if (!window.currentSupabaseUser && typeof window.showTmdbGateModal === 'function') {
      window.showTmdbGateModal();
      return;
    }
    if (typeof autoFetchTmdb === "function") autoFetchTmdb();
  });
  document.getElementById("modalBackfillSkipBtn")?.addEventListener("click", () => {
    if (typeof skipCurrentField === "function") skipCurrentField();
  });
  document.getElementById("modalBackfillNextBtn")?.addEventListener("click", () => {
    if (typeof saveAndNext === "function") saveAndNext();
  });
  document
    .getElementById("exportStatsPdfBtn")
    ?.addEventListener("click", () => exportStatsAsPdf());

  // NEW: Poster URL Preview Listener
  document.getElementById("editPosterUrl")?.addEventListener("input", () => {
    if (typeof window.handlePosterUrlInput === "function") {
      window.handlePosterUrlInput(null); // Pass null to keep current lock state or just update preview
    }
  });

  // Auth, Sync, and Data Management
  document
    .getElementById("supabaseLoginBtn")
    ?.addEventListener("click", () =>
      supabaseSignInUser(
        document.getElementById("supabaseEmail").value,
        document.getElementById("supabasePassword").value,
      ),
    );
  document
    .getElementById("supabasePassword")
    ?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        document.getElementById("supabaseLoginBtn")?.click();
      }
    });
  document
    .getElementById("supabaseGoogleSignInBtn")
    ?.addEventListener("click", supabaseSignInWithGoogle);
  document
    .getElementById("supabaseSignupBtn")
    ?.addEventListener("click", () =>
      supabaseSignUpUser(
        document.getElementById("supabaseEmail").value,
        document.getElementById("supabasePassword").value,
      ),
    );
  document
    .getElementById("supabasePasswordResetBtn")
    ?.addEventListener("click", () =>
      supabaseSendPasswordResetEmail(
        document.getElementById("supabaseEmail").value,
      ),
    );
  document
    .getElementById("updatePasswordBtn")
    ?.addEventListener("click", () => {
      const newPass = document.getElementById("newPassword").value;
      const confirmPass = document.getElementById("confirmNewPassword").value;
      const errorDiv = document.getElementById("passwordResetError");
      if (newPass.length < 6) {
        errorDiv.textContent = "Password must be at least 6 characters.";
        errorDiv.style.display = "block";
        return;
      }
      if (newPass !== confirmPass) {
        errorDiv.textContent = "Passwords do not match.";
        errorDiv.style.display = "block";
        return;
      }
      supabaseUpdateUserPassword(newPass);
    });

  // Login button opens auth container
  document
    .getElementById("menuSupabaseLoginBtn")
    ?.addEventListener("click", () => {
      closeMenu();
      const authContainer = document.getElementById("authContainer");
      if (authContainer) {
        authContainer.style.display = "flex";
        const authErrorDiv = document.getElementById("authError");
        if (authErrorDiv) {
          authErrorDiv.textContent = "";
          authErrorDiv.style.display = "none";
        }
      }
    });

  // Dismiss auth modal (return to guest mode)
  const dismissAuthModal = () => {
    const authContainer = document.getElementById("authContainer");
    const appContent = document.getElementById("appContent");
    if (authContainer) authContainer.style.display = "none";
    if (appContent) appContent.style.display = "block";
  };
  document.getElementById("closeAuthBtn")?.addEventListener("click", dismissAuthModal);
  document.getElementById("continueAsGuestBtn")?.addEventListener("click", dismissAuthModal);

  document
    .getElementById("menuSupabaseLogoutBtn")
    ?.addEventListener("click", supabaseSignOutUser);

  document.getElementById("menuSyncDataBtn")?.addEventListener("click", () => {
    closeMenu();
    comprehensiveSync(false);
  });
  document.getElementById("menuImportBtn")?.addEventListener("click", () => {
    $("#importModal").modal("show");
    closeMenu();
  });
  document.getElementById("menuExportBtn")?.addEventListener("click", () => {
    $("#exportModal").modal("show");
    closeMenu();
  });

  // --- NEW: Settings Modal Listeners ---

  // Sync Mode Radio Change
  document.querySelectorAll('input[name="syncMode"]').forEach((radio) => {
    radio.addEventListener("change", (e) => {
      const newMode = e.target.value;
      const oldMode = currentSyncMode;

      if (newMode !== oldMode) {
        // Warn before leaving Strict Privacy Mode into any cloud-syncing mode
        if (oldMode === "strict_privacy" && newMode !== "strict_privacy") {
          const syncDetail =
            newMode === "normal"
              ? "An immediate cloud sync will start right away."
              : "Your local entries will be eligible for cloud sync when you sync.";
          const confirmed = confirm(
            `Leave Strict Privacy Mode?\n\nSwitching to ${newMode.replace("_", " ").toUpperCase()} re-enables cloud communication with Supabase. Any local edits made while in Strict Privacy Mode (including hidden flags) will be included during sync.\n\n${syncDetail}\n\nContinue?`,
          );
          if (!confirmed) {
            updateSyncUI(); // Revert radio selection back to Strict Privacy
            return;
          }
        }

        currentSyncMode = newMode;
        localStorage.setItem(getLocalSyncModeKey(), newMode);
        updateSyncUI(); // Update Badge and Buttons
        if (typeof updateCustomSyncUI === "function") updateCustomSyncUI();

        // Persist to Supabase profiles only when NOT entering Strict Privacy Mode
        if (newMode !== "strict_privacy" && window.currentSupabaseUser && window.supabaseClient) {
          window.supabaseClient
            .from("profiles")
            .upsert({
              id: window.currentSupabaseUser.id,
              email: window.currentSupabaseUser.email,
              sync_mode: newMode,
              updated_at: new Date().toISOString(),
            })
            .then(() => console.log(`[Profile] Saved sync_mode "${newMode}" to profiles`))
            .catch((err) => console.warn("[Profile] Error saving sync_mode to profiles:", err));
        }

        showToast(
          "Settings Saved",
          `Active Mode: ${newMode.replace("_", " ").toUpperCase()}`,
          "success",
        );

        // Trigger actions on switch
        if (newMode === "normal") {
          // Switched TO Auto-Sync -> Trigger one immediately
          console.log("Switched to Normal Mode. Triggering immediate sync...");
          comprehensiveSync(true); // Silent sync
        }
      }
    });
  });

  document.getElementById("quickSyncBtn")?.addEventListener("click", () => {
    comprehensiveSync(false);
  });
  // NEW: Listener for Reload Local Data
  document
    .getElementById("quickReloadLocalBtn")
    ?.addEventListener("click", async () => {
      showLoading("Scanning local storage...");
      try {
        await openDatabase(); // Ensure DB connection
        movieData = await loadFromIndexedDB(); // Force reload
        window.movieData = movieData;
        if (movieData.length > 0) {
          recalculateAndApplyAllRelationships();
          sortMovies(currentSortColumn, currentSortDirection);
          renderMovieCards();
          showToast(
            "Success",
            `Found ${movieData.length} entries in local storage.`,
            "success",
          );
        } else {
          showToast("Empty", "No data found in local storage.", "warning");
        }
      } catch (e) {
        showToast("Error", "Failed to reload local data.", "error");
        console.error(e);
      } finally {
        hideLoading();
      }
    });

  document.getElementById("quickImportBtn")?.addEventListener("click", () => {
    $("#importModal").modal("show");
  });
  document.getElementById("quickAboutBtn")?.addEventListener("click", () => {
    $("#aboutModal").modal("show");
  });

  document.getElementById("exportCsvBtn")?.addEventListener("click", () => {
    generateAndDownloadFile("csv");
    $("#exportModal").modal("hide");
  });
  document.getElementById("exportJsonBtn")?.addEventListener("click", () => {
    generateAndDownloadFile("json");
    $("#exportModal").modal("hide");
  });

  // Buttons in Settings Modal (IDs match what was in Import/Export before)
  document
    .getElementById("forcePullTriggerBtn")
    ?.addEventListener("click", () => {
      // Guard: Block if in Strict Privacy Mode
      if (currentSyncMode === "strict_privacy") {
        showToast(
          "Privacy Mode Enabled",
          "You must disable Strict Privacy Mode to pull data from the cloud.",
          "error",
        );
        return;
      }
      $("#settingsModal").modal("hide");
      $("#confirmForcePullModal").modal("show");
    });
  document
    .getElementById("forcePushTriggerBtn")
    ?.addEventListener("click", () => {
      // Guard: Block if in Strict Privacy Mode
      if (currentSyncMode === "strict_privacy") {
        showToast(
          "Privacy Mode Enabled",
          "You must disable Strict Privacy Mode to push data to the cloud.",
          "error",
        );
        return;
      }
      $("#settingsModal").modal("hide");
      $("#confirmForcePushModal").modal("show");
    });

  document
    .getElementById("confirmForcePullBtn")
    ?.addEventListener("click", async () => {
      $("#confirmForcePullModal").modal("hide");
      await forcePullFromSupabase();
    });
  document
    .getElementById("confirmForcePushBtn")
    ?.addEventListener("click", async () => {
      $("#confirmForcePushModal").modal("hide");
      await forcePushToSupabase();
    });

  // Multi-Select Bar — Primary
  document
    .getElementById("batchEditSelectedBtn")
    ?.addEventListener("click", prepareBatchEditModal);
  document
    .getElementById("batchDeleteSelectedBtn")
    ?.addEventListener("click", () => showDeleteConfirmationModal());
  document
    .getElementById("cancelMultiSelectBtn")
    ?.addEventListener("click", window.disableMultiSelectMode);

  // Multi-Select Bar — Select All / Clear
  document
    .getElementById("selectAllBtn")
    ?.addEventListener("click", window.selectAllEntries);
  document
    .getElementById("clearSelectionBtn")
    ?.addEventListener("click", window.clearSelection);

  // Multi-Select Bar — More Actions (dropdown items)
  document
    .getElementById("batchExportJsonBtn")
    ?.addEventListener("click", (e) => { e.preventDefault(); window.exportSelectedEntries("json"); });
  document
    .getElementById("batchExportCsvBtn")
    ?.addEventListener("click", (e) => { e.preventDefault(); window.exportSelectedEntries("csv"); });
  document
    .getElementById("batchRefreshTmdbBtn")
    ?.addEventListener("click", (e) => { e.preventDefault(); window.batchRefreshTmdb(); });
  document
    .getElementById("batchFranchiseLinkBtn")
    ?.addEventListener("click", (e) => { e.preventDefault(); window.batchLinkAsFranchise(); });
  document
    .getElementById("batchMarkWatchedBtn")
    ?.addEventListener("click", (e) => { e.preventDefault(); window.batchMarkAs("Watched"); });
  document
    .getElementById("batchMarkToWatchBtn")
    ?.addEventListener("click", (e) => { e.preventDefault(); window.batchMarkAs("To Watch"); });
  document
    .getElementById("batchHideSelectedBtn")
    ?.addEventListener("click", (e) => { e.preventDefault(); window.openHideTitlesModal(); });
  document
    .getElementById("confirmHideTitlesBtn")
    ?.addEventListener("click", () => window.performBatchHide());
  document
    .getElementById("confirmUnhideTitlesBtn")
    ?.addEventListener("click", () => window.performBatchUnhide());



  // Event delegation for watch history actions within the entry modal
  const entryModal = document.getElementById("entryModal");
  if (entryModal) {
    entryModal.addEventListener("click", async (event) => {
      const button = event.target.closest("button");
      if (!button) return;
      if (button.id === "toggleAddWatchInstanceFormBtn")
        prepareAddWatchInstanceForm();
      else if (button.id === "saveWatchInstanceBtn")
        await saveOrUpdateWatchInstance();
      else if (button.id === "cancelWatchInstanceBtn") closeWatchInstanceForm();
      else if (button.classList.contains("edit-watch-btn")) {
        const watchId = button.dataset.watchid;
        if (watchId) prepareEditWatchInstanceForm(watchId);
      } else if (button.classList.contains("delete-watch-btn")) {
        const watchId = button.dataset.watchid;
        if (watchId) await deleteWatchInstanceFromList(watchId);
      }
    });
  }

  // Quick Update Modal Listener
  document
    .getElementById("quickUpdateFinishedToggle")
    ?.addEventListener("change", (e) => {
      $("#quickUpdateConditionalFields").toggle(e.target.checked);
    });

  // Global Listeners
  document.addEventListener(
    "click",
    () => recordUniqueDateForAchievement("app_usage_dates_achievement"),
    { once: true, passive: true },
  );
  window.addEventListener("online", async () => {
    const onlineIndicator = document.getElementById(
      "menuOnlineStatusIndicator",
    );
    if (onlineIndicator) {
      onlineIndicator.textContent = "Online";
      onlineIndicator.className = "badge badge-pill badge-success";
    }
    showToast("Connection Restored", "You are back online.", "success");

    // Auto-sync when connection is restored — skip in Strict Privacy Mode or during an active modal session
    // (backfill, edit, etc.). The modal close will flush via releaseModalSyncHoldAndFlush.
    const onlineSyncModeKey = window.currentSupabaseUser ? window.currentSupabaseUser.id + "_sync_mode" : "keepmoviez_sync_mode";
    const onlineSyncMode = typeof localStorage !== "undefined" ? localStorage.getItem(onlineSyncModeKey) : null;
    if (typeof comprehensiveSync === "function" && window.currentSupabaseUser && !window.isModalSyncHold && onlineSyncMode !== "strict_privacy") {
      console.log("Connection restored. Triggering auto-sync...");
      comprehensiveSync(true);
    }
  });
  window.addEventListener("offline", () => {
    const onlineIndicator = document.getElementById(
      "menuOnlineStatusIndicator",
    );
    if (onlineIndicator) {
      onlineIndicator.textContent = "Offline";
      onlineIndicator.className = "badge badge-pill badge-danger";
    }
    showToast(
      "Connection Lost",
      "You are offline. Changes will be synced later.",
      "warning",
    );
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      // Never auto-sync on tab return while a modal is open (backfill, edit, etc.)
      // Data is already persisted in IndexedDB; cloud sync will flush on modal close.
      if (window.isModalSyncHold) return;

      const getSyncModeKeyVisibility = () => window.currentSupabaseUser ? window.currentSupabaseUser.id + "_sync_mode" : "keepmoviez_sync_mode";
      const currentSyncModeVis = localStorage.getItem(getSyncModeKeyVisibility());

      if (typeof currentSupabaseUser !== 'undefined' && currentSupabaseUser && currentSyncModeVis === "normal") {
        const LAST_STARTUP_SYNC_KEY = "keepmoviez_last_startup_sync";
        const STARTUP_SYNC_COOLDOWN_MS = 30000; // 30s — reduce chatter on frequent tab switches
        const lastStartupSync = localStorage.getItem(LAST_STARTUP_SYNC_KEY);
        const now = Date.now();
        const timeSinceLastSync = lastStartupSync ? now - parseInt(lastStartupSync) : (STARTUP_SYNC_COOLDOWN_MS + 1);

        if (timeSinceLastSync >= STARTUP_SYNC_COOLDOWN_MS) {
          setTimeout(() => {
            // Re-check hold inside the timeout — modal may have opened in the 1s gap
            if (window.isSyncingInProgress || window.isModalSyncHold) return;
            localStorage.setItem(LAST_STARTUP_SYNC_KEY, now.toString());
            if (typeof comprehensiveSync === 'function') comprehensiveSync(true);
          }, 1000);
        }
      }
    }
  });
  // END CHUNK: 7: Final Event Listener Wiring & Global Listeners

  //START CHUNK: 8: Application Initialization
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register("./sw.js")
        .then((reg) => console.log("SW registered."))
        .catch((err) => console.log("SW reg failed: ", err));
    });
  }

  if (typeof initAuth === "function") {
    initAuth();
  } else {
    console.error("CRITICAL: initAuth function not found. App cannot start.");
    showToast(
      "Fatal Error",
      "Authentication module failed to load.",
      "error",
      0,
    );
  }
  // END CHUNK: 8: Application Initialization
  // START CHUNK: Abandoned Data Button
  const downloadAbandonedDataBtn = document.getElementById("downloadAbandonedDataBtn");
  if (downloadAbandonedDataBtn) {
    downloadAbandonedDataBtn.addEventListener("click", async () => {
      if (typeof downloadAbandonedData === "function") {
        await downloadAbandonedData();
      } else {
        showToast("Recovery Error", "Recovery logic not found.", "error");
      }
    });
  }
  // END CHUNK: Abandoned Data Button
});
