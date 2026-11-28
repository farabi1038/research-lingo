/* Research Lingo -- UI. All progress lives in this browser's localStorage (export a backup in Settings). */
(function () {
  "use strict";

  const E = window.RLEngine;
  let PATH = window.RL_PATH || [];
  let OWN = window.RL_OWN || [];
  let SHARED = window.RL_SHARED || [];
  const L = window.RLLookup;

  /* ---------------- iPhone app (Capacitor) — all of this is inert on the website ---------------- */
  const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const LN = NATIVE && window.capacitorLocalNotifications ? window.capacitorLocalNotifications.LocalNotifications : null;
  const BROWSER = NATIVE && window.capacitorBrowser ? window.capacitorBrowser.Browser : null;
  const HAPTICS = NATIVE && window.capacitorHaptics ? window.capacitorHaptics.Haptics : null;
  const REMOTE = "https://farabi1038.github.io/research-lingo/"; // the app pulls fresh paper lists from the live site
  const DATA_CACHE = "research-lingo-data-v1";
  if (NATIVE) { // use the most recently downloaded lists, if any
    try {
      const c = JSON.parse(localStorage.getItem(DATA_CACHE) || "null");
      if (c) { if (c.path && c.path.length) PATH = c.path; if (Array.isArray(c.own)) OWN = c.own; if (Array.isArray(c.shared)) SHARED = c.shared; }
    } catch (e) { /* ignore a corrupt cache */ }
  }
  function parseDataJs(text) { // "window.RL_X = [...];" -> array, without eval
    const i = String(text || "").indexOf("="), j = String(text || "").lastIndexOf("]");
    if (i < 0 || j < i) return null;
    try {
      const arr = JSON.parse(text.slice(i + 1, j + 1));
      return Array.isArray(arr) && arr.every((x) => x && typeof x.id === "string" && typeof x.t === "string") ? arr : null;
    } catch (e) { return null; }
  }
  async function refreshRemoteData(force) {
    if (!NATIVE || navigator.onLine === false) return;
    let c = {};
    try { c = JSON.parse(localStorage.getItem(DATA_CACHE) || "{}") || {}; } catch (e) { c = {}; }
    if (!force && c.at && Date.now() - c.at < 6 * 3600e3) return;
    const get = (f) => fetch(REMOTE + "data/" + f + "?t=" + Date.now()).then((r) => (r.ok ? r.text() : "")).then(parseDataJs).catch(() => null);
    const [path, own, shared] = await Promise.all([get("path.js"), get("own.js"), get("shared.js")]);
    if (!path && !own && !shared) return;
    const before = JSON.stringify([PATH, OWN, SHARED]);
    if (path && path.length) PATH = path;
    if (own) OWN = own;
    if (shared) SHARED = shared;
    try { localStorage.setItem(DATA_CACHE, JSON.stringify({ at: Date.now(), path: PATH, own: OWN, shared: SHARED })); } catch (e) { /* full */ }
    if (JSON.stringify([PATH, OWN, SHARED]) !== before) { renderAll(); toast("Paper lists updated"); }
  }
  let remTimer = null;
  function queueReminders() { if (LN) { clearTimeout(remTimer); remTimer = setTimeout(scheduleReminders, 1200); } }
  async function scheduleReminders() { // one notification per day for the next week, skipping days already done
    if (!LN) return;
    try { await LN.cancel({ notifications: Array.from({ length: 7 }, (_, i) => ({ id: 700 + i })) }); } catch (e) { /* none pending */ }
    const r = state.settings.reminder;
    if (!r || !r.on) return;
    const s = E.computeStreak(state), hm = String(r.time || "20:00").split(":").map(Number), now = new Date(), notes = [];
    for (let i = 0; i < 7; i++) {
      const at = E.parseDay(E.addDays(E.today(), i)); at.setHours(hm[0] || 0, hm[1] || 0, 0, 0);
      if (at <= now || (i === 0 && s.todayMet)) continue;
      const body = i === 0
        ? (s.current ? `${Math.max(0, s.goal - s.todayXp)} XP to go to keep your ${s.current}-day streak.` : `${s.goal} XP today starts a new streak.`)
        : "One focused session keeps the chain going. Your next stop is waiting.";
      notes.push({ id: 700 + i, title: i === 0 && s.atRisk ? "Your streak ends at midnight" : "Time to read", body, schedule: { at, allowWhileIdle: true } });
    }
    if (notes.length) { try { await LN.schedule({ notifications: notes }); } catch (e) { /* permission revoked */ } }
  }
  const haptic = (kind) => { if (HAPTICS) (kind === "success" ? HAPTICS.notification({ type: "SUCCESS" }) : HAPTICS.impact({ style: "MEDIUM" })).catch(() => {}); };
  const LIST_COLORS = ["#0369a1", "#be185d", "#4d7c0f", "#7c2d12", "#6d28d9", "#0f766e"];
  const OWN_NAMES = ["Ibne Farabi Shihab", "Sanjeda Akter"];
  const LEGACY_KEY = "research-lingo-v1"; // single-user storage from before profiles existed
  const APP_VERSION = "dev"; // replaced with the commit id at deploy (tools/build_web.sh)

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
    { key: E.OWN_UNITS.published, blurb: "Published or accepted — from the homepage", color: "#2563eb" },
    { key: E.OWN_UNITS.under_review, blurb: "arXiv preprints not yet on the homepage — likely under review", color: "#2563eb" },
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

  /* ---------------- profiles: everyone on a device keeps their own track & progress ---------------- */
  const PROFILES_KEY = "research-lingo-profiles";
  const PROFILE_COLORS = ["#e4572e", "#2563eb", "#7c3aed", "#0d9488", "#be185d", "#b45309"];
  const profKey = (id) => "research-lingo:" + id;
  const initials = (n) => String(n || "").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
  function saveProfiles(p) { try { localStorage.setItem(PROFILES_KEY, JSON.stringify(p || profiles)); } catch (e) { /* storage blocked */ } }
  function loadProfiles() {
    let p = null;
    try { p = JSON.parse(localStorage.getItem(PROFILES_KEY) || "null"); } catch (e) { p = null; }
    if (!p || !Array.isArray(p.list)) {
      p = { active: null, list: [] };
      const legacy = localStorage.getItem(LEGACY_KEY);
      if (legacy) { // carry over progress from the single-user version
        const id = "p" + E.uid();
        p.list.push({ id, name: "Me", color: PROFILE_COLORS[0], createdAt: E.today() });
        localStorage.setItem(profKey(id), legacy);
        p.active = id;
        p.welcome = true; // show "Who's reading?" once so people discover profiles
      }
      saveProfiles(p);
    }
    p.list = p.list.filter((x) => x && x.id && typeof x.name === "string");
    if (!p.list.some((x) => x.id === p.active)) p.active = null;
    return p;
  }
  let profiles = loadProfiles();
  const activeProfile = () => profiles.list.find((x) => x.id === profiles.active) || null;
  const findProfile = (name) => profiles.list.find((x) => x.name.trim().toLowerCase() === String(name || "").trim().toLowerCase());
  function createProfile(name) {
    name = String(name || "").replace(/\s+/g, " ").trim().slice(0, 40);
    if (!name) return null;
    const existing = findProfile(name);
    if (existing) return existing;
    const prof = { id: "p" + E.uid(), name, color: PROFILE_COLORS[profiles.list.length % PROFILE_COLORS.length], createdAt: E.today() };
    profiles.list.push(prof); saveProfiles();
    return prof;
  }
  { // a personal link  …/?u=Name  opens (or creates) that person's profile
    const u = new URLSearchParams(location.search).get("u");
    const prof = u && (findProfile(u) || createProfile(u));
    if (prof) { profiles.active = prof.id; saveProfiles(); }
  }
  let KEY = profiles.active ? profKey(profiles.active) : null;
  const personalLink = (name) => appUrl() + "?u=" + encodeURIComponent(name);

  /* ---------------- state ---------------- */
  let state = load();
  const ui = {
    tab: "path",
    sheet: null, // {type:"paper", id} | {type:"add"}
    lib: { q: "", venue: "", year: "", theme: "", format: "", hideAdded: false, limit: 40 },
    celebrations: [],
    add: { mode: "link", list: "", q: "", status: "idle", results: [], parsed: null, bulk: "", bulkMsg: "", prefill: null },
  };

  function normalize(s) {
    const base = E.emptyState();
    if (!s || typeof s !== "object") return null;
    const out = Object.assign({}, base, s);
    out.settings = Object.assign({}, base.settings, s.settings);
    ["hiddenUnits", "collapsedUnits"].forEach((k) => { if (!Array.isArray(out.settings[k])) out.settings[k] = []; });
    out.timer = s.timer && typeof s.timer.start === "number" && s.timer.paperId ? s.timer : null;
    out.settings.reminder = Object.assign({ on: false, time: "20:00" }, s.settings && s.settings.reminder);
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
    if (!KEY) return normalize(E.emptyState()); // nobody chosen yet: placeholder, never saved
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
    if (!KEY) return;
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { toast("⚠️ Couldn't save — storage is blocked or full. Export a backup!"); }
    queueReminders();
  }

  const allPapers = () => E.allPathPapers(state, PATH, OWN, SHARED);
  const normTitle = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const findDup = (id, title) => allPapers().find((p) => (id && p.id === id) || (title && normTitle(p.t) === normTitle(title)));
  const customLists = () => Array.from(new Set(state.custom.map((c) => c.list).filter(Boolean)));
  const repoInfo = () => { // https://<owner>.github.io/<repo>/ -> owner/repo
    const u = new URL(NATIVE ? REMOTE : location.href);
    const m = u.hostname.match(/^([\w-]+)\.github\.io$/);
    const repo = u.pathname.split("/").filter(Boolean)[0];
    return m && repo ? { owner: m[1], repo } : null;
  };
  const appUrl = () => location.origin + location.pathname.replace(/index\.html$/, "");
  const shortVenue = (v) => {
    const map = [[/empirical methods/i, "EMNLP"], [/north american chapter|naacl/i, "NAACL"], [/european chapter|eacl/i, "EACL"],
      [/association for computational linguistics|\bacl\b/i, "ACL"], [/neural information processing|neurips/i, "NeurIPS"],
      [/international conference on machine learning|\bicml\b/i, "ICML"], [/learning representations|iclr/i, "ICLR"],
      [/\baaai\b/i, "AAAI"], [/computer vision and pattern|cvpr/i, "CVPR"], [/arxiv/i, "arXiv"]];
    for (const [re, n] of map) if (re.test(v || "")) return n;
    return (v || "").length > 28 ? v.slice(0, 26) + "…" : v || "";
  };
  const TRACKS = [
    { key: "reading", name: "Reading list", color: "#e4572e", blurb: "Sixty hand-picked papers closest to your research, in reading order." },
    { key: "ours", name: "Our papers", color: "#2563eb", blurb: "By Ibne Farabi Shihab & Sanjeda Akter — published and under review." },
    { key: "shared", name: "Shared lists", color: "#0d9488", blurb: "Lists everyone with the link sees — edited in papers/shared.csv on GitHub." },
    { key: "mine", name: "My lists", color: "#7c3aed", blurb: "Papers you add yourself — by link, title, BibTeX or from the Library." },
  ];
  const trackOf = (k) => TRACKS.find((t) => t.key === k) || TRACKS[0];
  const ICON = {
    streak: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12z"/></svg>',
    freeze: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v20M4 6l16 12M20 6 4 18"/></svg>',
    paper: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h8l5 5v15H6z"/><path d="M14 2v5h5M9 13h7M9 17h7"/></svg>',
    level: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 10 5-10 5L2 8z"/><path d="M6 10.5V16c3 2.5 9 2.5 12 0v-5.5"/></svg>',
  };

  function derive() {
    const papers = allPapers();
    const streak = E.computeStreak(state);
    const xp = E.totalXp(state);
    const track = state.settings.track;
    return {
      papers, streak, xp, track,
      trackPapers: track ? papers.filter((p) => p.track === track) : [],
      level: E.levelInfo(xp),
      counts: E.paperCounts(state, papers),
      badges: E.computeBadges(state, papers, streak),
    };
  }

  function nextPaper(papers) {
    const st = (p) => E.paperState(state, p.id).status;
    return papers.find((p) => st(p) === "reading") || papers.find((p) => st(p) === "not_started") || null;
  }

  function useProfile(id) {
    if (KEY) save();
    profiles.active = id; saveProfiles();
    KEY = id ? profKey(id) : null;
    state = load();
    if (KEY) { initBadges(); save(); checkNotices(); }
    ui.sheet = null; ui.showAllLog = false; ui.celebrations = [];
    ui.add = { mode: "link", list: "", q: "", status: "idle", results: [], parsed: null, bulk: "", bulkMsg: "", prefill: null };
    closeSheet();
    ui.tab = "path";
    history.replaceState(null, "", location.pathname + "#path"); // drop ?u= so a reload keeps this choice
    window.scrollTo(0, 0);
    renderAll();
    if (KEY && ui.pendingAdd) { const v = ui.pendingAdd; ui.pendingAdd = null; ui.add.mode = "link"; openSheet({ type: "add" }); runLookup(v); }
  }

  function profileSummary(prof) {
    let s = null;
    try { s = normalize(JSON.parse(localStorage.getItem(profKey(prof.id)) || "null")); } catch (e) { s = null; }
    if (!s) return "New";
    const st = E.computeStreak(s);
    return `${s.settings.track ? trackOf(s.settings.track).name : "No track yet"} · ${st.current}-day streak · ${E.totalXp(s)} XP`;
  }

  function viewProfiles(first) {
    return `<section class="picker">
      <div class="eyebrow">${first ? "Welcome to Research Lingo" : "Profiles"}</div>
      <h1 class="display">Who's reading?</h1>
      <p class="lede">Everyone gets their own track, streak, notes and lists. Profiles live on this device only — nothing is uploaded.</p>
      ${profiles.list.length ? `<div class="profiles">${profiles.list.map((prof) => `
        <button class="profile ${prof.id === profiles.active ? "active" : ""}" data-act="use-profile" data-id="${esc(prof.id)}" style="--c:${prof.color}">
          <span class="avatar" aria-hidden="true">${esc(initials(prof.name))}</span>
          <span class="p-text"><span class="p-name">${esc(prof.name)}${prof.id === profiles.active ? ' <span class="tag">current</span>' : ""}</span>
          <span class="p-meta">${esc(profileSummary(prof))}</span></span>
        </button>`).join("")}</div>` : ""}
      <form id="new-profile" class="new-profile">
        <input name="name" maxlength="40" required placeholder="${profiles.list.length ? "Add another person" : "Your name"}" aria-label="Name" autocomplete="off">
        <button class="btn primary" type="submit">${profiles.list.length ? "Add" : "Start"}</button>
      </form>
      ${/^https?:$/.test(location.protocol) ? `<p class="hint">Each person can bookmark their own link to open straight into their profile, for example <code>${esc(personalLink("Sanjeda"))}</code>.</p>` : ""}
    </section>`;
  }

  /* ---------------- rendering ---------------- */
  function renderAll() {
    hideTip();
    document.body.classList.toggle("no-profile", !KEY);
    const d = derive();
    renderTop(d);
    renderView(d);
    renderTimerBar();
    if (ui.sheet) renderSheet();
    document.querySelectorAll(".tabbar button").forEach((b) =>
      b.setAttribute("aria-current", b.dataset.tab === ui.tab ? "page" : "false"));
  }

  function renderTop(d) {
    const s = d.streak;
    const cls = s.todayMet ? "lit" : s.atRisk ? "risk" : "";
    const me = activeProfile();
    if (!KEY || !me) { $("#top-stats").innerHTML = ""; return; }
    $("#top-stats").innerHTML = `
      <button class="who" data-act="tab" data-tab="who" title="${esc(me.name)} — switch profile" aria-label="Profile: ${esc(me.name)}. Switch profile">
        <span class="avatar sm" style="--c:${me.color}" aria-hidden="true">${esc(initials(me.name))}</span></button>
      <button class="stat streak ${cls}" data-act="tab" data-tab="stats"
        title="${s.todayMet ? "Streak extended today" : s.atRisk ? "Streak at risk — read today" : "Day streak"}"
        aria-label="${s.current} day streak">${ICON.streak}<b>${s.current}</b><small>d</small></button>
      <span class="stat" title="Streak freezes (one per 7 streak days, max ${E.MAX_FREEZES})" aria-label="${s.freezes} streak freezes">${ICON.freeze}<b>${s.freezes}</b></span>
      <span class="stat" title="Papers read" aria-label="${d.counts.read} papers read">${ICON.paper}<b>${d.counts.read}</b></span>
      <button class="stat level" data-act="tab" data-tab="stats" title="${esc(d.level.rank)} · ${d.xp} XP" aria-label="Level ${d.level.level}">${ICON.level}<b>${d.level.level}</b></button>`;
  }

  function renderView(d) {
    const v = $("#view");
    if (ui.tab === "library" && $("#lib-q")) { renderLibResults(); return; }
    if (!KEY) { v.innerHTML = viewProfiles(true); return; }
    if (ui.tab === "who") v.innerHTML = viewProfiles(false);
    else if (ui.tab === "path") v.innerHTML = d.track ? viewPath(d) : viewPicker(d, true);
    else if (ui.tab === "library") { v.innerHTML = viewLibraryShell(); initLibrary(); }
    else if (ui.tab === "stats") v.innerHTML = viewStats(d);
    else v.innerHTML = viewSettings(d);
  }

  /* ----- Track picker ----- */
  function trackStats(d, key) {
    const ps = d.papers.filter((p) => p.track === key);
    return { ps, read: ps.filter((p) => E.paperState(state, p.id).status === "read").length,
      units: Array.from(new Set(ps.map((p) => p.unit))) };
  }
  const visibleTracks = (d) => TRACKS.filter((t) => t.key === "mine" || d.papers.some((p) => p.track === t.key));

  function viewPicker(d, first) {
    return `<section class="picker">
      <div class="eyebrow">${first ? "Welcome" : "Tracks"}</div>
      <h1 class="display">Choose your track</h1>
      <p class="lede">Each track is a line of papers to ride from start to finish. Your streak and XP count on every track, and you can switch at any time.</p>
      <div class="track-cards">${visibleTracks(d).map((t) => {
        const st = trackStats(d, t.key), active = d.track === t.key;
        const dots = Array.from({ length: 7 }, (_, i) => `<i class="${i < Math.round((7 * st.read) / Math.max(st.ps.length, 1)) ? "on" : ""}"></i>`).join("");
        return `<button class="track-card ${active ? "active" : ""}" data-act="pick-track" data-track="${t.key}" style="--c:${t.color}">
          <span class="mini-line" aria-hidden="true">${dots}</span>
          <span class="tc-name">${esc(t.name)}${active ? ' <span class="tag">current</span>' : ""}</span>
          <span class="tc-blurb">${esc(t.blurb)}</span>
          <span class="tc-meta">${st.ps.length} papers · ${st.read} read${st.units.length ? " · " + st.units.map(esc).join(" → ") : ""}</span>
        </button>`;
      }).join("")}</div>
    </section>`;
  }

  /* ----- Path (subway map) ----- */
  function todayPanel(d, next) {
    const s = d.streak, left = Math.max(0, s.goal - s.todayXp);
    let msg;
    if (s.todayMet) msg = `Goal met. Your ${s.current}-day streak is safe — anything more is bonus.`;
    else if (s.atRisk) msg = `${left} XP more today keeps your ${s.current}-day streak.`;
    else if (state.log.length) msg = `${left} XP today starts a new streak.`;
    else msg = `Earn ${s.goal} XP today to start a streak. A 25-minute focus session is 20 XP.`;
    // This week's chain, Monday to Sunday
    const t = E.today(), ws = E.weekStart(t);
    const chain = ["M", "T", "W", "T", "F", "S", "S"].map((lbl, i) => {
      const k = E.addDays(ws, i);
      const cls = s.met[k] ? "met" : s.frozen[k] ? "frozen" : k === t ? "today" : k > t ? "future" : "miss";
      return `<span class="link ${cls}" title="${fmtDay(k)}"><i></i><small>${lbl}</small></span>`;
    }).join("");
    const ticks = Math.max(2, Math.round(s.goal / 5)), filled = Math.min(ticks, Math.floor(s.todayXp / 5));
    const weekDone = E.finishedBetween(state, ws, E.addDays(ws, 6)), weekGoal = state.settings.weeklyPapers || 2;
    const weekMin = state.log.filter((e) => e.date >= ws && e.minutes).reduce((a, e) => a + e.minutes, 0);
    const nextState = next ? E.paperState(state, next.id).status : null;
    return `<section class="today-panel ${s.todayMet ? "done" : s.atRisk ? "risk" : ""}">
      <div class="tp-top">
        <div class="tp-streak"><span class="tp-num">${s.current}</span><span class="tp-label">day<br>streak</span></div>
        <div class="chain" aria-label="This week">${chain}</div>
      </div>
      <div class="tp-goal">
        <div class="row-between"><span class="eyebrow">Today</span><span class="mono">${s.todayXp} / ${s.goal} XP</span></div>
        <div class="ticks" aria-hidden="true">${Array.from({ length: ticks }, (_, i) => `<i class="${i < filled ? "on" : ""}"></i>`).join("")}</div>
        <p>${esc(msg)}</p>
        <div class="mono small">This week · ${weekDone}/${weekGoal} papers${weekMin ? ` · ${weekMin} min focus` : ""}</div>
      </div>
      ${next ? `<button class="cta" data-act="open-paper" data-id="${esc(next.id)}">
          <span class="cta-k">${nextState === "reading" ? "Continue" : "Next stop"}</span>
          <span class="cta-t">#${next.order} ${esc(shortTitle(next.t))}</span><span class="cta-arrow" aria-hidden="true">→</span></button>`
        : `<button class="cta" data-act="add-open"><span class="cta-k">Line complete</span><span class="cta-t">Add more papers</span><span class="cta-arrow">→</span></button>`}
    </section>`;
  }

  function viewPath(d) {
    const tr = trackOf(d.track), ps = d.trackPapers, next = nextPaper(ps);
    let html = todayPanel(d, next);
    html += `<nav class="track-switch" aria-label="Tracks">${visibleTracks(d).map((t) => {
        const st = trackStats(d, t.key);
        return `<button class="ts ${t.key === d.track ? "on" : ""}" style="--c:${t.color}" data-act="pick-track" data-track="${t.key}" aria-pressed="${t.key === d.track}">
          <i aria-hidden="true"></i>${esc(t.name)} <span class="mono">${st.read}/${st.ps.length}</span></button>`;
      }).join("")}<button class="ts add" data-act="add-open">＋ Add</button></nav>`;

    html += `<section class="line" style="--c:${tr.color}">
      <header class="line-head"><h1 class="display">${esc(tr.name)}</h1><p class="lede">${esc(tr.blurb)}</p></header>`;
    let zone = 0;
    allUnits(ps).forEach((u) => {
      const ups = ps.filter((p) => p.unit === u.key);
      if (!ups.length && !(d.track === "mine" && u.key === E.ADDITIONS)) return;
      zone++;
      const read = ups.filter((p) => E.paperState(state, p.id).status === "read").length;
      const collapsed = state.settings.collapsedUnits.includes(u.key);
      html += `<div class="zone">
        <div class="zone-head">
          <span class="zone-tag">Zone ${zone}</span>
          <h2>${esc(u.key)}</h2>
          <span class="mono zone-count">${read}/${ups.length}</span>
          <button class="zone-toggle" data-act="toggle-unit" data-unit="${esc(u.key)}" aria-expanded="${!collapsed}" aria-label="${collapsed ? "Show" : "Hide"} ${esc(u.key)}">${collapsed ? "Show" : "Hide"}</button>
        </div>
        ${u.blurb ? `<p class="zone-blurb">${esc(u.blurb)}</p>` : ""}
        ${collapsed ? "" : `<ol class="stations">${ups.map((p) => {
          const st = E.paperState(state, p.id).status, isNext = next && next.id === p.id;
          const nSec = Object.keys(E.sectionsDone(state, p.id)).length;
          const meta = [p.vy, p.thread, nSec ? `${nSec}/${E.SECTIONS.length} sections` : "", ps_rating(p)].filter(Boolean);
          return `<li class="station ${st}${isNext ? " next" : ""}">
            <button class="st" data-act="open-paper" data-id="${esc(p.id)}" aria-label="${esc(`#${p.order} ${p.t} — ${STATUS_LABEL[st]}`)}">
              <span class="st-dot" aria-hidden="true"></span>
              <span class="st-body">
                <span class="st-title"><span class="st-num">${String(p.order).padStart(2, "0")}</span>${esc(shortTitle(p.t))}</span>
                <span class="st-meta">${meta.map(esc).join(" · ")}</span>
              </span>
              ${isNext ? `<span class="here">${st === "reading" ? "Reading" : "You are here"}</span>` : ""}
            </button></li>`;
        }).join("")}
          ${d.track === "mine" && u.key === E.ADDITIONS ? `<li class="station add"><button class="st" data-act="add-open"><span class="st-dot" aria-hidden="true">＋</span>
            <span class="st-body"><span class="st-title">Add papers</span><span class="st-meta">Paste a link, title or BibTeX</span></span></button></li>` : ""}
        </ol>`}
      </div>`;
    });
    if (!zone) html += `<p class="empty">No papers on this track yet. <button class="linklike" data-act="add-open">Add some</button>.</p>`;
    return html + `</section>`;
  }
  const ps_rating = (p) => { const r = E.paperState(state, p.id).rating; return r ? "★".repeat(r) : ""; };

  // Units in display order (the order allPathPapers returns), with "My additions" always last.
  function allUnits(papers) {
    const meta = {}; UNITS.forEach((u) => { meta[u.key] = u; });
    const keys = Array.from(new Set(papers.map((p) => p.unit))).filter((k) => k !== E.ADDITIONS).concat(E.ADDITIONS);
    let n = 0;
    return keys.map((k) => {
      if (meta[k]) return meta[k];
      const sample = papers.find((p) => p.unit === k) || {};
      const color = LIST_COLORS[n++ % LIST_COLORS.length];
      if (sample.shared) return { key: k, color, blurb: "Shared list — edit papers/shared.csv on GitHub" };
      if (sample.custom) return { key: k, color, blurb: "Your list" };
      return { key: k, color: "#4f46e5", blurb: "" };
    });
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
    } else if (ui.sheet.type === "edit") {
      const c = state.custom.find((x) => x.id === ui.sheet.id);
      if (!c) { closeSheet(); return; }
      body = `<h2>Edit paper</h2>${manualForm(c, "Save changes")}`;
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
    const done = E.sectionsDone(state, p.id), nDone = E.SECTIONS.filter((x) => done[x]).length;
    const t = state.timer, mine = t && t.paperId === p.id;
    const timerOther = t && !mine ? allPapers().find((x) => x.id === t.paperId) : null;
    const rating = ps.rating || 0;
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

      <h3>Focus timer</h3>
      ${mine ? `<div class="timer-live"><span class="timer-elapsed" data-start="${t.start}">${fmtElapsed(t.start)}</span>
          <button class="btn primary" data-act="timer-stop">Stop & log</button><button class="btn ghost small" data-act="timer-cancel">Discard</button></div>`
        : timerOther ? `<p class="hint">A timer is running on #${timerOther.order} ${esc(shortTitle(timerOther.t))}. Stop it first.</p>`
        : `<button class="btn block" data-act="timer-start" data-id="${esc(p.id)}">⏱ Start focus timer <span class="xp-pill">0.8 XP / min</span></button>`}

      <h3>Sections read <span class="hint">· +${E.ACTIONS.section.xp} XP each · ${nDone}/${E.SECTIONS.length}</span></h3>
      <div class="sections">${E.SECTIONS.map((x) => `<button class="sec ${done[x] ? "on" : ""}" aria-pressed="${!!done[x]}" data-act="section" data-id="${esc(p.id)}" data-section="${esc(x)}">${done[x] ? "✓ " : ""}${esc(x)}</button>`).join("")}</div>

      <h3>Quick log</h3>
      <div class="actions">
        ${Object.keys(E.ACTIONS).filter((k) => !E.ACTIONS[k].hidden).map((k) => {
          const a = E.ACTIONS[k], dis = k === "finish" && finished;
          return `<button class="act" data-act="log" data-id="${esc(p.id)}" data-action="${k}" ${dis ? "disabled" : ""}>
            <span class="act-icon" aria-hidden="true">${a.icon}</span>
            <span class="act-label">${esc(dis ? "Already finished" : a.label)}</span>
            <span class="xp-pill">+${a.xp} XP</span></button>`;
        }).join("")}
      </div>

      <h3>Your rating</h3>
      <div class="stars" role="radiogroup" aria-label="Rating">${[1, 2, 3, 4, 5].map((n) =>
        `<button role="radio" aria-checked="${rating === n}" aria-label="${n} star${n > 1 ? "s" : ""}" class="${n <= rating ? "on" : ""}" data-act="rate" data-id="${esc(p.id)}" data-n="${n}">★</button>`).join("")}</div>

      <h3><label for="notes">Notes & takeaways</label></h3>
      <textarea id="notes" data-notes-id="${esc(p.id)}" rows="5" placeholder="Key idea, method, numbers worth remembering, your answer to the question above…">${esc(ps.notes || "")}</textarea>
      <p class="hint" id="notes-saved">Saved automatically.</p>

      ${entries.length ? `<h3>History</h3><ul class="log-list">${entries.map(logItem).join("")}</ul>` : ""}
      ${isCustom ? `<h3>List</h3><div class="btn-row">${listSelect("move-list", p.list || E.ADDITIONS, `data-id="${esc(p.id)}"`)}
          <button class="btn small" data-act="edit-custom" data-id="${esc(p.id)}">Edit details</button></div>
        <button class="btn danger block" data-act="remove-custom" data-id="${esc(p.id)}">Remove from my lists</button>` : ""}`;
  }

  function fmtElapsed(start) {
    const sec = Math.max(0, Math.floor((Date.now() - start) / 1000));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), x = sec % 60;
    return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0");
  }
  function listSelect(id, current, attrs) {
    const lists = [E.ADDITIONS].concat(customLists().filter((x) => x !== E.ADDITIONS));
    if (current && !lists.includes(current)) lists.push(current);
    return `<select id="${id}" ${attrs || ""} aria-label="List">${lists.map((x) => `<option ${x === current ? "selected" : ""}>${esc(x)}</option>`).join("")}
      <option value="__new">＋ New list…</option></select>`;
  }

  function logItem(e) {
    const a = E.ACTIONS[e.action];
    const label = e.action === "timer" ? `Focus timer · ${e.minutes} min` : e.action === "section" ? `Read section: ${e.section}` : a.label;
    return `<li><span aria-hidden="true">${a.icon}</span>
      <span class="log-main">${esc(label)}<small>${fmtDay(e.date)} · ${new Date(e.ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</small></span>
      <span class="xp-pill">+${e.xp}</span>
      <button class="icon-btn" data-act="del-log" data-id="${esc(e.id)}" aria-label="Delete this entry">🗑️</button></li>`;
  }

  function manualForm(v, submitLabel) {
    v = v || {};
    const threads = Object.keys(THREAD_ICON);
    return `<form id="add-form" class="form" data-edit="${esc(v.id || "")}">
        <label>Title *<input name="t" required maxlength="300" autocomplete="off" value="${esc(v.t || "")}"></label>
        <label>Link<input name="u" type="url" placeholder="https://…" maxlength="500" value="${esc(v.u || "")}"></label>
        <label>Authors<input name="authors" placeholder="comma-separated" maxlength="600" value="${esc((v.authors || []).join(", "))}"></label>
        <label>Venue / year<input name="vy" placeholder="e.g. ICLR 2026" maxlength="60" value="${esc(v.vy || "")}"></label>
        <label>Research thread<input name="thread" list="thread-list" maxlength="80" value="${esc(v.thread || "")}">
          <datalist id="thread-list">${threads.map((t) => `<option value="${esc(t)}">`).join("")}</datalist></label>
        <label>Why read it<textarea name="why" rows="2" maxlength="500">${esc(v.why || "")}</textarea></label>
        <label>Question to take into the paper<textarea name="q" rows="2" maxlength="500">${esc(v.q || "")}</textarea></label>
        <button class="btn primary block" type="submit">${esc(submitLabel || "Add")}</button>
      </form>`;
  }

  function candidateCard(c, i) {
    const dup = findDup(L.paperId(c), c.t);
    const authors = c.authors.length > 3 ? c.authors.slice(0, 3).join(", ") + " et al." : c.authors.join(", ");
    return `<article class="cand">
      <div class="lib-title">${esc(c.t)}</div>
      <div class="lib-meta">${esc([authors, [shortVenue(c.venue), c.year].filter(Boolean).join(" ")].filter(Boolean).join(" · "))}</div>
      ${c.thread ? `<div class="lib-meta">${icon(c.thread)} ${esc(c.thread)}</div>` : ""}
      <div class="lib-actions">${dup ? `<span class="in-path">✓ Already on your tracks (#${dup.order})</span>`
        : `<button class="btn small primary" data-act="add-cand" data-i="${i}">＋ Add</button>`}</div></article>`;
  }

  function sheetAdd() {
    const A = ui.add, list = A.list || E.ADDITIONS;
    const modes = [["link", "Link or title"], ["bulk", "Paste many"], ["manual", "Type it in"]];
    let body = "";
    if (A.mode === "link") {
      let res = "";
      if (A.status === "loading") res = `<p class="hint">Looking it up…</p>`;
      else if (A.status === "done" && A.results.length) res = A.results.map(candidateCard).join("");
      else if (A.status === "done") {
        res = `<p class="hint">${A.parsed && A.parsed.kind !== "title"
          ? "Couldn't find details for that link automatically. Type the paper's title to search, or add it by hand."
          : "No match found. Try a shorter title, or add it by hand."}</p>
          <button class="btn small" data-act="add-mode" data-mode="manual">✏️ Add by hand${A.parsed && A.parsed.url ? " with this link" : ""}</button>`;
      } else if (A.status === "error") res = `<p class="hint">⚠️ Lookup failed (offline?). You can still add it by hand.</p>`;
      body = `<form id="lookup-form" class="lookup">
          <input id="lookup-q" type="search" value="${esc(A.q)}" placeholder="arXiv / DOI / ACL / OpenReview link, or a title" aria-label="Link, ID or title" autocomplete="off">
          <button class="btn primary" type="submit">Find</button>
        </form>
        <div class="btn-row"><button class="btn small ghost" data-act="paste-q">📋 Paste from clipboard</button></div>
        <div id="lookup-results">${res}</div>`;
    } else if (A.mode === "bulk") {
      body = `<p class="hint">One link, arXiv ID or title per line — or paste BibTeX (Google Scholar → Cite → BibTeX, Zotero, DBLP).</p>
        <textarea id="bulk-text" rows="8" placeholder="2509.12527\nhttps://aclanthology.org/2025.emnlp-main.562/\nDirect Preference Optimization\n@inproceedings{…}">${esc(A.bulk)}</textarea>
        <div class="btn-row"><button class="btn primary" data-act="bulk-add">Add all</button>
          <label class="btn small ghost">📄 Open .bib file<input type="file" id="bib-file" accept=".bib,.txt,text/plain" hidden></label></div>
        <p class="hint" id="bulk-msg" aria-live="polite">${esc(A.bulkMsg)}</p>`;
    } else {
      body = manualForm(A.prefill, "Add to list");
    }
    return `<h2>Add papers</h2>
      <div class="seg three" role="tablist">${modes.map(([k, label]) =>
        `<button role="tab" aria-selected="${A.mode === k}" class="${A.mode === k ? "on" : ""}" data-act="add-mode" data-mode="${k}">${label}</button>`).join("")}</div>
      <label class="inline-label">Add to ${listSelect("add-list", list)}</label>
      ${body}`;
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
        <div class="hero-flame" aria-hidden="true">${ICON.streak}</div>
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
        ${tile("This week", `${E.finishedBetween(state, E.weekStart(E.today()), E.today())}<small> / ${state.settings.weeklyPapers || 2} papers</small>`)}
        ${tile("This month", `${E.finishedBetween(state, E.today().slice(0, 8) + "01", E.today())}<small> papers</small>`)}
        ${tile("Focus time", fmtMinutes(E.totalMinutes(state)))}
        ${tile("Sections read", state.log.filter((e) => e.action === "section").length)}
      </section>

      <section class="card">
        <h3>Progress by track</h3>
        ${visibleTracks(d).map((t) => { const st = trackStats(d, t.key); return `<div class="bar-row" style="--c:${t.color}">
          <div class="bar-label"><i class="dot" style="background:${t.color}"></i> ${esc(t.name)}</div><div class="bar-val">${st.read}/${st.ps.length}</div>
          <div class="meter track-meter" aria-hidden="true"><span style="width:${st.ps.length ? (100 * st.read) / st.ps.length : 0}%"></span></div></div>`; }).join("")}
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
        }).join("")}</ul>${state.log.length > recent.length ? `<button class="btn small ghost" data-act="more-log">Show more</button>` : ""}` : `<p class="empty">Nothing yet — open a paper on your track and log your first session.</p>`}
      </section>`;
  }

  const fmtMinutes = (m) => (m >= 60 ? `${Math.floor(m / 60)}<small>h</small> ${m % 60}<small>m</small>` : `${m}<small> min</small>`);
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
    const me = activeProfile() || { name: "", color: "#888" };
    return `
      <section class="card">
        <h3>Profile</h3>
        <div class="profile-row"><span class="avatar" style="--c:${me.color}" aria-hidden="true">${esc(initials(me.name))}</span>
          <input id="profile-name" value="${esc(me.name)}" maxlength="40" aria-label="Profile name"></div>
        <p class="hint">Your track, streak, XP, notes and lists belong to this profile only.${/^https?:$/.test(location.protocol) ? ` Personal link: <code>${esc(personalLink(me.name))}</code>` : ""}</p>
        <div class="btn-row">
          <button class="btn small" data-act="tab" data-tab="who">Switch / add person</button>
          ${/^https?:$/.test(location.protocol) ? `<button class="btn small ghost" data-act="copy-link">📋 Copy my link</button>` : ""}
          <button class="btn small ghost danger" data-act="delete-profile">Delete profile</button>
        </div>
      </section>

      <section class="card">
        <h3>Daily goal</h3>
        <p class="hint">How much XP keeps your streak alive each day. Start small — consistency beats intensity.</p>
        <div class="goals" role="radiogroup" aria-label="Daily goal">
          ${E.GOALS.map((x) => `<button role="radio" aria-checked="${x.xp === g}" class="goal ${x.xp === g ? "on" : ""}" data-act="set-goal" data-xp="${x.xp}">
            <b>${x.name}</b><span>${x.xp} XP / day</span><small>${x.hint}</small></button>`).join("")}
        </div>
        <p class="hint">XP: ${Object.values(E.ACTIONS).filter((a) => !a.hidden).map((a) => `${a.icon} ${esc(a.label)} +${a.xp}`).join(" · ")} · 📑 each section +${E.ACTIONS.section.xp} · ⏱️ focus timer 0.8 / min</p>
      </section>

      ${NATIVE ? `<section class="card">
        <h3>Daily reminder</h3>
        <p class="hint">A notification on days you haven't reached your goal yet. Once you've read, today's reminder is skipped.</p>
        <label class="check"><input type="checkbox" id="rem-on" ${state.settings.reminder.on ? "checked" : ""}> Remind me</label>
        <label class="inline-label">at <input type="time" id="rem-time" value="${esc(state.settings.reminder.time)}"></label>
        <button class="btn small ghost" data-act="refresh-data">↻ Update paper lists now</button>
      </section>` : ""}

      <section class="card">
        <h3>Weekly paper goal</h3>
        <p class="hint">How many papers you want to finish each week. Shown next to your streak.</p>
        <div class="btn-row" role="radiogroup" aria-label="Weekly goal">${E.WEEKLY_GOALS.map((n) =>
          `<button role="radio" aria-checked="${(state.settings.weeklyPapers || 2) === n}" class="btn small ${(state.settings.weeklyPapers || 2) === n ? "primary" : ""}" data-act="set-weekly" data-n="${n}">${n} / week</button>`).join("")}</div>
      </section>

      <section class="card">
        <h3>Your track</h3>
        <p class="hint">Pick the line you're riding. Your streak and XP count on every track.</p>
        <button class="btn" data-act="show-picker">Choose a track…</button>
      </section>

      <section class="card" id="ways-to-add">
        <h3>Ways to add papers</h3>
        <ul class="plain">
          <li><b>Paste a link or title:</b> tap <i>＋ Add</i> on your track. arXiv, DOI, ACL Anthology and OpenReview links work, and so do plain titles. Details are filled in for you.</li>
          <li><b>Many at once:</b> <i>＋ Add → Paste many / BibTeX</i>. Paste a list of links or titles, or BibTeX from Google Scholar, Zotero or DBLP.</li>
          <li><b>From the Library:</b> search all ${catalog ? catalog.length.toLocaleString() : "2,400+"} catalog papers → <i>＋ Add to path</i>.</li>
          ${/^https?:$/.test(location.protocol) ? `<li><b>Bookmark button (computer):</b> drag this to your bookmarks bar: <a class="bookmarklet" href="${esc(`javascript:(function(){window.open('${appUrl()}#add='+encodeURIComponent(location.href),'_blank')})()`)}" data-act="noop">＋ Research Lingo</a>. Click it on any paper page.</li>
          <li><b>Share from Android:</b> install the app, then use <i>Share → Research Lingo</i> from any paper page.</li>` : ""}
          ${NATIVE || /^https?:$/.test(location.protocol) ? `<li><b>iPhone:</b> copy the paper link, open the app, tap <i>＋ Add → 📋 Paste from clipboard</i>.</li>` : ""}
        </ul>
      </section>

      <section class="card">
        <h3>Shared lists (everyone sees these)</h3>
        <p class="hint">Papers you add in the app stay on this device. To add papers that you <i>and</i> your co-author see, edit
          <code>papers/shared.csv</code> on GitHub. That works from a phone too, and the site updates by itself in about a minute.</p>
        <div class="btn-row">
          ${repoInfo() ? `<a class="btn small" href="https://github.com/${repoInfo().owner}/${repoInfo().repo}/edit/main/papers/shared.csv" target="_blank" rel="noopener noreferrer">✏️ Edit shared.csv on GitHub</a>` : ""}
          <button class="btn small ghost" data-act="copy-csv">📋 Copy my lists as CSV rows</button>
        </div>
        <p class="hint">"Our papers" refreshes itself every Monday from the homepage and arXiv. In GitHub, go to Actions → <i>Update papers & deploy</i> → <i>Run workflow</i> to refresh right away.</p>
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

      <section class="card" ${NATIVE ? "hidden" : ""}>
        <h3>Install on your phone</h3>
        <ul class="plain">
          <li><b>iPhone (Safari):</b> Share → <i>Add to Home Screen</i>.</li>
          <li><b>Android (Chrome):</b> ⋮ menu → <i>Install app</i>.</li>
          <li><b>Mac/PC (Chrome/Edge):</b> install icon in the address bar.</li>
        </ul>
        <p class="hint">Installing needs the app to be served over https (see README) — opening the file directly works on this computer only.</p>
      </section>

      <section class="card">
        <h3>Updating from your computer</h3>
        <p class="hint">After you edit the Excel file, run <code>./update.sh</code> in the project folder. It re-imports the spreadsheet, refreshes Our papers and pushes the changes to the site in one step. Your streak, XP and notes are always kept.</p>
      </section>

      <section class="card">
        <p class="hint">Version ${esc(APP_VERSION)}</p>
        <h3>Danger zone</h3>
        <button class="btn danger" data-act="reset">Reset ${esc(me.name)}'s progress</button>
      </section>`;
  }

  /* ---------------- actions ---------------- */
  function doLog(id, action, extraArgs) {
    const before = derive();
    const entry = E.logAction(state, id, action, new Date(), extraArgs);
    save();
    const after = derive();
    const a = E.ACTIONS[action];
    haptic();
    toast(`+${entry.xp} XP · ${action === "timer" ? `Focus timer (${entry.minutes} min)` : action === "section" ? `Section: ${entry.section}` : a.label}`);

    const extra = [];
    let main = null;
    if (!before.streak.todayMet && after.streak.todayMet) {
      const n = after.streak.current;
      main = { stamp: "Accepted", big: `Day ${n}`, title: n === 1 ? "Streak started" : `${n}-day streak`, body: "Today's reading goal is complete. Come back tomorrow to keep the chain going." };
      if (after.streak.freezes > before.streak.freezes) extra.push("❄️ You earned a streak freeze — it saves your streak if you miss a day.");
    }
    if (action === "finish") {
      const line = `📄 Paper finished — that's ${plural(after.counts.read, "paper")} read.`;
      if (main) extra.push(line); else main = { stamp: "Read", big: `${after.counts.read}`, title: "Paper finished", body: line.slice(3) };
    }
    if (after.level.level > before.level.level) {
      const line = `⭐ Level ${after.level.level} — you're now a ${after.level.rank}.`;
      if (main) extra.push(line); else main = { stamp: "Promoted", big: "Lv " + after.level.level, title: after.level.rank, body: "New level reached. Keep reading." };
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

  const listOf = (l) => (l && l !== E.ADDITIONS ? l : undefined);

  function addFromLibrary(id) {
    const x = catalog && catalog.find((c) => c.id === id);
    if (!x || inPathIds().has(id)) return;
    state.custom.push({
      id: x.id, t: x.t, vy: [x.v, x.y].filter(Boolean).join(" "), f: x.f, thread: x._themes[0] || "",
      u: x.u, tm: x.tm, addedAt: E.today(), source: "library",
    });
    save();
    toast(`Added to “${E.ADDITIONS}” in My lists`);
    renderAll();
  }

  // Add a looked-up / BibTeX paper. Returns "added" | "dup".
  function addCandidate(c, list, quiet) {
    const id = L.paperId(c);
    const dup = findDup(id, c.t);
    if (dup) { if (!quiet) toast(`Already on your tracks: #${dup.order} ${shortTitle(dup.t)}`); return "dup"; }
    state.custom.push({
      id: id || "U-" + E.uid(), t: c.t, authors: c.authors, u: safeUrl(c.url),
      vy: [shortVenue(c.venue), c.year].filter(Boolean).join(" "), venueFull: c.venue, thread: c.thread,
      list: listOf(list), addedAt: E.today(), source: "lookup",
    });
    save();
    if (!quiet) { toast(`Added to “${list || E.ADDITIONS}”`); renderAll(); }
    return "added";
  }

  function addManual(form) {
    const f = new FormData(form), get = (k) => String(f.get(k) || "").trim();
    if (!get("t")) return;
    const fields = {
      t: get("t"), u: safeUrl(get("u")), vy: get("vy"), thread: get("thread") || L.guessThread(get("t")),
      authors: get("authors").split(/\s*,\s*/).filter(Boolean), why: get("why"), q: get("q"),
    };
    const editId = form.dataset.edit;
    if (editId) {
      const c = state.custom.find((x) => x.id === editId);
      if (c) Object.assign(c, fields);
      save(); toast("Saved");
      openSheet({ type: "paper", id: editId });
      renderAll();
      return;
    }
    const dup = findDup("", fields.t);
    if (dup) { toast(`Already on your tracks: #${dup.order} ${shortTitle(dup.t)}`); return; }
    state.custom.push(Object.assign({ id: "U-" + E.uid(), list: listOf(ui.add.list), addedAt: E.today(), source: "manual" }, fields));
    save(); closeSheet();
    toast(`Added to “${ui.add.list || E.ADDITIONS}”`);
    renderAll();
  }

  function runLookup(q) {
    const A = ui.add;
    A.q = q; A.parsed = L.parseInput(q); A.results = [];
    if (A.parsed.kind === "empty") return;
    A.status = "loading"; renderSheet();
    L.resolve(A.parsed).then((r) => { A.results = r; A.status = "done"; },
      () => { A.status = "error"; }).then(() => {
      A.prefill = { t: A.parsed.kind === "title" ? A.parsed.q : "", u: A.parsed.url || "" };
      if (ui.sheet && ui.sheet.type === "add") renderSheet();
    });
  }

  async function bulkAdd() {
    const A = ui.add, text = A.bulk.trim();
    if (!text) return;
    const list = A.list || E.ADDITIONS, tally = { added: 0, dup: 0, plain: 0 };
    const say = (m) => { A.bulkMsg = m; const el = $("#bulk-msg"); if (el) el.textContent = m; };
    if (L.looksLikeBibtex(text)) {
      L.parseBibtex(text).forEach((c) => { tally[addCandidate(c, list, true)]++; });
    } else {
      const lines = text.split(/\n+/).map((x) => x.trim()).filter(Boolean).slice(0, 100);
      for (let i = 0; i < lines.length; i++) {
        say(`Looking up ${i + 1} of ${lines.length}…`);
        const parsed = L.parseInput(lines[i]);
        let c = (await L.resolve(parsed).catch(() => []))[0];
        // For plain titles, only trust a result whose title really matches.
        if (c && parsed.kind === "title") {
          const a = new Set(normTitle(c.t).split(" ")), b = normTitle(parsed.q).split(" ");
          if (b.filter((w) => a.has(w)).length / Math.max(b.length, 1) < 0.7) c = null;
        }
        const plain = !c;
        if (!c) c = { t: parsed.q || lines[i], authors: [], url: parsed.url || "", venue: "", year: "", thread: L.guessThread(parsed.q || "") };
        const r = addCandidate(c, list, true);
        if (r === "dup") tally.dup++; else if (plain) tally.plain++; else tally.added++;
        await new Promise((res) => setTimeout(res, 350)); // be gentle with the free APIs
      }
    }
    A.bulk = "";
    say(`Added ${tally.added + tally.plain}` + (tally.dup ? ` · ${tally.dup} already on your tracks` : "") +
      (tally.plain ? ` · ${tally.plain} without details (open them to edit)` : "") + ".");
    save(); checkBadges(); renderAll();
  }

  // Links like  …/research-lingo/#add=<link or title>  (bookmarklet, phone shortcuts, Android share)
  function handleDeepLink() {
    const qs = new URLSearchParams(location.search);
    let v = "";
    if (location.hash.startsWith("#add=")) v = decodeURIComponent(location.hash.slice(5));
    else if (qs.get("add") || qs.get("url") || qs.get("text") || qs.get("title")) {
      const text = qs.get("text") || "", m = text.match(/https?:\/\/\S+/);
      v = qs.get("add") || qs.get("url") || (m && m[0]) || text || qs.get("title");
    }
    if (!v) return false;
    history.replaceState(null, "", location.pathname + "#path");
    if (!KEY) { ui.pendingAdd = v.trim(); toast("Choose who's reading first — then the paper is added"); return false; }
    ui.tab = "path";
    ui.add.mode = "link";
    openSheet({ type: "add" });
    runLookup(v.trim());
    return true;
  }

  /* ----- focus timer ----- */
  let timerTick = null;
  function startTimer(id) {
    state.timer = { paperId: id, start: Date.now() };
    save(); renderAll();
  }
  function stopTimer(discard) {
    const t = state.timer;
    if (!t) return;
    state.timer = null;
    const minutes = Math.floor((Date.now() - t.start) / 60000);
    if (discard) { save(); renderAll(); toast("Timer discarded"); return; }
    if (minutes < 1) { save(); renderAll(); toast("Under a minute — not logged"); return; }
    if (minutes > E.TIMER_MAX_MIN) toast(`Capped at ${E.TIMER_MAX_MIN} min — did the timer run while you were away?`, 4000);
    doLog(t.paperId, "timer", { minutes });
  }
  function renderTimerBar() {
    const bar = $("#timerbar"), t = state.timer;
    if (!t) { bar.hidden = true; clearInterval(timerTick); timerTick = null; return; }
    const p = allPapers().find((x) => x.id === t.paperId);
    bar.innerHTML = `<button class="timerbar-main" data-act="open-paper" data-id="${esc(t.paperId)}">
        <span class="timer-dot" aria-hidden="true"></span><span class="timer-elapsed" data-start="${t.start}">${fmtElapsed(t.start)}</span>
        <span class="timerbar-title">${p ? "#" + p.order + " " + esc(shortTitle(p.t)) : "Reading"}</span></button>
      <button class="btn small primary" data-act="timer-stop">Stop</button>`;
    bar.hidden = false;
    if (!timerTick) timerTick = setInterval(() => {
      document.querySelectorAll(".timer-elapsed[data-start]").forEach((el) => { el.textContent = fmtElapsed(+el.dataset.start); });
    }, 1000);
  }

  function exportBackup() {
    const json = JSON.stringify(state, null, 2);
    const who = ((activeProfile() || {}).name || "me").toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const name = `research-lingo-${who}-${E.today()}.json`;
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

  /* ---------------- feedback: toasts, celebrations ---------------- */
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
      <div class="cel-paper">
        <div class="cel-meta">${esc(new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }))}</div>
        <div class="cel-big">${esc(c.big)}</div>
        <h2 id="cel-title">${esc(c.title)}</h2><p>${esc(c.body)}</p>
        ${(c.extra || []).map((x) => `<p class="cel-extra">${esc(x)}</p>`).join("")}
        <div class="stamp" aria-hidden="true">${esc(c.stamp || "Accepted")}</div>
      </div>
      <button class="btn primary block" data-act="cel-close">Continue</button></div>`;
    o.hidden = false;
    o.querySelector("button").focus();
    haptic("success");
  }

  /* ---------------- events ---------------- */
  function go(tab) {
    if (!["path", "library", "stats", "settings", "who"].includes(tab)) tab = "path";
    if (location.hash !== "#" + tab) location.hash = tab; // triggers hashchange
    else { ui.tab = tab; renderAll(); }
  }

  // In the iPhone app, open papers in an in-app Safari sheet instead of leaving the app.
  if (BROWSER) document.addEventListener("click", (ev) => {
    const a = ev.target.closest && ev.target.closest('a[href^="http"]');
    if (!a) return;
    ev.preventDefault(); ev.stopPropagation();
    BROWSER.open({ url: a.href }).catch(() => { window.open(a.href, "_blank"); });
  }, true);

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
        if (confirm("Remove this paper from your lists? Its notes and history are kept if you add it again.")) {
          state.custom = state.custom.filter((c) => c.id !== id);
          save(); closeSheet(); renderAll();
        }
        break;
      case "lib-add": addFromLibrary(id); break;
      case "lib-more": ui.lib.limit += 40; renderLibResults(); break;
      case "add-manual": ui.add.mode = "manual"; openSheet({ type: "add" }); setTimeout(() => { const i = $("#add-form input"); if (i) i.focus(); }, 30); break;
      case "add-open":
        ui.add.mode = "link"; ui.add.status = "idle"; ui.add.results = []; ui.add.q = "";
        ui.add.list = ui.add.list || E.ADDITIONS;
        openSheet({ type: "add" }); setTimeout(() => { const i = $("#lookup-q"); if (i) i.focus(); }, 30);
        break;
      case "add-mode": ui.add.mode = el.dataset.mode; renderSheet(); break;
      case "add-cand": {
        const c = ui.add.results[+el.dataset.i];
        if (c && addCandidate(c, ui.add.list || E.ADDITIONS) === "added") { checkBadges(); }
        break;
      }
      case "paste-q":
        if (navigator.clipboard && navigator.clipboard.readText) {
          navigator.clipboard.readText().then((txt) => { if (txt) runLookup(txt.trim()); }, () => toast("Clipboard not available — paste into the box instead"));
        } else toast("Clipboard not available — paste into the box instead");
        break;
      case "bulk-add": bulkAdd(); break;
      case "edit-custom": openSheet({ type: "edit", id }); break;
      case "timer-start": startTimer(id); break;
      case "timer-stop": stopTimer(false); break;
      case "timer-cancel": if (confirm("Discard this timer without logging it?")) stopTimer(true); break;
      case "section": {
        const on = E.toggleSection(state, id, el.dataset.section);
        save();
        if (on) {
          toast(`+${E.ACTIONS.section.xp} XP · Section: ${el.dataset.section}`);
          const now = E.computeStreak(state); // did this section just complete today's goal?
          const n = Object.keys(E.sectionsDone(state, id)).length;
          if (n === E.SECTIONS.length && E.paperState(state, id).status !== "read") toast("All sections read — tap 🏁 Finished to complete the paper", 3500);
          if (now.todayMet && now.todayXp - E.ACTIONS.section.xp < now.goal) {
            celebrate({ stamp: "Accepted", big: `Day ${now.current}`, title: now.current === 1 ? "Streak started" : `${now.current}-day streak`, body: "Today's reading goal is complete." });
          }
        }
        checkBadges(); renderAll();
        break;
      }
      case "rate": {
        const ps = Object.assign({ status: "not_started", notes: "" }, state.papers[id]);
        ps.rating = ps.rating === +el.dataset.n ? 0 : +el.dataset.n;
        state.papers[id] = ps; save(); renderAll();
        break;
      }
      case "pick-track":
        state.settings.track = el.dataset.track; save();
        if (ui.tab !== "path") go("path"); else { window.scrollTo(0, 0); renderAll(); }
        break;
      case "show-picker": state.settings.track = null; save(); go("path"); break;
      case "set-weekly": state.settings.weeklyPapers = +el.dataset.n; save(); renderAll(); break;
      case "copy-csv": {
        const q = (x) => `"${String(x || "").replace(/"/g, '""')}"`;
        const rows = state.custom.map((c) => [c.list || E.ADDITIONS, c.t, c.u, c.vy, c.thread, c.why, c.q].map(q).join(","));
        if (!rows.length) { toast("You haven't added any papers yet"); break; }
        const text = rows.join("\n");
        (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(
          () => toast(`Copied ${rows.length} rows — paste them at the end of shared.csv`, 3500),
          () => { prompt("Copy these rows:", text); });
        break;
      }
      case "noop": ev.preventDefault(); toast("Drag this button to your bookmarks bar"); break;
      case "use-profile": useProfile(id); toast(`Hi, ${(activeProfile() || {}).name || ""}`); break;
      case "copy-link": {
        const link = personalLink((activeProfile() || {}).name || "");
        (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(() => toast("Link copied — bookmark it or add it to your home screen"), () => prompt("Your personal link:", link));
        break;
      }
      case "delete-profile": {
        const me = activeProfile();
        if (!me) break;
        if ((prompt(`Delete ${me.name}'s profile and all their progress on this device?\nType the name to confirm.`) || "").trim().toLowerCase() !== me.name.toLowerCase()) break;
        localStorage.removeItem(profKey(me.id));
        profiles.list = profiles.list.filter((x) => x.id !== me.id); saveProfiles();
        KEY = null; useProfile(null);
        toast("Profile deleted");
        break;
      }
      case "refresh-data": refreshRemoteData(true).then(() => toast("Paper lists are up to date")); break;
      case "set-goal": E.setGoal(state, +el.dataset.xp); save(); renderAll(); toast(`Daily goal: ${el.dataset.xp} XP`); break;
      case "export": exportBackup(); break;
      case "reset":
        if (prompt("This deletes this profile's streak, XP, notes and added papers on this device.\nType RESET to confirm.") === "RESET") {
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
    else if (t.id === "lookup-q") ui.add.q = t.value;
    else if (t.id === "bulk-text") ui.add.bulk = t.value;
  });

  document.addEventListener("change", (ev) => {
    const t = ev.target, map = { "lib-venue": "venue", "lib-year": "year", "lib-theme": "theme", "lib-format": "format" };
    if (map[t.id]) { ui.lib[map[t.id]] = t.value; ui.lib.limit = 40; renderLibResults(); }
    else if (t.id === "lib-hide") { ui.lib.hideAdded = t.checked; ui.lib.limit = 40; renderLibResults(); }
    else if (t.id === "import-file" && t.files[0]) { importBackup(t.files[0]); t.value = ""; }
    else if (t.id === "add-list" || t.id === "move-list") {
      let v = t.value;
      if (v === "__new") {
        v = (prompt("Name for the new list (e.g. Thesis lit review, Reading group):") || "").trim().slice(0, 60);
        if (!v) { renderSheet(); return; }
      }
      if (t.id === "add-list") { ui.add.list = v; renderSheet(); }
      else {
        const c = state.custom.find((x) => x.id === t.dataset.id);
        if (c) { c.list = listOf(v); save(); toast(`Moved to “${v}”`); renderAll(); }
      }
    }
    else if (t.id === "profile-name") {
      const me = activeProfile(), v = t.value.replace(/\s+/g, " ").trim().slice(0, 40), other = findProfile(v);
      if (!me) return;
      if (!v || (other && other.id !== me.id)) { t.value = me.name; toast(v ? "Another profile already has that name" : "Name can't be empty"); return; }
      me.name = v; saveProfiles(); renderAll(); toast("Name saved");
    }
    else if (t.id === "rem-on") {
      if (t.checked && LN) {
        LN.requestPermissions().then((perm) => {
          const ok = perm && perm.display === "granted";
          state.settings.reminder.on = ok; save(); renderAll();
          toast(ok ? `Reminder set for ${state.settings.reminder.time}` : "Notifications are off — allow them in iPhone Settings → Research Lingo");
        }, () => { state.settings.reminder.on = false; save(); renderAll(); });
      } else { state.settings.reminder.on = false; save(); toast("Reminder off"); }
    }
    else if (t.id === "rem-time") { state.settings.reminder.time = t.value || "20:00"; save(); toast(`Reminder at ${state.settings.reminder.time}`); }
    else if (t.id === "bib-file" && t.files[0]) {
      const r = new FileReader();
      r.onload = () => { ui.add.bulk = String(r.result || ""); renderSheet(); bulkAdd(); };
      r.readAsText(t.files[0]); t.value = "";
    }
  });

  document.addEventListener("submit", (ev) => {
    if (ev.target.id === "new-profile") {
      ev.preventDefault();
      const prof = createProfile(new FormData(ev.target).get("name"));
      if (prof) { useProfile(prof.id); toast(`Welcome, ${prof.name} — choose your track`); }
      return;
    }
    if (ev.target.id === "add-form") { ev.preventDefault(); addManual(ev.target); }
    else if (ev.target.id === "lookup-form") { ev.preventDefault(); runLookup(($("#lookup-q") || {}).value || ui.add.q); }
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
    if (handleDeepLink()) { renderAll(); return; }
    ui.tab = (location.hash || "#path").slice(1);
    if (!["path", "library", "stats", "settings", "who"].includes(ui.tab)) ui.tab = "path";
    window.scrollTo(0, 0);
    renderAll();
  });

  // A new day may have started while the app sat in the background.
  let lastDay = E.today();
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    if (E.today() !== lastDay) { lastDay = E.today(); checkNotices(); }
    renderAll();
    if (NATIVE) { refreshRemoteData(); queueReminders(); }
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
  if (KEY) { initBadges(); save(); checkNotices(); }
  ui.tab = (location.hash || "#path").slice(1);
  if (!["path", "library", "stats", "settings", "who"].includes(ui.tab)) ui.tab = "path";
  if (profiles.welcome) {
    delete profiles.welcome; saveProfiles();
    ui.tab = "who";
    setTimeout(() => toast("New: profiles! Your progress is in “Me” — rename it in Settings or add another person.", 6000), 300);
  }
  renderAll();
  if (handleDeepLink()) renderAll();
  if (NATIVE) { refreshRemoteData(); queueReminders(); }

  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => { // a new version just took over
      if (hadController && !reloading) { reloading = true; if (KEY) save(); location.reload(); }
    });
    navigator.serviceWorker.register("sw.js").then((reg) => {
      document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();
