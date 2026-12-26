#!/usr/bin/env node
/**
 * Read-only lint script for HoloDocchi Japanese Foundation Textbook JSON data.
 * Checks index/unit consistency, kana readings, quiz integrity, greeting sources,
 * and reports out-of-scope tokens for U1 (strict) and U2-U6 (informational).
 */
import fs from "node:fs";
import path from "node:path";

const baseDir = path.resolve(process.argv[2] || "learn-static/data/textbook");
const indexPath = path.join(baseDir, "index.json");
const unitsDir = path.join(baseDir, "units");

const KANA_READING_RE = /^[\u3040-\u309F\u30A0-\u30FFー・～〜／？！。、…（）\s]+$/;
const HAS_KATAKANA_RE = /[\u30A1-\u30F6]/;
const VALID_ORIGIN_KINDS = new Set(["loan", "shifted", "wasei", "native"]);
const YEAR_DATE_RE = /20\d{2}[\/年]\d{1,2}/;
const MONTH_DAY_RE = /\d{1,2}月\d{1,2}日/;
const FORBIDDEN_GENERIC_STRINGS = ["目標演唱會", "1st Live"];

function loadLocalForbiddenStrings() {
  const localPath = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".forbidden.local.txt");
  if (!fs.existsSync(localPath)) return [];
  return fs
    .readFileSync(localPath, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

const LOCAL_FORBIDDEN_STRINGS = loadLocalForbiddenStrings();

function validateOrigin(ctx, origin) {
  if (!origin || typeof origin !== "object") {
    errors.push(`${ctx}: missing origin object`);
    return;
  }
  if (!VALID_ORIGIN_KINDS.has(origin.kind)) {
    errors.push(`${ctx}: invalid origin.kind=${origin.kind}`);
  }
  if (origin.kind !== "native" && !origin.lang) {
    errors.push(`${ctx}: origin.lang is required when kind=${origin.kind}`);
  }
  const needsNote =
    origin.kind === "shifted" ||
    origin.kind === "wasei" ||
    origin.kind === "native" ||
    (origin.kind === "loan" && origin.lang && origin.lang !== "en");
  if (needsNote && !origin.note) {
    errors.push(`${ctx}: origin.note is required for kind=${origin.kind} lang=${origin.lang || "-"}`);
  }
}

function checkForbiddenStrings(fileLabel, rawText) {
  const withoutUpdatedAt = rawText.replace(/"updated_at"\s*:\s*"[^"]*"/g, "");
  if (YEAR_DATE_RE.test(withoutUpdatedAt)) {
    const m = withoutUpdatedAt.match(YEAR_DATE_RE);
    errors.push(`${fileLabel}: contains specific year/date pattern "${m[0]}"`);
  }
  if (MONTH_DAY_RE.test(withoutUpdatedAt)) {
    const m = withoutUpdatedAt.match(MONTH_DAY_RE);
    errors.push(`${fileLabel}: contains specific month/day pattern "${m[0]}"`);
  }
  for (const pat of FORBIDDEN_GENERIC_STRINGS.concat(LOCAL_FORBIDDEN_STRINGS)) {
    if (withoutUpdatedAt.includes(pat)) {
      errors.push(`${fileLabel}: contains forbidden specific event/date text "${pat}"`);
    }
  }
}

const FUNCTION_WORDS = new Set([
  "は", "が", "の", "を", "に", "で", "から", "まで", "も", "と", "よ", "ね", "か",
  "です", "ですか", "じゃありません", "ではありません", "じゃない", "じゃないよ",
  "だよ", "ですよ", "ます", "ません", "ました", "ませんでした", "あります", "ありません",
  "います", "いません", "ある", "いる", "ない", "ないよ", "そうです", "そう",
  "スバル", "スバルさん", "あやめ", "あやめさん", "ぺこら", "ぺこらさん", "ロボ子さん",
  "フブキ", "フブキさん", "ミオ", "ミオさん", "すいせい", "すいせいさん", "みこ", "トワ",
  "皆さん", "ありがとう", "ありがとうございます", "おはようございます", "こんばんは",
  "それとも", "それな", "あ", "あれ"
]);

const errors = [];
const indexRaw = fs.readFileSync(indexPath, "utf8");
checkForbiddenStrings("index.json", indexRaw);
const indexData = JSON.parse(indexRaw);
const unitsMeta = indexData.units || [];
const globalQuizIds = new Set();
const cumulativeVocab = new Set();

function collectUnitVocab(unit) {
  const words = new Set();
  for (const grp of unit.vocab_groups || []) {
    for (const item of grp.items || []) {
      const raw = String(item.word || "");
      for (const part of raw.split(/[／/・]/)) {
        const cleaned = part.replace(/[～〜（）()]/g, "").trim();
        if (cleaned) words.add(cleaned);
      }
    }
  }
  return words;
}

function checkChunksOutOfScope(unit, allowedSet) {
  const unknown = new Set();
  const checkToken = (txt) => {
    const t = String(txt || "")
      .replace(/[！？。、・…「」『』（）()\s]/g, "")
      .replace(/^\d+/, "");
    if (!t) return;
    if (allowedSet.has(t) || FUNCTION_WORDS.has(t)) return;
    // Strip trailing particles/copulas if attached
    const stripped = t
      .replace(/(ですか|じゃありません|じゃないよ|じゃない|ですよ|だよ|です|まで|から|は|が|の|に|を|で|も|よ|ね|か)$/, "")
      .replace(/^\d+/, "");
    if (!stripped || allowedSet.has(stripped) || FUNCTION_WORDS.has(stripped)) return;
    // Check if made of known pieces (e.g. あと5分, 9時, 台湾の)
    for (const known of allowedSet) {
      if (known.length >= 2 && stripped.includes(known)) {
        const rem = stripped.replace(known, "").replace(/^\d+/, "");
        if (!rem || allowedSet.has(rem) || FUNCTION_WORDS.has(rem)) return;
      }
    }
    unknown.add(txt);
  };

  for (const p of unit.patterns || []) {
    for (const c of p.comparisons || []) {
      for (const ch of c.chunks || []) {
        checkToken(ch.text);
      }
    }
  }
  const dlgs = unit.dialogues || {};
  for (const mode of ["polite", "stream"]) {
    for (const line of (dlgs[mode] && dlgs[mode].lines) || []) {
      for (const ch of line.chunks || []) {
        checkToken(ch.text);
      }
    }
  }
  return [...unknown];
}

for (const meta of unitsMeta) {
  const uid = meta.id;
  const unitPath = path.join(unitsDir, `${uid}.json`);
  if (!fs.existsSync(unitPath)) {
    errors.push(`Missing unit file: ${unitPath}`);
    continue;
  }
  const unitRaw = fs.readFileSync(unitPath, "utf8");
  checkForbiddenStrings(`${uid}.json`, unitRaw);
  const unit = JSON.parse(unitRaw);

  // Count checks
  let vocabCount = 0;
  for (const grp of unit.vocab_groups || []) {
    for (const item of grp.items || []) {
      vocabCount += 1;
      if (item.reading && !KANA_READING_RE.test(item.reading)) {
        errors.push(`${uid}: vocab "${item.word}" reading contains non-kana chars: "${item.reading}"`);
      }
      if (item.pos === "打招呼" && !item.source) {
        errors.push(`${uid}: greeting vocab "${item.word}" missing required 'source' field`);
      }
      const isProperNoun = item.pos === "專有名詞";
      if (!isProperNoun && HAS_KATAKANA_RE.test(String(item.word || ""))) {
        validateOrigin(`${uid}: vocab "${item.word}"`, item.origin);
      } else if (item.origin) {
        validateOrigin(`${uid}: vocab "${item.word}"`, item.origin);
      }
    }
  }

  const patternCount = (unit.patterns || []).length;
  const listeningCount = (unit.listening_phrases || []).length;
  const quizCount = (unit.quiz || []).length;

  if (meta.vocab_count !== vocabCount) {
    errors.push(`${uid}: index vocab_count=${meta.vocab_count} != actual ${vocabCount}`);
  }
  if (meta.pattern_count !== patternCount) {
    errors.push(`${uid}: index pattern_count=${meta.pattern_count} != actual ${patternCount}`);
  }
  if (typeof meta.listening_count === "number" && meta.listening_count !== listeningCount) {
    errors.push(`${uid}: index listening_count=${meta.listening_count} != actual ${listeningCount}`);
  }
  if (meta.quiz_count !== quizCount) {
    errors.push(`${uid}: index quiz_count=${meta.quiz_count} != actual ${quizCount}`);
  }

  for (const [lpIdx, lp] of (unit.listening_phrases || []).entries()) {
    if (lp.reading && !KANA_READING_RE.test(lp.reading)) {
      errors.push(`${uid}: listening_phrases[${lpIdx}] reading has non-kana: "${lp.reading}"`);
    }
  }
  for (const [chIdx, ch] of (unit.live_chat_phrases || []).entries()) {
    if (ch.reading && !KANA_READING_RE.test(ch.reading)) {
      errors.push(`${uid}: live_chat_phrases[${chIdx}] reading has non-kana: "${ch.reading}"`);
    }
  }
  for (const [mcIdx, mc] of (unit.mc_corner || []).entries()) {
    if (mc.reading && !KANA_READING_RE.test(mc.reading)) {
      errors.push(`${uid}: mc_corner[${mcIdx}] reading has non-kana: "${mc.reading}"`);
    }
  }
  for (const sc of unit.scenes || []) {
    for (const [phIdx, ph] of (sc.phrases || []).entries()) {
      if (ph.reading && !KANA_READING_RE.test(ph.reading)) {
        errors.push(`${uid}: scene ${sc.id} phrase[${phIdx}] reading has non-kana: "${ph.reading}"`);
      }
    }
  }

  // Quiz integrity (unit quiz + review items)
  const allQuizzes = [
    ...(unit.quiz || []),
    ...((unit.review && unit.review.items) || [])
  ];
  for (const q of allQuizzes) {
    if (!q.id || globalQuizIds.has(q.id)) {
      errors.push(`${uid}: duplicate or missing quiz id: ${q.id}`);
    }
    globalQuizIds.add(q.id);
    const opts = q.options || [];
    if (typeof q.answer_index !== "number" || q.answer_index < 0 || q.answer_index >= opts.length) {
      errors.push(`${uid}: quiz ${q.id} invalid answer_index=${q.answer_index} (options=${opts.length})`);
    }
  }

  // Reading checks on patterns & dialogues
  for (const p of unit.patterns || []) {
    for (const c of p.comparisons || []) {
      if (c.reading && !KANA_READING_RE.test(c.reading)) {
        errors.push(`${uid}: pattern ${p.id} reading has non-kana: "${c.reading}"`);
      }
    }
  }
  const dlgs = unit.dialogues || {};
  for (const mode of ["polite", "stream"]) {
    for (const line of (dlgs[mode] && dlgs[mode].lines) || []) {
      if (line.reading && !KANA_READING_RE.test(line.reading)) {
        errors.push(`${uid}: dialogue.${mode} reading has non-kana: "${line.reading}"`);
      }
    }
  }

  // Cumulative vocab whitelist report
  const unitVocab = collectUnitVocab(unit);
  for (const w of unitVocab) cumulativeVocab.add(w);

  if (uid === "unit-1" || uid === "unit-2") {
    const out = checkChunksOutOfScope(unit, cumulativeVocab);
    console.log(`[whitelist] ${uid}: ${out.length === 0 ? "0 out-of-scope chunks" : "out-of-scope -> " + out.join(", ")}`);
  }
}

// Validate reference files (kana.json, ime.json, loanwords.json)
const refDir = path.join(baseDir, "reference");
if (fs.existsSync(refDir)) {
  const kanaPath = path.join(refDir, "kana.json");
  if (fs.existsSync(kanaPath)) {
    const raw = fs.readFileSync(kanaPath, "utf8");
    checkForbiddenStrings("reference/kana.json", raw);
    const kana = JSON.parse(raw);
    const expectedCounts = { seion: 46, dakuon: 20, handakuon: 5, youon: 33 };
    for (const [secId, expected] of Object.entries(expectedCounts)) {
      const sec = (kana.sections || []).find((s) => s.id === secId);
      const actual = sec ? (sec.groups || []).reduce((acc, g) => acc + (g.cells || []).length, 0) : 0;
      if (actual !== expected) {
        errors.push(`reference/kana.json: section ${secId} count=${actual} != expected ${expected}`);
      }
    }
  }

  const imePath = path.join(refDir, "ime.json");
  if (fs.existsSync(imePath)) {
    const raw = fs.readFileSync(imePath, "utf8");
    checkForbiddenStrings("reference/ime.json", raw);
    const ime = JSON.parse(raw);
    for (const key of ["platforms", "core_rules", "katakana_combos", "conversion_keys", "punctuation"]) {
      for (const [idx, row] of (ime[key] || []).entries()) {
        if (typeof row.verified !== "boolean") {
          errors.push(`reference/ime.json: ${key}[${idx}] missing boolean 'verified' field`);
        }
      }
    }
  }

  const lwPath = path.join(refDir, "loanwords.json");
  if (fs.existsSync(lwPath)) {
    const raw = fs.readFileSync(lwPath, "utf8");
    checkForbiddenStrings("reference/loanwords.json", raw);
    const lw = JSON.parse(raw);
    for (const item of lw.items || []) {
      validateOrigin(`reference/loanwords.json: "${item.word}"`, item.origin);
    }
  }
}

if (errors.length > 0) {
  for (const err of errors) {
    console.error("ERROR:", err);
  }
  process.exit(1);
}
console.log(`OK: linted ${unitsMeta.length} units in ${baseDir}`);
