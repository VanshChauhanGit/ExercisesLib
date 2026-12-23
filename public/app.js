const state = {
  meta: null,
  summary: null,
  heroItems: [],
  heroIndex: 0,
  heroTimer: null,
  filters: {
    bodyPart: "all",
    q: "",
    equipment: "all",
    difficulty: "all",
    sort: "name:asc",
    hasGif: false,
    page: 1,
    limit: 12,
  },
  playground: {
    endpoint: "list",
    snippetMode: "url",
    viewMode: "json",
    lastUrl: "",
    lastData: null,
    params: {
      q: "",
      bodyPart: "chest",
      equipment: "all",
      difficulty: "all",
      hasGif: "true",
      page: "1",
      limit: "6",
      count: "4",
      idOrSlug: "barbell-bench-press",
    },
  },
  testResults: new Map(),
  dialogData: null,
  dialogUrl: "",
};

const PUBLIC_TESTS = [
  { key: "info", label: "API directory & health", path: "/api/info", check: (d) => d?.status === "ok" && Boolean(d?.endpoints) },
  { key: "summary", label: "Summary counts & coverage", path: "/api/summary", check: (d) => typeof d?.totalExercises === "number" && d.totalExercises > 0 },
  { key: "meta", label: "Distinct taxonomies", path: "/api/exercises/meta", check: (d) => Array.isArray(d?.bodyParts) && d.bodyParts.length > 0 },
  { key: "list", label: "Search & filter list", path: "/api/exercises?bodyPart=chest&limit=4&page=1", check: (d) => Array.isArray(d?.data) && Boolean(d?.pagination) },
  { key: "random", label: "Random exercise sample", path: "/api/exercises/random?count=3&hasGif=true", check: (d) => Array.isArray(d?.data) && d.data.length > 0 },
  { key: "detail", label: "Detail by slug/ID", path: "/api/exercises/3-4-sit-up", check: (d) => Boolean(d?.name && d?.slug) },
];

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function highlightJson(value) {
  const json = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  const escaped = escapeHtml(json);
  return escaped.replace(
    /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g,
    (match) => {
      if (match.startsWith('"')) {
        if (match.endsWith(":")) return `<span class="tok-key">${match}</span>`;
        return `<span class="tok-str">${match}</span>`;
      }
      if (/true|false/.test(match)) return `<span class="tok-bool">${match}</span>`;
      if (/null/.test(match)) return `<span class="tok-null">${match}</span>`;
      return `<span class="tok-num">${match}</span>`;
    }
  );
}

let toastTimer;
function showToast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 2200);
}

function updateSourcePill(source) {
  if (!source) return;
  const label = $("#sourceLabel");
  if (source === "mongodb") {
    label.textContent = "MongoDB live";
  } else if (source === "local-json") {
    label.textContent = "Local JSON live";
  } else {
    label.textContent = source;
  }
}

async function apiFetch(url) {
  const started = performance.now();
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  const text = await res.text();
  const elapsed = Math.round(performance.now() - started);
  const sizeKb = (new Blob([text]).size / 1024).toFixed(1);
  const source = res.headers.get("x-data-source") || "";
  if (source) updateSourcePill(source);

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }

  return { ok: res.ok, status: res.status, statusText: res.statusText, elapsed, sizeKb, source, data };
}

/* Theme toggle */
function initTheme() {
  const btn = $("#themeToggle");
  btn.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("exerciseslib-theme", next);
    } catch {}
    showToast(`Switched to ${next} theme`);
  });
}

