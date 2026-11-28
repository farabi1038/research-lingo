/* Research Lingo -- pure game logic (no DOM). Works in the browser and in Node for tests.
 *
 * Everything shown in the UI (streak, freezes, XP, level, badges) is DERIVED from the
 * activity log, so deleting a mistaken log entry automatically fixes every number.
 */
(function (root) {
  "use strict";

  var ACTIONS = {
    skim:    { xp: 10, label: "Skimmed abstract & figures", icon: "👀" },
    session: { xp: 20, label: "Focused reading session (~25 min)", icon: "📖" },
    notes:   { xp: 15, label: "Wrote takeaways / answered the key question", icon: "✍️" },
    finish:  { xp: 40, label: "Finished the paper", icon: "🏁" },
    // Logged by the section checklist and the focus timer (not shown as quick-log buttons).
    section: { xp: 5, label: "Read a section", icon: "📑", hidden: true },
    timer:   { xp: 0, label: "Focus timer", icon: "⏱️", hidden: true, variable: true },
  };

  var SECTIONS = ["Abstract", "Introduction", "Method", "Experiments", "Results & discussion", "Conclusion"];
  var TIMER_MAX_MIN = 180;
  function timerXp(minutes) { return Math.round(Math.min(minutes, TIMER_MAX_MIN) * 0.8); } // 25 min = 20 XP
  var WEEKLY_GOALS = [1, 2, 3, 5];

  var GOALS = [
    { xp: 10, name: "Casual", hint: "one skim a day" },
    { xp: 20, name: "Regular", hint: "one focused session" },
    { xp: 30, name: "Serious", hint: "session + notes" },
    { xp: 50, name: "Intense", hint: "finish-a-paper pace" },
  ];

  var MAX_FREEZES = 2;
  var FREEZE_EVERY = 7; // earn a streak freeze every 7 streak days

  var RANKS = [
    [1, "Abstract Skimmer"],
    [3, "Figure Reader"],
    [5, "Related-Work Wrangler"],
    [8, "Ablation Hunter"],
    [11, "Reviewer #2"],
    [15, "Area Chair"],
    [20, "Senior Area Chair"],
    [25, "Program Chair"],
    [30, "Keynote Speaker"],
  ];

  /* ---------- dates (local calendar days as YYYY-MM-DD) ---------- */
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function dayKey(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function parseDay(k) { var p = k.split("-"); return new Date(+p[0], +p[1] - 1, +p[2], 12); }
  function addDays(k, n) { var d = parseDay(k); d.setDate(d.getDate() + n); return dayKey(d); }
  function today(now) { return dayKey(now || new Date()); }

  /* ---------- state ---------- */
  function emptyState(now) {
    return {
      version: 1,
      createdAt: today(now),
      settings: { dailyGoal: 20, weeklyPapers: 2 },
      goalByDate: {},   // goal in effect on each day, so changing your goal never rewrites history
      log: [],          // { id, date, ts, paperId, action, xp, minutes?, section? }
      papers: {},       // id -> { status: "not_started"|"reading"|"read", notes, startedAt, finishedAt }
      custom: [],       // papers you added (from Library or manually)
      seenBadges: [],
      lastBackup: null,
    };
  }

  function xpByDay(state) {
    var m = {};
    state.log.forEach(function (e) { m[e.date] = (m[e.date] || 0) + e.xp; });
    return m;
  }

  function goalFor(state, date) {
    return state.goalByDate[date] || state.settings.dailyGoal;
  }

  /* ---------- streak ----------
   * Walk every day from the first activity to today:
   *  - goal met            -> streak + 1 (every 7th streak day earns a freeze, max 2)
   *  - today, not met yet  -> streak untouched (still alive, "at risk")
   *  - missed past day(s)  -> if the whole gap fits in your freezes, they're spent and the
   *                           streak survives (frozen days don't add to it); otherwise it resets
   *                           and your freezes are kept for next time.
   */
  function computeStreak(state, now) {
    var t = today(now);
    var xp = xpByDay(state);
    var days = Object.keys(xp).sort();
    var res = {
      current: 0, longest: 0, freezes: 0, frozen: {}, met: {},
      todayXp: xp[t] || 0, goal: goalFor(state, t), todayMet: false, atRisk: false, activeDays: 0,
    };
    if (!days.length) return res;

    var streak = 0, freezes = 0, d = days[0];
    while (d <= t) {
      var met = (xp[d] || 0) >= goalFor(state, d);
      if (met) {
        res.met[d] = true;
        res.activeDays++;
        streak++;
        if (streak > res.longest) res.longest = streak;
        if (streak % FREEZE_EVERY === 0 && freezes < MAX_FREEZES) freezes++;
        d = addDays(d, 1);
      } else if (d === t) {
        break;
      } else {
        var gap = 0, g = d;
        while (g < t && (xp[g] || 0) < goalFor(state, g)) { gap++; g = addDays(g, 1); }
        if (streak > 0 && gap <= freezes) {
          freezes -= gap;
          for (var i = 0, f = d; i < gap; i++, f = addDays(f, 1)) res.frozen[f] = true;
        } else {
          streak = 0;
        }
        d = g;
      }
    }
    res.current = streak;
    res.freezes = freezes;
    res.todayMet = !!res.met[t];
    res.atRisk = streak > 0 && !res.todayMet;
    return res;
  }

  /* ---------- XP & levels ---------- */
  // XP needed to REACH level L: 0, 100, 250, 450, 700, 1000, ... (each level costs 50 more)
  function levelStart(L) { return 100 * (L - 1) + 25 * (L - 1) * (L - 2); }

  function levelInfo(totalXp) {
    var L = 1;
    while (levelStart(L + 1) <= totalXp) L++;
    var start = levelStart(L), next = levelStart(L + 1);
    var rank = RANKS[0][1];
    RANKS.forEach(function (r) { if (L >= r[0]) rank = r[1]; });
    return { level: L, rank: rank, intoLevel: totalXp - start, levelSize: next - start, toNext: next - totalXp };
  }

  function totalXp(state) { return state.log.reduce(function (s, e) { return s + e.xp; }, 0); }

  /* ---------- papers ---------- */
  function paperState(state, id) {
    return state.papers[id] || { status: "not_started", notes: "" };
  }

  var OWN_UNITS = { published: "Published", under_review: "Under review" };
  var ADDITIONS = "My additions";

  // Reading path = spreadsheet "Read first" list, then your own papers, then shared lists
  // (papers/shared.csv), then your own lists, with "My additions" last.
  function allPathPapers(state, pathData, ownData, sharedData) {
    var base = pathData.map(function (p) {
      return Object.assign({}, p, { unit: p.tier || "Read first", track: "reading" });
    });
    var seen = {};
    base.forEach(function (p) { seen[p.id] = true; });
    var own = (ownData || []).filter(function (p) { return !seen[p.id]; }).map(function (p) {
      seen[p.id] = true;
      return Object.assign({}, p, { unit: OWN_UNITS[p.status] || OWN_UNITS.under_review, own: true, track: "ours" });
    });
    own.sort(function (a, b) { return (a.status === "published" ? 0 : 1) - (b.status === "published" ? 0 : 1); });
    var shared = (sharedData || []).filter(function (p) { return !seen[p.id]; }).map(function (p) {
      seen[p.id] = true;
      return Object.assign({}, p, { unit: p.list || "Shared list", shared: true, track: "shared" });
    });
    var custom = state.custom.filter(function (p) { return !seen[p.id]; }).map(function (p) {
      return Object.assign({}, p, { unit: p.list || ADDITIONS, custom: true, track: "mine" });
    });
    var firstSeen = {};
    custom.forEach(function (p, i) { if (!(p.unit in firstSeen)) firstSeen[p.unit] = p.unit === ADDITIONS ? 1e9 : i; });
    custom.sort(function (a, b) { return firstSeen[a.unit] - firstSeen[b.unit]; });
    return base.concat(own, shared, custom).map(function (p, i) {
      return Object.assign(p, { order: i < base.length ? p.order : i + 1 });
    });
  }

  function paperCounts(state, papers) {
    var c = { read: 0, reading: 0, total: papers.length };
    papers.forEach(function (p) {
      var s = paperState(state, p.id).status;
      if (s === "read") c.read++;
      else if (s === "reading") c.reading++;
    });
    return c;
  }

  /* ---------- badges ---------- */
  /* ---------- tracking helpers ---------- */
  function sectionsDone(state, paperId) {
    var done = {};
    state.log.forEach(function (e) { if (e.paperId === paperId && e.action === "section") done[e.section] = e.id; });
    return done; // section name -> log entry id
  }
  function totalMinutes(state) { return state.log.reduce(function (s, e) { return s + (e.minutes || 0); }, 0); }
  function weekStart(day) { var d = parseDay(day); return addDays(day, -((d.getDay() + 6) % 7)); } // Monday
  function finishedBetween(state, from, to) {
    return Object.keys(state.papers).filter(function (id) {
      var p = state.papers[id];
      return p.status === "read" && p.finishedAt && p.finishedAt >= from && p.finishedAt <= to;
    }).length;
  }

  function computeBadges(state, papers, streak) {
    var counts = paperCounts(state, papers);
    var xp = totalXp(state);
    var lvl = levelInfo(xp).level;
    var notesCount = Object.keys(state.papers).filter(function (id) {
      return (state.papers[id].notes || "").trim().length >= 20;
    }).length;
    var threads = {};
    papers.forEach(function (p) { if (paperState(state, p.id).status === "read" && p.thread) threads[p.thread] = 1; });
    var tierDone = function (tier) {
      var ps = papers.filter(function (p) { return p.unit === tier; });
      return ps.length > 0 && ps.every(function (p) { return paperState(state, p.id).status === "read"; });
    };
    var hours = state.log.map(function (e) { return new Date(e.ts).getHours(); });
    var sectionCount = state.log.filter(function (e) { return e.action === "section"; }).length;

    var list = [
      ["first-step", "🌱", "First step", "Log any reading activity", state.log.length > 0],
      ["first-paper", "📄", "First paper", "Finish 1 paper", counts.read >= 1],
      ["five-papers", "📚", "Bookworm", "Finish 5 papers", counts.read >= 5],
      ["ten-papers", "🧠", "Deep reader", "Finish 10 papers", counts.read >= 10],
      ["25-papers", "🏛️", "Literature review", "Finish 25 papers", counts.read >= 25],
      ["streak-3", "🔥", "Warming up", "3-day streak", streak.longest >= 3],
      ["streak-7", "⚡", "One week strong", "7-day streak", streak.longest >= 7],
      ["streak-30", "🌟", "Habit formed", "30-day streak", streak.longest >= 30],
      ["streak-100", "💎", "Centurion", "100-day streak", streak.longest >= 100],
      ["notes-5", "✍️", "Note taker", "Write notes on 5 papers", notesCount >= 5],
      ["threads-5", "🧭", "Explorer", "Finish papers in 5 research threads", Object.keys(threads).length >= 5],
      ["tier-start", "🎯", "Foundations cleared", "Finish every 'Start here' paper", tierDone("Start here")],
      ["tier-next", "🚀", "Momentum", "Finish every 'Next' paper", tierDone("Next")],
      ["tier-spec", "🔬", "Specialist", "Finish every 'Specialist' paper", tierDone("Specialist")],
      ["level-5", "🎓", "Level 5", "Reach level 5", lvl >= 5],
      ["level-10", "🏆", "Level 10", "Reach level 10", lvl >= 10],
      ["early-bird", "🌅", "Early bird", "Log a session before 8 am", hours.some(function (h) { return h < 8; })],
      ["night-owl", "🦉", "Night owl", "Log a session after 11 pm", hours.some(function (h) { return h >= 23; })],
      ["sections-20", "📑", "Section by section", "Check off 20 paper sections", sectionCount >= 20],
      ["focus-60", "🧘", "Deep work", "One focus timer of 60+ minutes", state.log.some(function (e) { return (e.minutes || 0) >= 60; })],
      ["hours-10", "⏳", "10 focused hours", "600 minutes on the focus timer", totalMinutes(state) >= 600],
    ];
    return list.map(function (b) {
      return { id: b[0], icon: b[1], name: b[2], desc: b[3], earned: !!b[4] };
    });
  }

  /* ---------- mutations ---------- */
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  // extra: { minutes } for "timer", { section } for "section"
  function logAction(state, paperId, action, now, extra) {
    var a = ACTIONS[action];
    if (!a) throw new Error("unknown action " + action);
    now = now || new Date();
    extra = extra || {};
    var d = today(now);
    if (!state.goalByDate[d]) state.goalByDate[d] = state.settings.dailyGoal;
    var xp = action === "timer" ? timerXp(extra.minutes || 0) : a.xp;
    var entry = { id: uid(), date: d, ts: now.getTime(), paperId: paperId, action: action, xp: xp };
    if (action === "timer") entry.minutes = Math.min(Math.round(extra.minutes || 0), TIMER_MAX_MIN);
    if (action === "section") entry.section = extra.section;
    state.log.push(entry);
    var ps = Object.assign({ status: "not_started", notes: "" }, state.papers[paperId]);
    if (ps.status === "not_started") { ps.status = "reading"; ps.startedAt = d; }
    if (action === "finish") { ps.status = "read"; ps.finishedAt = d; }
    state.papers[paperId] = ps;
    return entry;
  }

  // Check / uncheck a section. Unchecking removes its XP so the checklist can't be farmed.
  function toggleSection(state, paperId, section, now) {
    var done = sectionsDone(state, paperId);
    if (done[section]) {
      state.log = state.log.filter(function (e) { return e.id !== done[section]; });
      return false;
    }
    logAction(state, paperId, "section", now, { section: section });
    return true;
  }

  function setGoal(state, xp, now) {
    state.settings.dailyGoal = xp;
    state.goalByDate[today(now)] = xp;
  }

  var api = {
    ACTIONS: ACTIONS, GOALS: GOALS, OWN_UNITS: OWN_UNITS, ADDITIONS: ADDITIONS,
    SECTIONS: SECTIONS, TIMER_MAX_MIN: TIMER_MAX_MIN, WEEKLY_GOALS: WEEKLY_GOALS, timerXp: timerXp,
    sectionsDone: sectionsDone, totalMinutes: totalMinutes, weekStart: weekStart, finishedBetween: finishedBetween,
    toggleSection: toggleSection, RANKS: RANKS, MAX_FREEZES: MAX_FREEZES, FREEZE_EVERY: FREEZE_EVERY,
    dayKey: dayKey, parseDay: parseDay, addDays: addDays, today: today,
    emptyState: emptyState, xpByDay: xpByDay, goalFor: goalFor, computeStreak: computeStreak,
    levelStart: levelStart, levelInfo: levelInfo, totalXp: totalXp,
    paperState: paperState, allPathPapers: allPathPapers, paperCounts: paperCounts,
    computeBadges: computeBadges, logAction: logAction, setGoal: setGoal, uid: uid,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RLEngine = api;
})(this);
