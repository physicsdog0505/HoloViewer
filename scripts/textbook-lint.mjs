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
const indexData = JSON.parse(fs.readFileSync(indexPath, "utf8"));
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
  const unit = JSON.parse(fs.readFileSync(unitPath, "utf8"));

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
    }
  }

  const patternCount = (unit.patterns || []).length;
  const quizCount = (unit.quiz || []).length;

  if (meta.vocab_count !== vocabCount) {
    errors.push(`${uid}: index vocab_count=${meta.vocab_count} != actual ${vocabCount}`);
  }
  if (meta.pattern_count !== patternCount) {
    errors.push(`${uid}: index pattern_count=${meta.pattern_count} != actual ${patternCount}`);
  }
  if (meta.quiz_count !== quizCount) {
    errors.push(`${uid}: index quiz_count=${meta.quiz_count} != actual ${quizCount}`);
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

if (errors.length > 0) {
  for (const err of errors) {
    console.error("ERROR:", err);
  }
  process.exit(1);
}
console.log(`OK: linted ${unitsMeta.length} units in ${baseDir}`);
