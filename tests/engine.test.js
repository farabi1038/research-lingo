// Run with: node --test tests/engine.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../js/engine.js");

const at = (day, hour = 12) => { const d = E.parseDay(day); d.setHours(hour); return d; };

function stateWith(days, goal = 20) {
  const s = E.emptyState(at("2026-01-01"));
  s.settings.dailyGoal = goal;
  days.forEach(([day, action]) => E.logAction(s, "p1", action || "session", at(day)));
  return s;
}

test("no activity -> zero streak", () => {
  const r = E.computeStreak(E.emptyState(), at("2026-03-01"));
  assert.equal(r.current, 0);
  assert.equal(r.longest, 0);
});

test("consecutive days build a streak; today pending keeps it alive", () => {
  const s = stateWith([["2026-03-01"], ["2026-03-02"], ["2026-03-03"]]);
  let r = E.computeStreak(s, at("2026-03-03"));
  assert.equal(r.current, 3); assert.equal(r.todayMet, true); assert.equal(r.atRisk, false);
  r = E.computeStreak(s, at("2026-03-04"));
  assert.equal(r.current, 3); assert.equal(r.atRisk, true);
});

test("missing a day with no freezes resets the streak", () => {
  const s = stateWith([["2026-03-01"], ["2026-03-02"]]);
  const r = E.computeStreak(s, at("2026-03-04"));
  assert.equal(r.current, 0); assert.equal(r.longest, 2);
});

test("below-goal XP does not count", () => {
  const s = stateWith([["2026-03-01", "skim"]], 20);
  const r = E.computeStreak(s, at("2026-03-01"));
  assert.equal(r.todayXp, 10); assert.equal(r.todayMet, false); assert.equal(r.current, 0);
});

test("7-day streak earns a freeze that covers one missed day", () => {
  const days = [];
  for (let i = 1; i <= 7; i++) days.push([`2026-03-0${i}`]);
  days.push(["2026-03-09"]); // skip the 8th
  const s = stateWith(days);
  const r = E.computeStreak(s, at("2026-03-09"));
  assert.equal(r.frozen["2026-03-08"], true);
  assert.equal(r.current, 8); // frozen day doesn't add
  assert.equal(r.freezes, 0);
});

test("gap longer than freezes resets streak but keeps freezes", () => {
  const days = [];
  for (let i = 1; i <= 7; i++) days.push([`2026-03-0${i}`]);
  days.push(["2026-03-10"]); // skip 8th and 9th, only 1 freeze
  const s = stateWith(days);
  const r = E.computeStreak(s, at("2026-03-10"));
  assert.equal(r.current, 1); assert.equal(r.freezes, 1); assert.equal(r.longest, 7);
});

test("freezes cap at 2", () => {
  const s = stateWith(Array.from({ length: 28 }, (_, i) => [E.addDays("2026-03-01", i)]));
  assert.equal(E.computeStreak(s, at("2026-03-28")).freezes, 2);
});

test("changing the goal does not rewrite past days", () => {
  const s = stateWith([["2026-03-01", "skim"]], 10);
  E.setGoal(s, 50, at("2026-03-02"));
  E.logAction(s, "p1", "skim", at("2026-03-02"));
  const r = E.computeStreak(s, at("2026-03-02"));
  assert.equal(r.met["2026-03-01"], true);
  assert.equal(r.todayMet, false);
  assert.equal(r.current, 1);
});

test("month and year boundaries", () => {
  const s = stateWith([["2026-12-30"], ["2026-12-31"], ["2027-01-01"]]);
  assert.equal(E.computeStreak(s, at("2027-01-01")).current, 3);
  assert.equal(E.addDays("2028-02-28", 1), "2028-02-29");
});

test("level curve", () => {
  assert.equal(E.levelInfo(0).level, 1);
  assert.equal(E.levelInfo(99).level, 1);
  assert.equal(E.levelInfo(100).level, 2);
  assert.equal(E.levelInfo(250).level, 3);
  assert.equal(E.levelInfo(449).toNext, 1);
  assert.equal(E.levelInfo(2700).level, 10);
});