/* Hero counter animation */
function animateCounter(el, target) {
  if (!el || typeof target !== "number") return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) {
    el.textContent = target.toLocaleString();
    return;
  }
  const duration = 680;
  const start = performance.now();
  function frame(now) {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = Math.round(target * eased).toLocaleString();
    if (t < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

/* Hero Live JSON Terminal */
let heroActiveUrl = "/api/exercises?bodyPart=chest&limit=1";
let heroLastJson = null;

function compactForTerminal(data) {
  // Trim very long arrays/strings purely for clean above-the-fold readability
  if (data && Array.isArray(data.data) && data.data.length > 0) {
    const ex = data.data[0];
    return {
      id: ex.id,
      name: ex.name,
      bodyPart: ex.bodyPart,
      target: ex.target,
      equipment: ex.equipment,
      difficulty: ex.difficulty,
      gifUrl: ex.gifUrl,
      instructions: (ex.instructions || []).slice(0, 2),
      pagination: data.pagination || undefined,
    };
  }
  if (data && Array.isArray(data.equipment) && data.equipment.length > 6) {
    return {
      total: data.total,
      bodyParts: data.bodyParts,
      equipment: [...data.equipment.slice(0, 5), `... +${data.equipment.length - 5} more`],
      difficulties: data.difficulties,
    };
  }
  return data;
}

async function loadHeroEndpoint(url) {
  heroActiveUrl = url;
  const body = $("#heroJsonBody");
  const status = $("#heroLatency");
  const pathEl = $("#heroTermPath");
  const sizeEl = $("#heroPayloadSize");
  const stepRoute = $("#flowStepRoute");
  const stepSource = $("#flowStepSource");
  const stepCount = $("#flowStepCount");
  const stepStatus = $("#flowStepStatus");
  const steps = $$("#heroFlowSteps .flow-step");

  // Reset step animations smoothly
  steps.forEach((s) => s.classList.remove("is-done"));
  if (body) body.classList.add("is-loading");
  if (pathEl) pathEl.textContent = url;
  if (stepRoute) stepRoute.textContent = url.split("?")[0];

  try {
    const res = await apiFetch(url);
    heroLastJson = res.data;
    if (status) status.textContent = `REST v1.0 · ${res.elapsed} ms`;
    if (sizeEl) sizeEl.textContent = `${res.sizeKb} KB`;
    if (stepSource) stepSource.textContent = res.source || "server";
    if (stepStatus) stepStatus.textContent = `${res.status} OK · ${res.elapsed}ms`;

    if (stepCount) {
      if (typeof res.data?.pagination?.total === "number") {
        stepCount.textContent = `${res.data.pagination.total.toLocaleString()} matched`;
      } else if (Array.isArray(res.data?.data)) {
        stepCount.textContent = `${res.data.data.length} sampled`;
      } else if (typeof res.data?.total === "number") {
        stepCount.textContent = `${res.data.total.toLocaleString()} total`;
      } else {
        stepCount.textContent = "1 payload";
      }
    }

    if (body) {
      body.innerHTML = `<code>${highlightJson(compactForTerminal(res.data))}</code>`;
    }

    // Staggered pipeline trace reveal
    steps.forEach((s, idx) => {
      setTimeout(() => s.classList.add("is-done"), idx * 110);
    });
  } catch (err) {
    if (status) status.textContent = "Connection error";
    if (stepStatus) stepStatus.textContent = "Error";
    if (body) {
      body.innerHTML = `<code>${highlightJson({ error: err.message })}</code>`;
    }
    steps.forEach((s) => s.classList.add("is-done"));
  } finally {
    if (body) body.classList.remove("is-loading");
  }
}

async function initHeroSpotlight() {
  const pills = $$("[data-hero-ep]");
  pills.forEach((pill) => {
    pill.addEventListener("click", () => {
      pills.forEach((p) => {
        p.classList.remove("is-active");
        p.setAttribute("aria-selected", "false");
      });
      pill.classList.add("is-active");
      pill.setAttribute("aria-selected", "true");
      loadHeroEndpoint(pill.dataset.heroEp);
    });
  });

  const copyJsonBtn = $("#heroCopyJsonBtn");
  if (copyJsonBtn) {
    copyJsonBtn.addEventListener("click", () => {
      if (!heroLastJson) return;
      navigator.clipboard.writeText(JSON.stringify(heroLastJson, null, 2));
      showToast("Live JSON copied");
    });
  }

  await loadHeroEndpoint(heroActiveUrl);
}

/* Explorer */
function buildExplorerUrl() {
  const f = state.filters;
  const params = new URLSearchParams();
  if (f.q.trim()) params.set("q", f.q.trim());
  if (f.bodyPart !== "all") params.set("bodyPart", f.bodyPart);
  if (f.equipment !== "all") params.set("equipment", f.equipment);
  if (f.difficulty !== "all") params.set("difficulty", f.difficulty);
  if (f.hasGif) params.set("hasGif", "true");
  const [sortBy, order] = f.sort.split(":");
  params.set("sortBy", sortBy);
  params.set("order", order);
  params.set("page", String(f.page));
  params.set("limit", String(f.limit));
  return `/api/exercises?${params.toString()}`;
}

function renderSkeletons(count = 8) {
  $("#exerciseGrid").innerHTML = Array.from({ length: count })
    .map(() => `<div class="skeleton-card" aria-hidden="true"></div>`)
    .join("");
}

function renderExerciseCards(items, container) {
  if (!items.length) {
    container.innerHTML = `<div class="empty-state"><h3>No matching exercises</h3><p>Try clearing a filter or searching for a broader movement name.</p></div>`;
    return;
  }

  container.innerHTML = items
    .map((ex) => {
      const thumb = ex.imageUrl || ex.media?.images?.[0] || ex.gifUrl || "";
      const hasGif = Boolean(ex.gifUrl);
      const idOrSlug = ex.slug || ex.id;
      return `
        <button type="button" class="ex-card" data-exercise-id="${escapeHtml(idOrSlug)}" data-gif="${escapeHtml(ex.gifUrl || "")}" data-img="${escapeHtml(thumb)}">
          <div class="ex-media">
            ${
              thumb
                ? `<img src="${escapeHtml(thumb)}" alt="${escapeHtml(ex.name)}" loading="lazy" />`
                : `<div class="ex-media-placeholder">${escapeHtml(ex.bodyPart || "Exercise")}</div>`
            }
            ${hasGif ? `<span class="ex-media-badge">GIF</span>` : ""}
          </div>
          <div class="ex-body">
            <h3 class="ex-title">${escapeHtml(ex.name)}</h3>
            <p class="ex-target">${escapeHtml(ex.target || ex.bodyPart)}</p>
            <div class="tag-row">
              <span class="tag">${escapeHtml(ex.equipment)}</span>
              <span class="tag diff-${escapeHtml(ex.difficulty)}">${escapeHtml(ex.difficulty)}</span>
            </div>
          </div>
        </button>
      `;
    })
    .join("");

  container.querySelectorAll(".ex-card").forEach((card) => {
    const img = card.querySelector("img");
    const gif = card.dataset.gif;
    const still = card.dataset.img;
    if (img && gif && still && gif !== still) {
      card.addEventListener("mouseenter", () => {
        img.src = gif;
      });
      card.addEventListener("mouseleave", () => {
        img.src = still;
      });
    }
    if (img) {
      img.addEventListener("error", () => {
        const parent = img.parentElement;
        img.remove();
        const ph = document.createElement("div");
        ph.className = "ex-media-placeholder";
        ph.textContent = "Preview unavailable";
        parent.prepend(ph);
      });
    }
    card.addEventListener("click", () => {
      openExerciseDialog(card.dataset.exerciseId, "overview");
    });
  });
}

async function loadExplorerExercises() {
  const url = buildExplorerUrl();
  $("#explorerQueryPreview").textContent = `GET ${url}`;
  renderSkeletons(8);

  try {
    const res = await apiFetch(url);
    const items = res.data?.data || [];
    const pg = res.data?.pagination || { page: 1, totalPages: 1, total: items.length };

    renderExerciseCards(items, $("#exerciseGrid"));
    $("#resultSummary").textContent = `Showing ${items.length} of ${pg.total.toLocaleString()} exercises (${res.elapsed} ms)`;
    $("#pageInfo").textContent = `Page ${pg.page} of ${Math.max(1, pg.totalPages)}`;
    $("#prevPageBtn").disabled = pg.page <= 1;
    $("#nextPageBtn").disabled = pg.page >= pg.totalPages;
  } catch (err) {
    $("#exerciseGrid").innerHTML = `<div class="empty-state"><h3>Failed to load exercises</h3><p>${escapeHtml(err.message)}</p></div>`;
  }
}

function populateFilterOptions(meta) {
  const chipBar = $("#bodyPartChips");
  const bpButtons = (meta.bodyParts || [])
    .map(
      (bp) =>
        `<button type="button" class="chip" data-body-part="${escapeHtml(bp)}" role="tab" aria-selected="false">${escapeHtml(bp)}</button>`
    )
    .join("");
  chipBar.insertAdjacentHTML("beforeend", bpButtons);

  chipBar.addEventListener("click", (e) => {
    const btn = e.target.closest(".chip");
    if (!btn) return;
    chipBar.querySelectorAll(".chip").forEach((c) => {
      c.classList.remove("is-active");
      c.setAttribute("aria-selected", "false");
    });
    btn.classList.add("is-active");
    btn.setAttribute("aria-selected", "true");
    state.filters.bodyPart = btn.dataset.bodyPart;
    state.filters.page = 1;
    loadExplorerExercises();
  });

  const eqSelect = $("#equipmentSelect");
  eqSelect.innerHTML =
    `<option value="all">All equipment</option>` +
    (meta.equipment || [])
      .map((eq) => `<option value="${escapeHtml(eq)}">${escapeHtml(eq)}</option>`)
      .join("");
}

function bindExplorerEvents() {
  let debounce;
  $("#searchInput").addEventListener("input", (e) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      state.filters.q = e.target.value;
      state.filters.page = 1;
      loadExplorerExercises();
    }, 240);
  });

  $("#equipmentSelect").addEventListener("change", (e) => {
    state.filters.equipment = e.target.value;
    state.filters.page = 1;
    loadExplorerExercises();
  });

  $("#difficultySelect").addEventListener("change", (e) => {
    state.filters.difficulty = e.target.value;
    state.filters.page = 1;
    loadExplorerExercises();
  });

  $("#sortSelect").addEventListener("change", (e) => {
    state.filters.sort = e.target.value;
    state.filters.page = 1;
    loadExplorerExercises();
  });

  $("#hasGifCheckbox").addEventListener("change", (e) => {
    state.filters.hasGif = e.target.checked;
    state.filters.page = 1;
    loadExplorerExercises();
  });

  $("#prevPageBtn").addEventListener("click", () => {
    if (state.filters.page > 1) {
      state.filters.page -= 1;
      loadExplorerExercises();
      $("#explorer").scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });

  $("#nextPageBtn").addEventListener("click", () => {
    state.filters.page += 1;
    loadExplorerExercises();
    $("#explorer").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  $("#randomFiveBtn").addEventListener("click", async () => {
    const params = new URLSearchParams({ count: "6" });
    if (state.filters.bodyPart !== "all") params.set("bodyPart", state.filters.bodyPart);
    if (state.filters.equipment !== "all") params.set("equipment", state.filters.equipment);
    if (state.filters.difficulty !== "all") params.set("difficulty", state.filters.difficulty);
    if (state.filters.hasGif) params.set("hasGif", "true");
    const url = `/api/exercises/random?${params.toString()}`;
    $("#explorerQueryPreview").textContent = `GET ${url}`;
    renderSkeletons(6);
    const res = await apiFetch(url);
    renderExerciseCards(res.data?.data || [], $("#exerciseGrid"));
    $("#resultSummary").textContent = `Shuffled 6 random exercises (${res.elapsed} ms)`;
    $("#pageInfo").textContent = "Random sample";
    $("#prevPageBtn").disabled = true;
    $("#nextPageBtn").disabled = true;
  });

  $("#resetFiltersBtn").addEventListener("click", () => {
    state.filters = {
      bodyPart: "all",
      q: "",
      equipment: "all",
      difficulty: "all",
      sort: "name:asc",
      hasGif: false,
      page: 1,
      limit: 12,
    };
    $("#searchInput").value = "";
    $("#equipmentSelect").value = "all";
    $("#difficultySelect").value = "all";
    $("#sortSelect").value = "name:asc";
    $("#hasGifCheckbox").checked = false;
    $$("#bodyPartChips .chip").forEach((c) => {
      const isAll = c.dataset.bodyPart === "all";
      c.classList.toggle("is-active", isAll);
      c.setAttribute("aria-selected", String(isAll));
    });
    loadExplorerExercises();
  });
}

/* Exercise Detail Dialog */
async function openExerciseDialog(idOrSlug, tab = "overview") {
  const dialog = $("#exerciseDialog");
  const url = `/api/exercises/${encodeURIComponent(idOrSlug)}`;
  state.dialogUrl = url;

  $("#dialogTitle").textContent = "Loading...";
  $("#dialogEyebrow").textContent = url;
  $("#dialogEndpointUrl").textContent = `GET ${url}`;
  setDialogTab(tab);

  if (!dialog.open) dialog.showModal();

  try {
    const res = await apiFetch(url);
    if (!res.ok) throw new Error(res.data?.message || `HTTP ${res.status}`);
    const ex = res.data;
    state.dialogData = ex;

    $("#dialogEyebrow").textContent = `${ex.bodyPart} · ${ex.target}`;
    $("#dialogTitle").textContent = ex.name;
    $("#dialogDesc").textContent = ex.description || "Structured movement instructions and targeting metadata.";

    $("#dialogTags").innerHTML = [
      `<span class="tag diff-${escapeHtml(ex.difficulty)}">${escapeHtml(ex.difficulty)}</span>`,
      `<span class="tag">${escapeHtml(ex.equipment)}</span>`,
      ex.category ? `<span class="tag">${escapeHtml(ex.category)}</span>` : "",
      ex.force ? `<span class="tag">Force: ${escapeHtml(ex.force)}</span>` : "",
      ex.mechanic ? `<span class="tag">Mechanic: ${escapeHtml(ex.mechanic)}</span>` : "",
    ].join("");

    const specs = [
      ["Primary muscles", (ex.primaryMuscles || [ex.target]).filter(Boolean).join(", ") || "—"],
      ["Secondary muscles", (ex.secondaryMuscles || []).join(", ") || "None listed"],
      ["Exercise ID", ex.id || ex.exerciseId || "—"],
      ["Sources", (ex.sources || []).join(", ") || "—"],
    ];
    $("#dialogSpecs").innerHTML = specs
      .map(
        ([k, v]) => `<div class="spec-item"><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`
      )
      .join("");

    const steps = ex.instructions || [];
    $("#dialogInstructions").innerHTML = steps.length
      ? steps.map((s) => `<li>${escapeHtml(s)}</li>`).join("")
      : `<li>No step-by-step instructions recorded for this entry.</li>`;

    const gallery = [
      ex.gifUrl ? { label: "GIF", src: ex.gifUrl } : null,
      ...(ex.media?.images || []).slice(0, 4).map((src, idx) => ({ label: `IMG ${idx + 1}`, src })),
    ].filter(Boolean);

    const uniqueGallery = [];
    const seen = new Set();
    for (const item of gallery) {
      if (!seen.has(item.src)) {
        seen.add(item.src);
        uniqueGallery.push(item);
      }
    }

    const mainImg = $("#dialogImg");
    const fallback = $("#dialogImgFallback");
    const strip = $("#dialogThumbStrip");

    if (uniqueGallery.length) {
      mainImg.hidden = false;
      fallback.hidden = true;
      mainImg.src = uniqueGallery[0].src;
      mainImg.alt = `${ex.name} preview`;
      mainImg.onerror = () => {
        mainImg.hidden = true;
        fallback.hidden = false;
      };
      strip.innerHTML = uniqueGallery
        .map(
          (g, idx) => `
          <button type="button" class="thumb-btn ${idx === 0 ? "is-active" : ""}" data-src="${escapeHtml(g.src)}" title="${escapeHtml(g.label)}">
            <img src="${escapeHtml(g.src)}" alt="${escapeHtml(g.label)}" />
          </button>`
        )
        .join("");
      strip.querySelectorAll(".thumb-btn").forEach((b) => {
        b.addEventListener("click", () => {
          strip.querySelectorAll(".thumb-btn").forEach((x) => x.classList.remove("is-active"));
          b.classList.add("is-active");
          mainImg.hidden = false;
          fallback.hidden = true;
          mainImg.src = b.dataset.src;
        });
      });
    } else {
      mainImg.hidden = true;
      fallback.hidden = false;
      strip.innerHTML = "";
    }

    $("#dialogJsonViewer").innerHTML = `<code>${highlightJson(ex)}</code>`;
  } catch (err) {
    $("#dialogTitle").textContent = "Error loading exercise";
    $("#dialogJsonViewer").innerHTML = `<code>${highlightJson({ error: err.message })}</code>`;
  }
}

function setDialogTab(tab) {
  $$("[data-dialog-tab]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.dialogTab === tab);
  });
  $("#dialogOverview").hidden = tab !== "overview";
  $("#dialogJsonPane").hidden = tab !== "json";
}

function initDialog() {
  const dialog = $("#exerciseDialog");
  $("#dialogClose").addEventListener("click", () => dialog.close());
  // Light dismiss on backdrop click
  dialog.addEventListener("click", (e) => {
    const rect = dialog.getBoundingClientRect();
    const inside =
      e.clientX >= rect.left &&
      e.clientX <= rect.right &&
      e.clientY >= rect.top &&
      e.clientY <= rect.bottom;
    if (!inside) dialog.close();
  });

  $$("[data-dialog-tab]").forEach((btn) => {
    btn.addEventListener("click", () => setDialogTab(btn.dataset.dialogTab));
  });

  $("#dialogCopyJsonBtn").addEventListener("click", () => {
    if (!state.dialogData) return;
    navigator.clipboard.writeText(JSON.stringify(state.dialogData, null, 2));
    showToast("Exercise JSON copied");
  });
}

/* API Playground */
function buildPlaygroundUrl() {
  const ep = state.playground.endpoint;
  const p = state.playground.params;

  if (ep === "info") return "/api/info";
  if (ep === "summary") return "/api/summary";
  if (ep === "meta") return "/api/exercises/meta";
  if (ep === "detail") return `/api/exercises/${encodeURIComponent(p.idOrSlug || "3-4-sit-up")}`;

  const qs = new URLSearchParams();
  if (ep === "random") {
    qs.set("count", p.count || "4");
  } else {
    qs.set("page", p.page || "1");
    qs.set("limit", p.limit || "6");
  }
  if (p.q && p.q.trim()) qs.set("q", p.q.trim());
  if (p.bodyPart && p.bodyPart !== "all") qs.set("bodyPart", p.bodyPart);
  if (p.equipment && p.equipment !== "all") qs.set("equipment", p.equipment);
  if (p.difficulty && p.difficulty !== "all") qs.set("difficulty", p.difficulty);
  if (p.hasGif === "true") qs.set("hasGif", "true");
  return `/api/exercises${ep === "random" ? "/random" : ""}?${qs.toString()}`;
}

function renderSnippet() {
  const relUrl = buildPlaygroundUrl();
  const fullUrl = `${window.location.origin}${relUrl}`;
  const mode = state.playground.snippetMode;
  let out = fullUrl;

  if (mode === "curl") {
    out = `curl -s "${fullUrl}" | jq`;
  } else if (mode === "js") {
    out = `const res = await fetch("${fullUrl}");\nconst data = await res.json();\nconsole.log(data);`;
  }
  $("#snippetOutput").textContent = out;
}

function renderParamFields() {
  const ep = state.playground.endpoint;
  const p = state.playground.params;
  const container = $("#paramsFields");

  if (ep === "info" || ep === "summary" || ep === "meta") {
    container.innerHTML = `<p class="params-empty">This public endpoint takes no required query parameters. Click <strong>Send request</strong> to inspect live output.</p>`;
    renderSnippet();
    return;
  }

  if (ep === "detail") {
    container.innerHTML = `
      <div class="param-group full">
        <label for="pg-idOrSlug">exerciseId, slug, or Mongo _id</label>
        <input id="pg-idOrSlug" data-param="idOrSlug" type="text" value="${escapeHtml(p.idOrSlug)}" placeholder="e.g. 3-4-sit-up or 0001" />
      </div>
    `;
  } else {
    const bpOptions = ["all", ...(state.meta?.bodyParts || ["chest", "back", "waist", "upper legs", "shoulders", "upper arms"])]
      .map((bp) => `<option value="${escapeHtml(bp)}" ${p.bodyPart === bp ? "selected" : ""}>${escapeHtml(bp)}</option>`)
      .join("");
    const eqOptions = ["all", ...(state.meta?.equipment || ["barbell", "dumbbell", "body weight", "cable", "kettlebell"])]
      .map((eq) => `<option value="${escapeHtml(eq)}" ${p.equipment === eq ? "selected" : ""}>${escapeHtml(eq)}</option>`)
      .join("");

    container.innerHTML = `
      <div class="param-group full">
        <label for="pg-q">Search query (q)</label>
        <input id="pg-q" data-param="q" type="text" value="${escapeHtml(p.q)}" placeholder="e.g. press, curl, squat" />
      </div>
      <div class="param-group">
        <label for="pg-bp">bodyPart</label>
        <select id="pg-bp" data-param="bodyPart">${bpOptions}</select>
      </div>
      <div class="param-group">
        <label for="pg-eq">equipment</label>
        <select id="pg-eq" data-param="equipment">${eqOptions}</select>
      </div>
      <div class="param-group">
        <label for="pg-diff">difficulty</label>
        <select id="pg-diff" data-param="difficulty">
          ${["all", "beginner", "intermediate", "expert"]
            .map((d) => `<option value="${d}" ${p.difficulty === d ? "selected" : ""}>${d}</option>`)
            .join("")}
        </select>
      </div>
      <div class="param-group">
        <label for="pg-gif">hasGif</label>
        <select id="pg-gif" data-param="hasGif">
          <option value="false" ${p.hasGif !== "true" ? "selected" : ""}>Any</option>
          <option value="true" ${p.hasGif === "true" ? "selected" : ""}>true</option>
        </select>
      </div>
      ${
        ep === "random"
          ? `<div class="param-group">
              <label for="pg-count">count (1–50)</label>
              <input id="pg-count" data-param="count" type="number" min="1" max="50" value="${escapeHtml(p.count)}" />
            </div>`
          : `<div class="param-group">
              <label for="pg-limit">limit (1–200)</label>
              <input id="pg-limit" data-param="limit" type="number" min="1" max="200" value="${escapeHtml(p.limit)}" />
            </div>
            <div class="param-group">
              <label for="pg-page">page</label>
              <input id="pg-page" data-param="page" type="number" min="1" value="${escapeHtml(p.page)}" />
            </div>`
      }
    `;
  }

  container.querySelectorAll("[data-param]").forEach((el) => {
    el.addEventListener("input", () => {
      state.playground.params[el.dataset.param] = el.value;
      renderSnippet();
    });
    el.addEventListener("change", () => {
      state.playground.params[el.dataset.param] = el.value;
      renderSnippet();
    });
  });

  renderSnippet();
}

function renderResponseView() {
  const view = state.playground.viewMode;
  const jsonEl = $("#jsonViewer");
  const cardsEl = $("#cardsPreview");

  if (view === "json") {
    jsonEl.hidden = false;
    cardsEl.hidden = true;
    jsonEl.innerHTML = `<code>${highlightJson(state.playground.lastData)}</code>`;
    return;
  }

  jsonEl.hidden = true;
  cardsEl.hidden = false;

  const data = state.playground.lastData;
  let items = [];
  if (Array.isArray(data?.data)) {
    items = data.data;
  } else if (data && typeof data === "object" && data.name && data.bodyPart) {
    items = [data];
  }

  if (!items.length) {
    cardsEl.innerHTML = `<div class="empty-state"><p>This response does not contain exercise cards. Switch to <strong>JSON</strong> to inspect the full payload.</p></div>`;
    return;
  }

  cardsEl.innerHTML = items
    .map((ex) => {
      const thumb = ex.gifUrl || ex.imageUrl || ex.media?.images?.[0] || "";
      return `
        <button type="button" class="mini-card" data-id="${escapeHtml(ex.slug || ex.id)}">
          ${thumb ? `<img src="${escapeHtml(thumb)}" alt="${escapeHtml(ex.name)}" loading="lazy" />` : ""}
          <div class="mini-card-body">
            <h4 class="mini-card-title">${escapeHtml(ex.name)}</h4>
            <span class="mini-card-meta">${escapeHtml(ex.bodyPart)} · ${escapeHtml(ex.equipment)}</span>
          </div>
        </button>
      `;
    })
    .join("");

  cardsEl.querySelectorAll(".mini-card").forEach((b) => {
    b.addEventListener("click", () => openExerciseDialog(b.dataset.id, "overview"));
  });
}

function displayApiResult(url, result) {
  state.playground.lastUrl = url;
  state.playground.lastData = result.data;

  const chip = $("#respStatus");
  chip.className = `status-chip ${result.ok ? "ok" : "err"}`;
  chip.textContent = `${result.status} ${result.statusText || (result.ok ? "OK" : "Error")}`;

  $("#respTime").textContent = `${result.elapsed} ms`;
  $("#respSize").textContent = `${result.sizeKb} KB`;
  $("#respSource").textContent = `Source: ${result.source || "server"}`;

  renderResponseView();
}

async function executePlaygroundRequest(customUrl) {
  const url = customUrl || buildPlaygroundUrl();
  const chip = $("#respStatus");
  chip.className = "status-chip run";
  chip.textContent = "Fetching...";

  try {
    const res = await apiFetch(url);
    displayApiResult(url, res);
  } catch (err) {
    chip.className = "status-chip err";
    chip.textContent = "Network error";
    state.playground.lastData = { error: err.message };
    renderResponseView();
  }
}

/* Automated Public API Test Suite */
function renderTestSuiteRows() {
  const list = $("#testList");
  list.innerHTML = PUBLIC_TESTS.map((t) => {
    const r = state.testResults.get(t.key);
    let badge = `<span class="status-chip">Pending</span>`;
    let latency = "—";
    if (r?.running) {
      badge = `<span class="status-chip run">Testing...</span>`;
    } else if (r) {
      badge = `<span class="status-chip ${r.passed ? "ok" : "err"}">${r.passed ? "PASS" : "FAIL"} ${r.status}</span>`;
      latency = `${r.elapsed} ms · ${r.sizeKb} KB`;
    }
    return `
      <button type="button" class="test-row" data-test-key="${t.key}">
        <div class="test-row-info">
          <span class="test-row-path">GET ${escapeHtml(t.path)}</span>
          <span class="test-row-label">${escapeHtml(t.label)}</span>
        </div>
        <div class="test-row-result">
          ${badge}
          <span class="latency-mini">${latency}</span>
        </div>
      </button>
    `;
  }).join("");

  list.querySelectorAll(".test-row").forEach((row) => {
    row.addEventListener("click", () => {
      const key = row.dataset.testKey;
      const t = PUBLIC_TESTS.find((x) => x.key === key);
      const r = state.testResults.get(key);
      if (t) {
        selectEndpointTab(t.key);
      }
      if (r && !r.running) {
        displayApiResult(t.path, r);
      } else if (t) {
        executePlaygroundRequest(t.path);
      }
    });
  });
}

async function runAllPublicTests() {
  const btn = $("#runAllTestsBtn");
  btn.disabled = true;
  btn.textContent = "Running tests...";
  $("#suiteSummary").textContent = "Sending live GET requests to all 6 public endpoints...";

  for (const t of PUBLIC_TESTS) {
    state.testResults.set(t.key, { running: true });
  }
  renderTestSuiteRows();

  let passedCount = 0;
  let totalMs = 0;

  await Promise.all(
    PUBLIC_TESTS.map(async (t) => {
      try {
        const res = await apiFetch(t.path);
        const passed = res.ok && Boolean(t.check(res.data));
        if (passed) passedCount += 1;
        totalMs += res.elapsed;
        state.testResults.set(t.key, { ...res, passed, running: false });
      } catch (err) {
        state.testResults.set(t.key, {
          ok: false,
          status: 0,
          statusText: "ERR",
          elapsed: 0,
          sizeKb: "0.0",
          data: { error: err.message },
          passed: false,
          running: false,
        });
      }
      renderTestSuiteRows();
    })
  );

  const avgMs = Math.round(totalMs / PUBLIC_TESTS.length);
  const allOk = passedCount === PUBLIC_TESTS.length;
  $("#suiteSummary").textContent = `Completed ${PUBLIC_TESTS.length} live checks. Click any row to inspect its exact JSON response below.`;
  $("#suiteCounters").innerHTML = `
    <span class="status-chip ${allOk ? "ok" : "err"}">${passedCount}/${PUBLIC_TESTS.length} passed</span>
    <span class="status-chip">Avg ${avgMs} ms</span>
  `;

  // Show the first test result automatically if nothing was loaded yet
  const first = state.testResults.get("list");
  if (first && !first.running) {
    displayApiResult(PUBLIC_TESTS[3].path, first);
  }

  btn.disabled = false;
  btn.textContent = "Run all public API tests";
  showToast(`${passedCount}/${PUBLIC_TESTS.length} public API tests passed`);
}

function selectEndpointTab(ep) {
  state.playground.endpoint = ep;
  $$("#endpointList .endpoint-item").forEach((b) => {
    const active = b.dataset.endpoint === ep;
    b.classList.toggle("is-active", active);
    b.setAttribute("aria-selected", String(active));
  });
  renderParamFields();
}

function initPlayground() {
  renderTestSuiteRows();
  renderParamFields();

  $("#runAllTestsBtn").addEventListener("click", runAllPublicTests);
  $("#sendRequestBtn").addEventListener("click", () => executePlaygroundRequest());

  $$("#endpointList .endpoint-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectEndpointTab(btn.dataset.endpoint);
      executePlaygroundRequest();
    });
  });

  $$("[data-snippet]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.playground.snippetMode = btn.dataset.snippet;
      $$("[data-snippet]").forEach((x) => x.classList.toggle("is-active", x === btn));
      renderSnippet();
    });
  });

  $$("[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.playground.viewMode = btn.dataset.view;
      $$("[data-view]").forEach((x) => x.classList.toggle("is-active", x === btn));
      renderResponseView();
    });
  });

  $("#copySnippetBtn").addEventListener("click", () => {
    navigator.clipboard.writeText($("#snippetOutput").textContent);
    showToast("Request snippet copied");
  });

  $("#copyJsonBtn").addEventListener("click", () => {
    if (state.playground.lastData == null) return;
    navigator.clipboard.writeText(JSON.stringify(state.playground.lastData, null, 2));
    showToast("Response JSON copied");
  });

  $("#downloadJsonBtn").addEventListener("click", () => {
    if (state.playground.lastData == null) return;
    const blob = new Blob([JSON.stringify(state.playground.lastData, null, 2)], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `exerciseslib-${state.playground.endpoint}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast("Downloaded JSON response");
  });
}

/* Analytics */
function renderBarChart(containerId, entries, altColor = false) {
  const container = $(containerId);
  if (!container || !entries.length) return;
  const max = Math.max(...entries.map(([, val]) => val), 1);

  container.innerHTML = entries
    .map(
      ([label, val]) => `
      <div class="bar-row">
        <span class="bar-label" title="${escapeHtml(label)}">${escapeHtml(label)}</span>
        <div class="bar-track">
          <div class="bar-fill ${altColor ? "alt" : ""}" data-width="${Math.round((val / max) * 100)}"></div>
        </div>
        <span class="bar-val">${val.toLocaleString()}</span>
      </div>`
    )
    .join("");

  if (analyticsRevealed) {
    requestAnimationFrame(() => {
      container.querySelectorAll(".bar-fill").forEach((bar) => {
        bar.style.width = `${bar.dataset.width}%`;
      });
    });
  }
}

function renderSummary(summary) {
  state.summary = summary;
  animateCounter($("#metricTotal"), summary.totalExercises);
  animateCounter($("#metricGifs"), summary.withGif);
  animateCounter($("#metricBodyParts"), Object.keys(summary.byBodyPart || {}).length);
  animateCounter($("#metricEquipment"), Object.keys(summary.byEquipment || {}).length);

  const bpEntries = Object.entries(summary.byBodyPart || {}).sort((a, b) => b[1] - a[1]);
  const eqEntries = Object.entries(summary.byEquipment || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);
  const diffEntries = ["beginner", "intermediate", "expert"]
    .filter((d) => summary.byDifficulty?.[d])
    .map((d) => [d, summary.byDifficulty[d]]);

  renderBarChart("#bodyPartChart", bpEntries, false);
  renderBarChart("#equipmentChart", eqEntries, true);
  renderBarChart("#difficultyChart", diffEntries, false);

  const total = summary.totalExercises || 1;
  const pct = (n) => `${Math.round((n / total) * 100)}%`;
  $("#coverageList").innerHTML = `
    <div class="cov-card"><strong>${pct(summary.withGif || 0)}</strong><span>GIF animations</span></div>
    <div class="cov-card"><strong>${pct(summary.withImages || 0)}</strong><span>Form images</span></div>
    <div class="cov-card"><strong>${pct(summary.withInstructions || 0)}</strong><span>Step guides</span></div>
  `;
}

/* Scroll Progress, Parallax & Reveal Animations */
let analyticsRevealed = false;
function animateVisibleBars() {
  $$("#analytics .bar-fill").forEach((bar) => {
    bar.style.width = `${bar.dataset.width}%`;
  });
}

function initScrollAnimations() {
  const header = $(".site-header");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Assign reveal classes to page sections cleanly
  $$(".section-head, .test-suite-panel, .playground-grid, .table-wrap, .footer-inner").forEach((el) => {
    el.classList.add("reveal");
  });
  $$(".pillars-grid, .analytics-grid").forEach((el) => {
    el.classList.add("reveal-stagger");
  });

  if (reduceMotion) {
    $$(".reveal, .reveal-stagger").forEach((el) => el.classList.add("is-visible"));
    analyticsRevealed = true;
    animateVisibleBars();
    return;
  }

  // Smooth scroll-aware glass header
  let ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const y = window.scrollY || 0;
      if (header) header.classList.toggle("is-scrolled", y > 20);
      ticking = false;
    });
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // IntersectionObserver for smooth scroll reveals
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        if (entry.target.classList.contains("analytics-grid")) {
          analyticsRevealed = true;
          animateVisibleBars();
        }
        observer.unobserve(entry.target);
      });
    },
    { threshold: 0.14, rootMargin: "0px 0px -40px 0px" }
  );

  $$(".reveal, .reveal-stagger").forEach((el) => observer.observe(el));
}

/* Bootstrap */
async function init() {
  initTheme();
  initDialog();
  bindExplorerEvents();
  initPlayground();
  initScrollAnimations();

  const [metaRes, summaryRes] = await Promise.all([
    apiFetch("/api/exercises/meta"),
    apiFetch("/api/summary"),
  ]);

  if (metaRes.ok) {
    state.meta = metaRes.data;
    populateFilterOptions(metaRes.data);
  }
  if (summaryRes.ok) {
    renderSummary(summaryRes.data);
  }

  renderParamFields();
  await Promise.all([
    initHeroSpotlight(),
    loadExplorerExercises(),
    executePlaygroundRequest("/api/exercises?bodyPart=chest&limit=6&page=1"),
  ]);
}

init().catch((err) => {
  console.error("Failed to initialize ExercisesLib UI:", err);
  showToast("Could not connect to API backend");
});
