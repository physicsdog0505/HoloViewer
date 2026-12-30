// Run from repo root with Node. No network, browser or storage required.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");
const base = process.argv[2] || "6263bb0724011345d079992655e2745f8783722a";
const { terms } = require("../site/data/glossary/terms.v1.json");
const units = Array.from({ length: 16 }, (_, i) => ({
  id: "u" + i, week: 1 + (i >> 1), title: "Lesson " + i, level: "N5",
  grammar_focus: ["です", "ます"], featured_members: ["Sora"], can_do: "聽力"
}));
function source(name, old) {
  const path = "site/assets/" + name + ".js";
  return old ? execFileSync("git", ["show", base + ":" + path], { encoding: "utf8" })
    : fs.readFileSync(path, "utf8");
}
function core(name, old) {
  const ctx = {};
  vm.runInNewContext(source(name + "-core", old), ctx);
  return ctx.HoloGlossaryCore || ctx.HoloTextbookCore;
}

function bench(name, list, method, queries, filters) {
  const memberMap = new Map([["01_tokino_sora", { fan_name: "SkyFans" }]]);
  const runs = [true, false].map(old => {
    const filter = core(name, old)[method];
    const searchTextCache = new WeakMap();
    const inputs = queries.map(query => ({ query, memberMap, searchTextCache }));
    for (const opts of inputs) {
      for (const extra of filters) {
        assert.deepEqual(filter(list, { ...opts, ...extra }),
          filter(list, { ...opts, ...extra, searchTextCache: null }));
      }
    }
    return () => inputs.map(opts => filter(list, opts));
  });
  assert.deepEqual(runs[0](), runs[1]());
  const samples = [[], []];
  for (let n = 0; n < 11; n++) {
    for (const i of [n % 2, 1 - n % 2]) {
      const start = performance.now();
      for (let k = 0; k < 100; k++) runs[i]();
      if (n >= 2) samples[i].push(performance.now() - start);
    }
  }
  console.log(name, "warm filter median ms per 100 sequences", samples.map(a => a.sort((x,y) => x-y)[4]));
}
bench("glossary", terms, "filterTerms", ["こ", "こん", "ＫＯＮ", "そらとも", "skyfans", "午安", "zzzzz"],
  [{}, { category: "greeting" }, { memberKey: "general" }, { memberKey: "01_tokino_sora" }, { includeUnreviewed: true }]);
bench("textbook", units, "filterUnits", ["L", "Le", "Lesson 1", "です", "SORA", "聽力", "zzzzz"],
  [{}, { week: 2 }, { level: "N4" }]);

// Exercise the real render functions with a small DOM double, excluding page boot.
function page(name, old, exports) {
  let created = 0;
  const ids = {};
  function node(tag) {
    created++;
    const children = [];
    return {
      tag, children, dataset: {}, textContent: "", className: "",
      classList: { toggle(key, active) { this[key] = active; } },
      setAttribute() {}, addEventListener(event, fn) { this[event] = fn; },
      get firstChild() { return children[0]; },
      removeChild(c) { children.splice(children.indexOf(c), 1); },
      appendChild(c) {
        if (c.tag === "fragment") children.push(...c.children.splice(0));
        else children.push(c);
      },
      insertBefore(c) { ids[c.id] = c; children.unshift(c); },
      querySelector(sel) { return children.find(c => "." + c.className === sel); }
    };
  }
  const document = {
    createElement: node, createDocumentFragment: () => node("fragment"),
    getElementById: id => id === "learnLessonGlossaryStrip" ? ids[id] : (ids[id] ||= node("div")),
    querySelectorAll: () => []
  };
  const window = { HoloGlossaryCore: core("glossary", old), HoloTextbookCore: core("textbook", old), location: {} };
  const src = source(name, old).split(/  (?:async )?function init\(\)/)[0];
  vm.runInNewContext(src + "window.test = {state," + exports + "}; })();", { document, window, URLSearchParams });
  return { ...window.test, window, ids, count: () => created };
}
const plainText = n => n.textContent + n.children.map(plainText).join("");
for (const old of [true, false]) {
  const g = page("glossary", old, "renderGrid, els");
  g.state.terms = terms.filter(t => t.reviewed);
  g.renderGrid();
  const first = g.els.grid.firstChild;
  const start = g.count();
  for (const query of ["こ", "こん", "zzzzz", ""]) {
    g.state.query = query;
    g.renderGrid();
  }
  console.log(old ? "base" : "candidate", "glossary nodes incl fragments after first render", g.count() - start);
  if (!old) {
    assert.equal(g.els.grid.firstChild, first);
    for (const active of [true, false]) {
      g.state.activeTermId = active ? g.state.terms[0].term_id : "";
      g.renderGrid();
      assert.equal(first.classList["is-highlighted"], active);
    }
  }
  const t = page("textbook", old, "renderCatalog, els, saveProgress, renderListeningPhrasesSection");
  t.state.indexData = { units };
  t.renderCatalog();
  t.state.query = "Lesson";
  t.renderCatalog();
  const grid = t.els.catalogGrid;
  const second = grid.children[1];
  t.saveProgress("u0", { completed: true, correct: 3, total: 4 });
  t.renderCatalog();
  assert.match(plainText(grid.firstChild), /3\/4/);
  if (!old) assert.equal(grid.children[1], second);
  const sec = t.renderListeningPhrasesSection({ listening_phrases: ["A","B","A",""].map(category => ({ category, ja: "はい" })) });
  const cats = sec.querySelector(".tb-lp-cats");
  assert.deepEqual(cats.children.map(plainText), ["全部情境 (4)", "A (2)", "B (1)"]);
  cats.children[1].click();
  assert.equal(sec.querySelector(".tb-lp-grid").children.length, 2);
}
const l = page("learn-glossary-bridge", false, "renderLessonStrip");
Object.assign(l.state, { loaded: true, terms: terms.filter(t => t.reviewed) });
l.state.matcherIndex = l.window.HoloGlossaryCore.buildMatcherIndex(l.state.terms);
l.window.location.search = "?lesson=sora-year-end-fatigue";
l.renderLessonStrip();
const box = l.ids.learnLessonGlossaryStrip;
assert.match(plainText(box), /こんそめ/);
const before = l.count();
l.renderLessonStrip();
assert.equal(l.count(), before);
l.window.location.search = "?lesson=unknown";
l.renderLessonStrip();
assert.equal(box.hidden, true);
l.ids.lessonSubtitlePanel.textContent = "こんそめ";
l.renderLessonStrip();
assert.equal(box.hidden, false);
delete l.ids.learnLessonGlossaryStrip;
l.renderLessonStrip();
assert.ok(l.ids.learnLessonGlossaryStrip);
console.log("Phase 12 checks passed");
