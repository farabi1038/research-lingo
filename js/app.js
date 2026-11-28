/* Research Lingo -- UI. All progress lives in this browser's localStorage (export a backup in Settings). */
(function () {
  "use strict";

  const E = window.RLEngine;
  const PATH = window.RL_PATH || [];
  const OWN = window.RL_OWN || [];
  const OWN_NAMES = ["Ibne Farabi Shihab", "Sanjeda Akter"];
  const KEY = "research-lingo-v1";

  const THREAD_ICON = {
    "Compression & efficient inference": "🗜️",
    "Reasoning & verification": "🧩",
    "Rewards, RL & adaptive learning": "🎯",
    "Calibration, uncertainty & risk": "📏",
    "State space & long context": "🌀",
    "Knowledge, retrieval & grounding": "🔎",
    "Clustering, coresets & geometry": "🔷",
    "Temporal video & safety": "🎬",
    "ML systems & hardware": "⚙️",
  };
  const UNITS = [
    { key: "Start here", blurb: "Closest to your research — read these first", color: "#4f46e5" },
    { key: "Next", blurb: "Broaden the core threads", color: "#0f9488" },
    { key: "Specialist", blurb: "Deep dives and adjacent areas", color: "#9333ea" },
    { key: E.OWN_UNITS.published, blurb: "By Ibne Farabi Shihab & Sanjeda Akter — published or accepted", color: "#b45309" },
    { key: E.OWN_UNITS.under_review, blurb: "arXiv preprints not yet listed as published — likely under review", color: "#475569" },
    { key: "My additions", blurb: "Papers you added from the Library or by hand", color: "#ea580c" },
  ];
  const OWN_PROMPTS = {
    published: {
      why: "Your published work — re-reading keeps the story sharp for talks, rebuttals and follow-ups.",
      q: "Can you state the contribution in one sentence, name its biggest limitation, and the follow-up experiment you'd run next?",
    },
    under_review: {
      why: "Under review — read it the way a skeptical reviewer would.",
      q: "What's the weakest claim? Which baseline or ablation would a reviewer ask for — and is it already in the paper?",
    },
  };
  const STATUS_LABEL = { not_started: "Not started", reading: "Reading", read: "Read" };

  const $ = (sel) => document.querySelector(sel);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safeUrl = (u) => (/^https?:\/\//i.test(String(u || "").trim()) ? String(u).trim() : "");
  const icon = (thread) => THREAD_ICON[thread] || "📄";
  const shortTitle = (t) => {
    const i = t.indexOf(":");
    if (i > 3 && i < 60) return t.slice(0, i);
    return t.length > 52 ? t.slice(0, 50) + "…" : t;
  };
  const fmtDay = (k, opts) => E.parseDay(k).toLocaleDateString(undefined, opts || { weekday: "short", month: "short", day: "numeric" });
  const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");

  /* ---------------- state ---------------- */
  let state = load();
  const ui = {
    tab: "path",
    sheet: null, // {type:"paper", id} | {type:"add"}
    lib: { q: "", venue: "", year: "", theme: "", format: "", hideAdded: false, limit: 40 },
    celebrations: [],
  };

  function normalize(s) {
    const base = E.emptyState();
    if (!s || typeof s !== "object") return null;
    const out = Object.assign({}, base, s);
    out.settings = Object.assign({}, base.settings, s.settings);
    ["hiddenUnits", "collapsedUnits"].forEach((k) => { if (!Array.isArray(out.settings[k])) out.settings[k] = []; });
    out.goalByDate = s.goalByDate && typeof s.goalByDate === "object" ? s.goalByDate : {};
    out.papers = s.papers && typeof s.papers === "object" ? s.papers : {};
    out.log = (Array.isArray(s.log) ? s.log : []).filter((e) =>
      e && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && typeof e.xp === "number" && E.ACTIONS[e.action]);
    out.custom = (Array.isArray(s.custom) ? s.custom : []).filter((p) => p && p.id && typeof p.t === "string");
    out.seenBadges = Array.isArray(s.seenBadges) ? s.seenBadges : [];
    out.seenFrozen = Array.isArray(s.seenFrozen) ? s.seenFrozen : [];
    return out;
  }

  function load() {
    let s = null;
    try { s = normalize(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { s = null; }
    if (s) return s;
    // First run: carry over "Your progress" from the spreadsheet (no XP -- streaks start today).
    s = normalize(E.emptyState());
    PATH.forEach((p) => {
      if (/^read$/i.test(p.progress || "")) s.papers[p.id] = { status: "read", notes: "", imported: true };
      else if (/reading|progress/i.test(p.progress || "")) s.papers[p.id] = { status: "reading", notes: "", imported: true };
    });
    return s;
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { toast("⚠️ Couldn't save — storage is blocked or full. Export a backup!"); }
  }

  const allPapers = () => E.allPathPapers(state, PATH, OWN);
  const unitHidden = (u) => state.settings.hiddenUnits.includes(u);

  function derive() {
    // Hidden units (Settings) are left out of the path, counts and stats; their progress is kept.
    const papers = allPapers().filter((p) => !unitHidden(p.unit));
    const streak = E.computeStreak(state);
    const xp = E.totalXp(state);
    return {
      papers, streak, xp,
      level: E.levelInfo(xp),
      counts: E.paperCounts(state, papers),
      badges: E.computeBadges(state, papers, streak),
    };
  }

  function nextPaper(papers) {
    const st = (p) => E.paperState(state, p.id).status;
    return papers.find((p) => st(p) === "reading") || papers.find((p) => st(p) === "not_started") || null;
  }

  /* ---------------- rendering ---------------- */
  function renderAll() {
    hideTip();
    const d = derive();
    renderTop(d);
    renderView(d);
    if (ui.sheet) renderSheet();
    document.querySelectorAll(".tabbar button").forEach((b) =>
      b.setAttribute("aria-current", b.dataset.tab === ui.tab ? "page" : "false"));
  }

  function renderTop(d) {
    const s = d.streak;
    const cls = s.todayMet ? "lit" : s.atRisk ? "risk" : "";
    $("#top-stats").innerHTML = `
      <button class="chip streak ${cls}" data-act="tab" data-tab="stats"
        title="${s.todayMet ? "Streak extended today" : s.atRisk ? "Streak at risk — read today!" : "Day streak"}"
        aria-label="${s.current} day streak">🔥<b>${s.current}</b></button>
      <span class="chip" title="Streak freezes (earn one every 7 streak days, max ${E.MAX_FREEZES})" aria-label="${s.freezes} streak freezes">❄️<b>${s.freezes}</b></span>
      <span class="chip" title="Papers read" aria-label="${d.counts.read} papers read">📄<b>${d.counts.read}</b></span>
      <button class="chip level" data-act="tab" data-tab="stats" title="${esc(d.level.rank)}" aria-label="Level ${d.level.level}">Lv<b>${d.level.level}</b></button>`;
  }

  function renderView(d) {
    const v = $("#view");
    if (ui.tab === "library" && $("#lib-q")) { renderLibResults(); return; }
    if (ui.tab === "path") v.innerHTML = viewPath(d);
    else if (ui.tab === "library") { v.innerHTML = viewLibraryShell(); initLibrary(); }
    else if (ui.tab === "stats") v.innerHTML = viewStats(d);
    else v.innerHTML = viewSettings(d);
  }

  function ring(frac, size) {
    const r = (size - 10) / 2, c = 2 * Math.PI * r;
    return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-track"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-fill"
        stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.min(1, frac))}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    </svg>`;
  }

  /* ----- Path ----- */
  function viewPath(d) {
    const s = d.streak, left = Math.max(0, s.goal - s.todayXp);
    let msg;
    if (s.todayMet) msg = `Goal met — your <b>${s.current}-day</b> streak is safe. Extra reading is bonus XP.`;
    else if (s.atRisk) msg = `<b>${left} XP</b> more today keeps your <b>${s.current}-day</b> streak alive.`;
    else if (state.log.length) msg = `Start a new streak — <b>${left} XP</b> to go today.`;
    else msg = `Earn <b>${s.goal} XP</b> today to start your streak. A focused 25-min session is 20 XP.`;
    const next = nextPaper(d.papers);
    const nextState = next ? E.paperState(state, next.id).status : null;

    let html = `
      <section class="today card ${s.todayMet ? "done" : s.atRisk ? "risk" : ""}">
        <div class="today-row">
          <div class="ring-wrap">${ring(s.todayXp / s.goal, 84)}<div class="ring-label"><b>${s.todayXp}</b><small>/ ${s.goal} XP</small></div></div>
          <div class="today-text">
            <div class="eyebrow">Today's goal</div>
            <p>${msg}</p>
            <div class="mini">📄 ${d.counts.read} of ${d.counts.total} papers read · ${d.counts.reading} in progress</div>
          </div>
        </div>
        ${next ? `<button class="btn primary block" data-act="open-paper" data-id="${esc(next.id)}">
            ${nextState === "reading" ? "Continue" : "Start"} #${next.order}: ${esc(shortTitle(next.t))}</button>`
          : `<button class="btn primary block" data-act="tab" data-tab="library">🎉 Path complete — add more papers</button>`}
      </section>`;

    // Known units in order; any other tier name from the spreadsheet goes before "My additions".
    let n = 0;
    allUnits(d.papers).forEach((u) => {
      const ps = d.papers.filter((p) => p.unit === u.key);
      if (unitHidden(u.key) || (!ps.length && u.key !== "My additions")) return;
      n++;
      const read = ps.filter((p) => E.paperState(state, p.id).status === "read").length;
      const collapsed = state.settings.collapsedUnits.includes(u.key);
      html += `
        <section class="unit" style="--u:${u.color}">
          <header class="unit-head">
            <div><div class="eyebrow">Unit ${n}</div><h2>${esc(u.key)}</h2><p>${esc(u.blurb)}</p></div>
            <div class="unit-count"><b>${read}</b>/${ps.length}</div>
            <div class="meter light" aria-hidden="true"><span style="width:${ps.length ? (100 * read) / ps.length : 0}%"></span></div>
            <button class="unit-toggle" data-act="toggle-unit" data-unit="${esc(u.key)}" aria-expanded="${!collapsed}">${collapsed ? "Show papers ▾" : "Hide papers ▴"}</button>
          </header>
          ${collapsed ? "" : `<div class="path">
            ${ps.map((p, i) => {
              const st = E.paperState(state, p.id).status;
              const isNext = next && next.id === p.id;
              const off = Math.round(Math.sin(i * 0.85) * 70);
              return `<div class="node-row${isNext ? " has-next" : ""}" style="--off:${off}px">
                <button class="node ${st} ${isNext ? "next" : ""}" data-act="open-paper" data-id="${esc(p.id)}"
                  aria-label="${esc(`#${p.order} ${p.t} — ${STATUS_LABEL[st]}`)}">
                  ${isNext ? `<span class="next-bubble">${st === "reading" ? "CONTINUE" : "START"}</span>` : ""}
                  <span class="node-face" aria-hidden="true">${st === "read" ? "✓" : p.own && !THREAD_ICON[p.thread] ? "📝" : icon(p.thread)}</span>
                </button>
                <div class="node-cap"><span class="node-num">#${p.order}</span> ${esc(shortTitle(p.t))}</div>
              </div>`;
            }).join("")}
            ${u.key === "My additions" ? `<div class="node-row" style="--off:${Math.round(Math.sin(ps.length * 0.85) * 70)}px">
                <button class="node add" data-act="tab" data-tab="library" aria-label="Add papers from the Library"><span class="node-face">＋</span></button>
                <div class="node-cap">Add papers</div></div>` : ""}
          </div>`}
        </section>`;
    });
    return html;
  }

  // Units in display order: spreadsheet tiers, any extra tier names, own papers, then additions.
  function allUnits(papers) {
    const known = UNITS.map((u) => u.key);
    const extra = Array.from(new Set(papers.map((p) => p.unit))).filter((k) => !known.includes(k))
      .map((k) => ({ key: k, blurb: "", color: "#4f46e5" }));
    return UNITS.slice(0, 3).concat(extra, UNITS.slice(3));
  }

  /* ----- Paper sheet ----- */
  function openSheet(sheet) {
    ui.sheet = sheet;
    ui.lastFocus = document.activeElement;
    renderSheet();
    const panel = $("#sheet .sheet-panel");
    if (panel) panel.focus();
  }
  function closeSheet() {
    ui.sheet = null;
    const el = $("#sheet");
    el.hidden = true; el.innerHTML = "";
    document.body.classList.remove("no-scroll");
    if (ui.lastFocus && document.contains(ui.lastFocus)) ui.lastFocus.focus();
  }

  function renderSheet() {
    const el = $("#sheet");
    const prevScroll = el.querySelector(".sheet-panel") ? el.querySelector(".sheet-panel").scrollTop : 0;
    let body = "";
    if (ui.sheet.type === "paper") {
      const p = allPapers().find((x) => x.id === ui.sheet.id);
      if (!p) { closeSheet(); return; }
      body = sheetPaper(p);
    } else body = sheetAdd();
    el.innerHTML = `<div class="sheet-backdrop" data-act="close-sheet"></div>
      <div class="sheet-panel" role="dialog" aria-modal="true" tabindex="-1" aria-label="Paper details">
        <button class="icon-btn close" data-act="close-sheet" aria-label="Close">✕</button>${body}</div>`;
    el.hidden = false;
    document.body.classList.add("no-scroll");
    el.querySelector(".sheet-panel").scrollTop = prevScroll;
  }

  function sheetPaper(p) {
    const ps = E.paperState(state, p.id);
    const entries = state.log.filter((e) => e.paperId === p.id).sort((a, b) => b.ts - a.ts);
    const finished = entries.some((e) => e.action === "finish");
    const url = safeUrl(p.u);
    const isCustom = state.custom.some((c) => c.id === p.id);
    const prompt = p.own ? OWN_PROMPTS[p.status] || OWN_PROMPTS.under_review : {};
    const why = p.why || prompt.why, q = p.q || prompt.q;
    const LINK_LABEL = { arxiv: "arXiv", doi: "DOI", pdf: "PDF", html: "Anthology", code: "Code", website: "Website" };
    const extraLinks = Object.keys(p.links || {}).map((k) => [k, safeUrl(p.links[k])]).filter((x) => x[1] && x[1] !== url);
    return `
      <div class="chips-row">
        <span class="tag">#${p.order}</span>
        ${p.vy ? `<span class="tag">${esc(p.vy)}</span>` : ""}
        ${p.f ? `<span class="tag">${esc(p.f)}</span>` : ""}
        <span class="tag unit-tag">${esc(p.unit)}</span>
        ${p.tm === "Scheduled" ? `<span class="tag warn">Scheduled</span>` : ""}
      </div>
      <h2 class="paper-title">${esc(p.t)}</h2>
      ${p.authors && p.authors.length ? `<div class="authors">${p.authors.map((a) => OWN_NAMES.includes(a) ? `<b>${esc(a)}</b>` : esc(a)).join(", ")}</div>` : ""}
      ${p.venueFull ? `<div class="hint">${esc(p.venueFull)}</div>` : ""}
      ${p.thread ? `<div class="thread">${icon(p.thread)} ${esc(p.thread)}</div>` : ""}
      ${why ? `<div class="callout"><div class="eyebrow">Why read it</div>${esc(why)}</div>` : ""}
      ${q ? `<div class="callout q"><div class="eyebrow">Question to take into the paper</div>${esc(q)}</div>` : ""}
      ${url ? `<a class="btn block" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open paper ↗</a>` : ""}
      ${extraLinks.length ? `<div class="btn-row">${extraLinks.map(([k, u]) =>
        `<a class="btn small ghost" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(LINK_LABEL[k] || k)} ↗</a>`).join("")}</div>` : ""}

      <h3>Status</h3>
      <div class="seg" role="radiogroup" aria-label="Status">
        ${["not_started", "reading", "read"].map((s) =>
          `<button role="radio" aria-checked="${ps.status === s}" class="${ps.status === s ? "on" : ""}" data-act="set-status" data-id="${esc(p.id)}" data-status="${s}">${STATUS_LABEL[s]}</button>`).join("")}
      </div>
      <p class="hint">Changing status by hand gives no XP — log your reading below to earn it.</p>

      <h3>Log reading · earn XP</h3>
      <div class="actions">
        ${Object.keys(E.ACTIONS).map((k) => {
          const a = E.ACTIONS[k], dis = k === "finish" && finished;
          return `<button class="act" data-act="log" data-id="${esc(p.id)}" data-action="${k}" ${dis ? "disabled" : ""}>
            <span class="act-icon" aria-hidden="true">${a.icon}</span>
            <span class="act-label">${esc(dis ? "Already finished" : a.label)}</span>
            <span class="xp-pill">+${a.xp} XP</span></button>`;
        }).join("")}
      </div>

      <h3><label for="notes">Notes & takeaways</label></h3>
      <textarea id="notes" data-notes-id="${esc(p.id)}" rows="5" placeholder="Key idea, method, numbers worth remembering, your answer to the question above…">${esc(ps.notes || "")}</textarea>
      <p class="hint" id="notes-saved">Saved automatically.</p>

      ${entries.length ? `<h3>History</h3><ul class="log-list">${entries.map(logItem).join("")}</ul>` : ""}
      ${isCustom ? `<button class="btn danger block" data-act="remove-custom" data-id="${esc(p.id)}">Remove from my path</button>` : ""}`;
  }

  function logItem(e) {
    const a = E.ACTIONS[e.action];
    return `<li><span aria-hidden="true">${a.icon}</span>
      <span class="log-main">${esc(a.label)}<small>${fmtDay(e.date)} · ${new Date(e.ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</small></span>
      <span class="xp-pill">+${e.xp}</span>
      <button class="icon-btn" data-act="del-log" data-id="${esc(e.id)}" aria-label="Delete this entry">🗑️</button></li>`;
  }

  function sheetAdd() {
    const threads = Object.keys(THREAD_ICON);
    return `
      <h2>Add a paper</h2>
      <form id="add-form" class="form">
        <label>Title *<input name="t" required maxlength="300" autocomplete="off"></label>
        <label>Link<input name="u" type="url" placeholder="https://…" maxlength="500"></label>
        <label>Venue / year<input name="vy" placeholder="e.g. ICLR 2026" maxlength="60"></label>
        <label>Research thread<input name="thread" list="thread-list" maxlength="80">
          <datalist id="thread-list">${threads.map((t) => `<option value="${esc(t)}">`).join("")}</datalist></label>
        <label>Why read it<textarea name="why" rows="2" maxlength="500"></textarea></label>
        <label>Question to take into the paper<textarea name="q" rows="2" maxlength="500"></textarea></label>
        <button class="btn primary block" type="submit">Add to my path</button>
      </form>`;
  }

  /* ----- Library ----- */
  let catalog = null, catalogLoading = null;
  function loadCatalog() {
    if (window.RL_CATALOG) return Promise.resolve(window.RL_CATALOG);
    if (!catalogLoading) {
      catalogLoading = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = "data/catalog.js";
        s.onload = () => resolve(window.RL_CATALOG || []);
        s.onerror = () => { catalogLoading = null; reject(new Error("Could not load data/catalog.js")); };
        document.head.appendChild(s);
      });
    }
    return catalogLoading;
  }
  const formatGroup = (f) => (/^oral/i.test(f) ? "Oral" : /spotlight/i.test(f) ? "Spotlight" : /talk/i.test(f) ? "Technical talk" : "Other");

  function viewLibraryShell() {
    return `
      <section class="lib">
        <div class="lib-head">
          <div><h2>Library</h2><p class="hint">Every paper from your catalog. Add any of them to your path.</p></div>
          <button class="btn small" data-act="add-manual">＋ Add manually</button>
        </div>
        <input id="lib-q" class="search" type="search" placeholder="Search title, venue, theme…" value="${esc(ui.lib.q)}" aria-label="Search papers">
        <div class="filters" id="lib-filters"><span class="hint">Loading library…</span></div>
        <label class="check"><input type="checkbox" id="lib-hide" ${ui.lib.hideAdded ? "checked" : ""}> Hide papers already in my path</label>
        <div id="lib-count" class="hint" aria-live="polite"></div>
        <div id="lib-results"></div>
      </section>`;
  }

  function initLibrary() {
    loadCatalog().then((items) => {
      if (!catalog) {
        catalog = items.map((x) => Object.assign({}, x, {
          _s: (x.t + " " + x.v + " " + x.y + " " + x.th + " " + x.f + " " + x.tr).toLowerCase(),
          _fg: formatGroup(x.f || ""),
          _themes: String(x.th || "").split(/;\s*/).filter(Boolean),
        }));
      }
      const uniq = (arr) => Array.from(new Set(arr)).filter(Boolean);
      const venues = uniq(catalog.map((x) => x.v)).sort();
      const years = uniq(catalog.map((x) => String(x.y))).sort().reverse();
      const themes = uniq([].concat.apply([], catalog.map((x) => x._themes))).sort();
      const sel = (id, label, opts, val) => `<select id="${id}" aria-label="${label}"><option value="">${label}: all</option>
        ${opts.map((o) => `<option value="${esc(o)}" ${o === val ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>`;
      const f = $("#lib-filters");
      if (!f) return;
      f.innerHTML = sel("lib-venue", "Venue", venues, ui.lib.venue) + sel("lib-year", "Year", years, ui.lib.year) +
        sel("lib-theme", "Theme", themes, ui.lib.theme) + sel("lib-format", "Format", ["Oral", "Spotlight", "Technical talk", "Other"], ui.lib.format);
      renderLibResults();
    }).catch((err) => {
      const f = $("#lib-filters");
      if (f) f.innerHTML = `<span class="hint">⚠️ ${esc(err.message)}. Run <code>tools/import_xlsx.py</code> first.</span>`;
    });
  }

  function inPathIds() {
    return new Set(allPapers().map((p) => p.id));
  }

  function renderLibResults() {
    const box = $("#lib-results");
    if (!box || !catalog) return;
    const L = ui.lib, terms = L.q.toLowerCase().split(/\s+/).filter(Boolean), have = inPathIds();
    const hits = catalog.filter((x) =>
      (!L.venue || x.v === L.venue) && (!L.year || String(x.y) === L.year) &&
      (!L.theme || x._themes.includes(L.theme)) && (!L.format || x._fg === L.format) &&
      (!L.hideAdded || !have.has(x.id)) && terms.every((t) => x._s.includes(t)));
    $("#lib-count").textContent = `${hits.length.toLocaleString()} of ${catalog.length.toLocaleString()} papers`;
    box.innerHTML = hits.slice(0, L.limit).map((x) => {
      const url = safeUrl(x.u);
      const extra = [x.tr && x.tr !== "Main" ? x.tr : "", x.p && x.p !== "Topic match" ? "★ " + x.p : "", x.tm === "Scheduled" ? "Scheduled" : ""].filter(Boolean);
      return `<article class="lib-item card">
        <div class="lib-title">${esc(x.t)}</div>
        <div class="lib-meta">${esc(x.v)} ${esc(x.y)} · ${esc(x.f)}${extra.length ? " · " + esc(extra.join(" · ")) : ""}</div>
        <div class="lib-themes">${x._themes.map((t) => `<span class="tag">${icon(t)} ${esc(t)}</span>`).join("")}</div>
        <div class="lib-actions">
          ${url ? `<a class="btn small ghost" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open ↗</a>` : ""}
          ${have.has(x.id) ? `<span class="in-path">✓ In your path</span>`
            : `<button class="btn small primary" data-act="lib-add" data-id="${esc(x.id)}">＋ Add to path</button>`}
        </div></article>`;
    }).join("") + (hits.length > L.limit ? `<button class="btn block" data-act="lib-more">Show more (${(hits.length - L.limit).toLocaleString()} left)</button>` : "") +
      (!hits.length ? `<p class="empty">No papers match. Try fewer filters — or <button class="linklike" data-act="add-manual">add it manually</button>.</p>` : "");
  }

  /* ----- Stats ----- */
  function viewStats(d) {
    const s = d.streak, L = d.level;
    const threads = {};
    d.papers.forEach((p) => {
      const k = p.thread || "Other";
      threads[k] = threads[k] || { read: 0, total: 0 };
      threads[k].total++;
      if (E.paperState(state, p.id).status === "read") threads[k].read++;
    });
    const threadRows = Object.keys(threads).sort((a, b) => threads[b].total - threads[a].total);
    const recent = state.log.slice().sort((a, b) => b.ts - a.ts).slice(0, ui.showAllLog ? 200 : 8);
    const earned = d.badges.filter((b) => b.earned).length;

    return `
      <section class="card hero ${s.todayMet ? "done" : s.atRisk ? "risk" : ""}">
        <div class="hero-flame" aria-hidden="true">🔥</div>
        <div><div class="hero-num">${s.current}</div><div class="hero-label">day streak</div></div>
        <div class="hero-side">
          <div>Longest <b>${s.longest}</b></div>
          <div>Freezes <b>${s.freezes}/${E.MAX_FREEZES}</b></div>
          <div>${s.todayMet ? "✅ Today done" : s.atRisk ? "⚠️ Read today!" : "Start today"}</div>
        </div>
      </section>

      <section class="tiles">
        ${tile("Total XP", d.xp.toLocaleString())}
        ${tile("Papers read", `${d.counts.read}<small> / ${d.counts.total}</small>`)}
        ${tile("In progress", d.counts.reading)}
        ${tile("Active days", s.activeDays)}
      </section>

      <section class="card">
        <div class="row-between"><h3>Level ${L.level} · ${esc(L.rank)}</h3><span class="hint">${L.toNext} XP to level ${L.level + 1}</span></div>
        <div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="${L.levelSize}" aria-valuenow="${L.intoLevel}"><span style="width:${(100 * L.intoLevel) / L.levelSize}%"></span></div>
        <p class="hint">${L.intoLevel} / ${L.levelSize} XP this level. Ranks: ${E.RANKS.map((r) => `${esc(r[1])} (Lv ${r[0]})`).join(" → ")}</p>
      </section>

      <section class="card">${heatmap(d)}</section>

      <section class="card">
        <h3>Papers read by research thread</h3>
        ${threadRows.map((k) => `<div class="bar-row">
            <div class="bar-label">${icon(k)} ${esc(k)}</div><div class="bar-val">${threads[k].read}/${threads[k].total}</div>
            <div class="meter" aria-hidden="true"><span style="width:${(100 * threads[k].read) / threads[k].total}%"></span></div></div>`).join("")}
      </section>

      <section class="card">
        <div class="row-between"><h3>Badges</h3><span class="hint">${earned} / ${d.badges.length}</span></div>
        <div class="badges">${d.badges.map((b) => `<div class="badge ${b.earned ? "earned" : ""}" title="${esc(b.desc)}">
          <div class="badge-icon" aria-hidden="true">${b.icon}</div><div class="badge-name">${esc(b.name)}</div>
          <div class="badge-desc">${b.earned ? "Earned" : esc(b.desc)}</div></div>`).join("")}</div>
      </section>

      <section class="card">
        <h3>Recent activity</h3>
        ${recent.length ? `<ul class="log-list">${recent.map((e) => {
          const p = d.papers.find((x) => x.id === e.paperId);
          return logItem(e).replace("</small>", ` · ${esc(p ? "#" + p.order + " " + shortTitle(p.t) : "removed paper")}</small>`);
        }).join("")}</ul>${state.log.length > recent.length ? `<button class="btn small ghost" data-act="more-log">Show more</button>` : ""}` : `<p class="empty">Nothing yet — open a paper on the Path and log your first session.</p>`}
      </section>`;
  }

  const tile = (label, value) => `<div class="tile card"><div class="tile-label">${label}</div><div class="tile-value">${value}</div></div>`;

  function heatmap(d) {
    const WEEKS = 26, t = E.today(), xp = E.xpByDay(state), s = d.streak;
    const dow = (E.parseDay(t).getDay() + 6) % 7; // Monday = 0
    const start = E.addDays(t, -dow - (WEEKS - 1) * 7);
    let cells = "", months = "", active = 0, lastMonth = -1;
    for (let w = 0; w < WEEKS; w++) {
      const wkStart = E.parseDay(E.addDays(start, w * 7));
      const m = wkStart.getMonth();
      months += `<span>${m !== lastMonth ? wkStart.toLocaleDateString(undefined, { month: "short" }) : ""}</span>`;
      lastMonth = m;
      for (let r = 0; r < 7; r++) {
        const k = E.addDays(start, w * 7 + r);
        if (k > t) { cells += `<span class="hm-cell future"></span>`; continue; }
        const x = xp[k] || 0, goal = E.goalFor(state, k);
        let lvl = 0, label = "no reading";
        if (s.frozen[k]) { lvl = "f"; label = "streak freeze used"; }
        else if (x >= 2 * goal) { lvl = 3; label = `${x} XP · 2× goal`; }
        else if (x >= goal) { lvl = 2; label = `${x} XP · goal met`; }
        else if (x > 0) { lvl = 1; label = `${x} XP · below goal`; }
        if (x > 0) active++;
        cells += `<span class="hm-cell l${lvl}${k === t ? " today" : ""}" data-tip="${esc(fmtDay(k) + " — " + label)}"></span>`;
      }
    }
    return `<div class="row-between"><h3>Reading calendar</h3><span class="hint">last 26 weeks</span></div>
      <div class="hm-months" aria-hidden="true">${months}</div>
      <div class="hm" role="img" aria-label="Reading activity: ${active} active days in the last 26 weeks; current streak ${s.current} days">${cells}</div>
      <div class="hm-legend" aria-hidden="true">
        <span><i class="hm-cell l0"></i>None</span><span><i class="hm-cell l1"></i>Below goal</span>
        <span><i class="hm-cell l2"></i>Goal met</span><span><i class="hm-cell l3"></i>2× goal</span><span><i class="hm-cell lf"></i>Freeze</span>
      </div>`;
  }

  /* ----- Settings ----- */
  function viewSettings() {
    const g = state.settings.dailyGoal;
    const daysSinceBackup = state.lastBackup ? Math.round((E.parseDay(E.today()) - E.parseDay(state.lastBackup)) / 864e5) : null;
    return `
      <section class="card">
        <h3>Daily goal</h3>
        <p class="hint">How much XP keeps your streak alive each day. Start small — consistency beats intensity.</p>
        <div class="goals" role="radiogroup" aria-label="Daily goal">
          ${E.GOALS.map((x) => `<button role="radio" aria-checked="${x.xp === g}" class="goal ${x.xp === g ? "on" : ""}" data-act="set-goal" data-xp="${x.xp}">
            <b>${x.name}</b><span>${x.xp} XP / day</span><small>${x.hint}</small></button>`).join("")}
        </div>
        <p class="hint">XP: ${Object.values(E.ACTIONS).map((a) => `${a.icon} ${esc(a.label)} +${a.xp}`).join(" · ")}</p>
      </section>

      <section class="card">
        <h3>Units on your path</h3>
        <p class="hint">Hide units you don't want to work through — their progress is kept. Handy when a co-author uses the same link.</p>
        ${allUnits(allPapers()).map((u) => {
          const count = allPapers().filter((p) => p.unit === u.key).length;
          return count || u.key === "My additions" ? `<label class="check"><input type="checkbox" data-unit-toggle="${esc(u.key)}" ${unitHidden(u.key) ? "" : "checked"}> ${esc(u.key)} <span class="hint">(${count})</span></label>` : "";
        }).join("")}
      </section>

      <section class="card">
        <h3>Backup & sync</h3>
        <p class="hint">Progress is stored only on this device. Export a backup regularly, and import it to move to another device.
          ${daysSinceBackup == null ? "<b>You haven't made a backup yet.</b>" : `Last backup: ${daysSinceBackup === 0 ? "today" : plural(daysSinceBackup, "day") + " ago"}.`}</p>
        <div class="btn-row">
          <button class="btn primary" data-act="export">⬇️ Export backup</button>
          <label class="btn">⬆️ Import backup<input type="file" id="import-file" accept="application/json,.json" hidden></label>
        </div>
      </section>

      <section class="card">
        <h3>Install on your phone</h3>
        <ul class="plain">
          <li><b>iPhone (Safari):</b> Share → <i>Add to Home Screen</i>.</li>
          <li><b>Android (Chrome):</b> ⋮ menu → <i>Install app</i>.</li>
          <li><b>Mac/PC (Chrome/Edge):</b> install icon in the address bar.</li>
        </ul>
        <p class="hint">Installing needs the app to be served over https (see README) — opening the file directly works on this computer only.</p>
      </section>

      <section class="card">
        <h3>Adding papers</h3>
        <p class="hint">Use the Library tab to search the catalog or add a paper by hand. To reload the spreadsheet after editing it, run
          <code>python3 tools/import_xlsx.py "your.xlsx"</code>. To refresh your own published / under-review papers from your homepage and arXiv, run
          <code>python3 tools/fetch_own_papers.py</code>. Your streak, XP and notes are kept either way.</p>
      </section>

      <section class="card">
        <h3>Danger zone</h3>
        <button class="btn danger" data-act="reset">Reset all progress</button>
      </section>`;
  }

  /* ---------------- actions ---------------- */
  function doLog(id, action) {
    const before = derive();
    E.logAction(state, id, action);
    save();
    const after = derive();
    const a = E.ACTIONS[action];
    toast(`+${a.xp} XP · ${a.label}`);

    const extra = [];
    let main = null;
    if (!before.streak.todayMet && after.streak.todayMet) {
      const n = after.streak.current;
      main = { emoji: "🔥", big: n, title: n === 1 ? "Streak started!" : `${n}-day streak!`, body: "Daily goal complete. Come back tomorrow to keep it going." };
      if (after.streak.freezes > before.streak.freezes) extra.push("❄️ You earned a streak freeze — it saves your streak if you miss a day.");
    }
    if (action === "finish") {
      const line = `📄 Paper finished — that's ${plural(after.counts.read, "paper")} read.`;
      if (main) extra.push(line); else main = { emoji: "📄", big: after.counts.read, title: "Paper finished!", body: line.slice(3) };
    }
    if (after.level.level > before.level.level) {
      const line = `⭐ Level ${after.level.level} — you're now a ${after.level.rank}.`;
      if (main) extra.push(line); else main = { emoji: "⭐", big: "Lv " + after.level.level, title: "Level up!", body: `You're now a ${after.level.rank}.` };
    }
    if (main) celebrate(Object.assign(main, { extra }));
    checkBadges(after);
    renderAll();
  }

  function checkBadges(d) {
    d = d || derive();
    d.badges.forEach((b) => {
      if (b.earned && !state.seenBadges.includes(b.id)) {
        state.seenBadges.push(b.id);
        toast(`${b.icon} Badge unlocked: ${b.name}`, 3500);
      }
    });
    save();
  }

  function checkNotices() {
    const s = E.computeStreak(state);
    const fresh = Object.keys(s.frozen).filter((k) => !state.seenFrozen.includes(k));
    if (fresh.length) {
      state.seenFrozen = state.seenFrozen.concat(fresh);
      save();
      toast(`❄️ ${fresh.length === 1 ? "A streak freeze" : fresh.length + " streak freezes"} saved your ${s.current}-day streak!`, 4500);
    }
  }

  function setStatus(id, status) {
    const ps = Object.assign({ status: "not_started", notes: "" }, state.papers[id]);
    ps.status = status;
    if (status === "read" && !ps.finishedAt) ps.finishedAt = E.today();
    if (status === "reading" && !ps.startedAt) ps.startedAt = E.today();
    state.papers[id] = ps;
    save(); checkBadges(); renderAll();
  }

  function addFromLibrary(id) {
    const x = catalog && catalog.find((c) => c.id === id);
    if (!x || inPathIds().has(id)) return;
    state.custom.push({
      id: x.id, t: x.t, vy: [x.v, x.y].filter(Boolean).join(" "), f: x.f, thread: x._themes[0] || "",
      u: x.u, tm: x.tm, addedAt: E.today(), source: "library",
    });
    save();
    toast("Added to “My additions” on your path");
    renderAll();
  }

  function addManual(form) {
    const f = new FormData(form), get = (k) => String(f.get(k) || "").trim();
    if (!get("t")) return;
    state.custom.push({
      id: "U-" + E.uid(), t: get("t"), u: safeUrl(get("u")), vy: get("vy"), thread: get("thread"),
      why: get("why"), q: get("q"), addedAt: E.today(), source: "manual",
    });
    save(); closeSheet();
    toast("Added to “My additions” on your path");
    renderAll();
  }

  function exportBackup() {
    const json = JSON.stringify(state, null, 2);
    const name = `research-lingo-backup-${E.today()}.json`;
    const done = () => { state.lastBackup = E.today(); save(); renderAll(); };
    const file = typeof File === "function" ? new File([json], name, { type: "application/json" }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] }) && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
      navigator.share({ files: [file], title: "Research Lingo backup" }).then(done).catch(() => {});
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    done();
  }

  function importBackup(file) {
    const r = new FileReader();
    r.onload = () => {
      let s;
      try { s = normalize(JSON.parse(r.result)); } catch (e) { s = null; }
      if (!s || !Array.isArray(s.log)) { toast("⚠️ That file isn't a Research Lingo backup."); return; }
      if (!confirm(`Replace your current progress (${E.totalXp(state)} XP) with this backup (${E.totalXp(s)} XP, ${s.log.length} entries)?`)) return;
      state = s; save(); checkNotices(); renderAll();
      toast("✅ Backup restored");
    };
    r.readAsText(file);
  }

  /* ---------------- feedback: toasts, celebrations, confetti ---------------- */
  function toast(msg, ms) {
    const t = document.createElement("div");
    t.className = "toast"; t.textContent = msg;
    $("#toasts").appendChild(t);
    setTimeout(() => t.classList.add("out"), (ms || 2600) - 300);
    setTimeout(() => t.remove(), ms || 2600);
  }

  function celebrate(c) {
    ui.celebrations.push(c);
    if ($("#overlay").hidden) showCelebration();
  }
  function showCelebration() {
    const c = ui.celebrations.shift(), o = $("#overlay");
    if (!c) { o.hidden = true; o.innerHTML = ""; return; }
    o.innerHTML = `<div class="cel" role="dialog" aria-modal="true" aria-labelledby="cel-title">
      <div class="cel-emoji" aria-hidden="true">${c.emoji}</div><div class="cel-big">${esc(c.big)}</div>
      <h2 id="cel-title">${esc(c.title)}</h2><p>${esc(c.body)}</p>
      ${(c.extra || []).map((x) => `<p class="cel-extra">${esc(x)}</p>`).join("")}
      <button class="btn primary block" data-act="cel-close">Keep going</button></div>`;
    o.hidden = false;
    o.querySelector("button").focus();
    confetti();
  }

  function confetti() {
    if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = $("#confetti"), colors = ["#f97316", "#fbbf24", "#6366f1", "#22c55e", "#ec4899", "#38bdf8"];
    for (let i = 0; i < 60; i++) {
      const s = document.createElement("span");
      s.style.setProperty("--x", Math.random() * 100 + "vw");
      s.style.setProperty("--drift", (Math.random() * 30 - 15) + "vw");
      s.style.setProperty("--r", Math.random() * 720 + "deg");
      s.style.setProperty("--d", (Math.random() * 0.6) + "s");
      s.style.background = colors[i % colors.length];
      box.appendChild(s);
      setTimeout(() => s.remove(), 3200);
    }
  }

  /* ---------------- events ---------------- */
  function go(tab) {
    if (!["path", "library", "stats", "settings"].includes(tab)) tab = "path";
    if (location.hash !== "#" + tab) location.hash = tab; // triggers hashchange
    else { ui.tab = tab; renderAll(); }
  }

  document.addEventListener("click", (ev) => {
    const el = ev.target.closest("[data-act]");
    hideTip();
    const cell = ev.target.closest(".hm-cell[data-tip]");
    if (cell) showTip(cell);
    if (!el) return;
    const act = el.dataset.act, id = el.dataset.id;
    switch (act) {
      case "tab": closeSheet(); go(el.dataset.tab); break;
      case "open-paper": openSheet({ type: "paper", id }); break;
      case "close-sheet": closeSheet(); break;
      case "log": doLog(id, el.dataset.action); break;
      case "set-status": setStatus(id, el.dataset.status); break;
      case "del-log": {
        const e = state.log.find((x) => x.id === id);
        if (e && confirm(`Delete “${E.ACTIONS[e.action].label}” (+${e.xp} XP) from ${fmtDay(e.date)}? Your streak will be recalculated.`)) {
          state.log = state.log.filter((x) => x.id !== id);
          save(); renderAll();
        }
        break;
      }
      case "remove-custom":
        if (confirm("Remove this paper from your path? Its notes and history are kept if you add it again.")) {
          state.custom = state.custom.filter((c) => c.id !== id);
          save(); closeSheet(); renderAll();
        }
        break;
      case "lib-add": addFromLibrary(id); break;
      case "lib-more": ui.lib.limit += 40; renderLibResults(); break;
      case "add-manual": openSheet({ type: "add" }); setTimeout(() => { const i = $("#add-form input"); if (i) i.focus(); }, 30); break;
      case "set-goal": E.setGoal(state, +el.dataset.xp); save(); renderAll(); toast(`Daily goal: ${el.dataset.xp} XP`); break;
      case "export": exportBackup(); break;
      case "reset":
        if (prompt("This deletes your streak, XP, notes and added papers on this device.\nType RESET to confirm.") === "RESET") {
          localStorage.removeItem(KEY); state = load(); initBadges(); save(); renderAll(); toast("Progress reset");
        }
        break;
      case "cel-close": showCelebration(); break;
      case "more-log": ui.showAllLog = true; renderAll(); break;
      case "toggle-unit": {
        const k = el.dataset.unit, c = state.settings.collapsedUnits;
        state.settings.collapsedUnits = c.includes(k) ? c.filter((x) => x !== k) : c.concat(k);
        save(); renderAll();
        break;
      }
    }
  });

  let notesTimer = null;
  document.addEventListener("input", (ev) => {
    const t = ev.target;
    if (t.dataset && t.dataset.notesId) {
      const id = t.dataset.notesId;
      clearTimeout(notesTimer);
      notesTimer = setTimeout(() => {
        state.papers[id] = Object.assign({ status: "not_started", notes: "" }, state.papers[id], { notes: t.value });
        save(); checkBadges();
        const h = $("#notes-saved"); if (h) h.textContent = "Saved ✓";
      }, 400);
      return;
    }
    if (t.id === "lib-q") { ui.lib.q = t.value; ui.lib.limit = 40; renderLibResults(); }
  });

  document.addEventListener("change", (ev) => {
    const t = ev.target, map = { "lib-venue": "venue", "lib-year": "year", "lib-theme": "theme", "lib-format": "format" };
    if (map[t.id]) { ui.lib[map[t.id]] = t.value; ui.lib.limit = 40; renderLibResults(); }
    else if (t.id === "lib-hide") { ui.lib.hideAdded = t.checked; ui.lib.limit = 40; renderLibResults(); }
    else if (t.id === "import-file" && t.files[0]) { importBackup(t.files[0]); t.value = ""; }
    else if (t.dataset && t.dataset.unitToggle) {
      const k = t.dataset.unitToggle, h = state.settings.hiddenUnits;
      state.settings.hiddenUnits = t.checked ? h.filter((x) => x !== k) : h.concat(k);
      save(); renderTop(derive());
      toast(t.checked ? `Showing “${k}”` : `Hid “${k}”`);
    }
  });

  document.addEventListener("submit", (ev) => {
    if (ev.target.id === "add-form") { ev.preventDefault(); addManual(ev.target); }
  });

  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape") return;
    if (!$("#overlay").hidden) showCelebration();
    else if (ui.sheet) closeSheet();
  });

  // Heatmap tooltips
  function showTip(cell) {
    const tip = $("#tip"), r = cell.getBoundingClientRect();
    tip.textContent = cell.dataset.tip;
    tip.hidden = false;
    const w = tip.offsetWidth;
    tip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + "px";
    tip.style.top = (r.top - tip.offsetHeight - 8 + window.scrollY) + "px";
  }
  function hideTip() { $("#tip").hidden = true; }
  document.addEventListener("pointerover", (ev) => {
    const cell = ev.target.closest && ev.target.closest(".hm-cell[data-tip]");
    if (cell && ev.pointerType === "mouse") showTip(cell);
  });
  document.addEventListener("pointerout", (ev) => {
    if (ev.pointerType === "mouse" && ev.target.closest && ev.target.closest(".hm-cell")) hideTip();
  });

  window.addEventListener("hashchange", () => {
    ui.tab = (location.hash || "#path").slice(1);
    if (!["path", "library", "stats", "settings"].includes(ui.tab)) ui.tab = "path";
    window.scrollTo(0, 0);
    renderAll();
  });

  // A new day may have started while the app sat in the background.
  let lastDay = E.today();
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    if (E.today() !== lastDay) { lastDay = E.today(); checkNotices(); }
    renderAll();
  });

  /* ---------------- boot ---------------- */
  function initBadges() { // don't celebrate badges that were already earned when the app was first opened
    if (state.badgesInit) return;
    state.badgesInit = true;
    state.seenBadges = derive().badges.filter((b) => b.earned).map((b) => b.id);
  }

  if (!PATH.length) {
    $("#view").innerHTML = `<p class="empty">No papers found. Run <code>python3 tools/import_xlsx.py "your.xlsx"</code> to generate <code>data/path.js</code>.</p>`;
  }
  initBadges();
  save();
  checkNotices();
  ui.tab = (location.hash || "#path").slice(1);
  if (!["path", "library", "stats", "settings"].includes(ui.tab)) ui.tab = "path";
  renderAll();

  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();