test("logging updates paper status", () => {
  const s = E.emptyState();
  E.logAction(s, "x", "skim");
  assert.equal(s.papers.x.status, "reading");
  E.logAction(s, "x", "finish");
  assert.equal(s.papers.x.status, "read");
});

test("badges derive from state", () => {
  const s = stateWith([["2026-03-01", "finish"]]);
  const papers = [{ id: "p1", unit: "Start here", thread: "A" }];
  const b = E.computeBadges(s, papers, E.computeStreak(s, at("2026-03-01")));
  const earned = b.filter((x) => x.earned).map((x) => x.id);
  assert.ok(earned.includes("first-paper"));
  assert.ok(earned.includes("tier-start"));
  assert.ok(!earned.includes("streak-3"));
});

test("path = read-first, then own papers (published before under review), then additions", () => {
  const s = E.emptyState();
  s.custom.push({ id: "c1", t: "Custom" }, { id: "a", t: "Dup of read-first" });
  const path = [{ id: "a", order: 1, tier: "Start here" }, { id: "b", order: 2, tier: "Next" }];
  const own = [
    { id: "u1", status: "under_review" }, { id: "p1", status: "published" }, { id: "b", status: "published" },
  ];
  const all = E.allPathPapers(s, path, own);
  assert.deepEqual(all.map((p) => p.id), ["a", "b", "p1", "u1", "c1"]);
  assert.deepEqual(all.map((p) => p.order), [1, 2, 3, 4, 5]);
  assert.equal(all[2].unit, "Published");
  assert.equal(all[3].unit, E.OWN_UNITS.under_review);
  assert.equal(all[4].unit, "My additions");
});

test("focus timer: XP scales with minutes and is capped", () => {
  const s = E.emptyState();
  const e = E.logAction(s, "p", "timer", at("2026-03-01"), { minutes: 25 });
  assert.equal(e.xp, 20); assert.equal(e.minutes, 25);
  const long = E.logAction(s, "p", "timer", at("2026-03-01"), { minutes: 500 });
  assert.equal(long.minutes, E.TIMER_MAX_MIN); assert.equal(long.xp, E.timerXp(E.TIMER_MAX_MIN));
  assert.equal(E.totalMinutes(s), 25 + E.TIMER_MAX_MIN);
  assert.equal(s.papers.p.status, "reading");
});

test("section checklist toggles XP on and off", () => {
  const s = E.emptyState();
  assert.equal(E.toggleSection(s, "p", "Method", at("2026-03-01")), true);
  assert.equal(E.totalXp(s), 5);
  assert.ok(E.sectionsDone(s, "p").Method);
  assert.equal(E.toggleSection(s, "p", "Method", at("2026-03-01")), false);
  assert.equal(E.totalXp(s), 0);
});

test("weekly counts use Monday-start weeks", () => {
  assert.equal(E.weekStart("2026-11-27"), "2026-11-23"); // Friday -> Monday
  assert.equal(E.weekStart("2026-11-23"), "2026-11-23");
  assert.equal(E.weekStart("2026-11-29"), "2026-11-23"); // Sunday
  const s = E.emptyState();
  E.logAction(s, "a", "finish", at("2026-11-24"));
  E.logAction(s, "b", "finish", at("2026-11-20"));
  assert.equal(E.finishedBetween(s, "2026-11-23", "2026-11-29"), 1);
});

test("shared lists and custom lists are ordered, My additions last", () => {
  const s = E.emptyState();
  s.custom.push({ id: "c1", t: "x" }, { id: "c2", t: "y", list: "Thesis" }, { id: "c3", t: "z", list: "Thesis" });
  const all = E.allPathPapers(s, [{ id: "a", order: 1, tier: "Start here" }], [], [{ id: "s1", list: "Reading group" }]);
  assert.deepEqual(all.map((p) => p.unit), ["Start here", "Reading group", "Thesis", "Thesis", "My additions"]);
  assert.deepEqual(all.map((p) => p.track), ["reading", "shared", "mine", "mine", "mine"]);
});
