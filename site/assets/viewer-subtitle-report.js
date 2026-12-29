(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.HoloViewerSubtitleReport = factory(root);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (global) {
  "use strict";

  const HEADER_LINE = "#HD-SUBERR v1";
  const NICKNAME_STORAGE_KEY = "holodocchi_discussion_nickname_v1";
  const DEFAULT_REPORT_NICKNAME = "字幕回報";
  const REPORTS_STORAGE_KEY = "hv_subtitle_reports_v1";
  const MOCK_STORE_SESSION_KEY = "hv_discuss_mock_store_v1";
  const MAX_BODY_CHARS = 500;
  const MAX_NOTE_CHARS = 120;
  const DEDUPE_WINDOW_MS = 24 * 60 * 60 * 1000;
  const COOLDOWN_MS = 10 * 1000;
  const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

  function formatHHMMSS(rawSeconds) {
    const sec = Math.max(0, Math.floor(Number(rawSeconds) || 0));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
  }

  function sanitizeSingleLineField(raw) {
    let text = String(raw ?? "")
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim();
    if (/^#HD-SUBERR/i.test(text)) {
      text = " " + text;
    }
    return text;
  }

  function truncateChars(str, maxChars) {
    const chars = Array.from(String(str || ""));
    if (chars.length <= maxChars) return chars.join("");
    if (maxChars <= 1) return maxChars === 1 ? "…" : "";
    return chars.slice(0, maxChars - 1).join("") + "…";
  }

  function formatCueSeconds(rawVal) {
    if (rawVal === null || rawVal === undefined || rawVal === "") return "";
    const num = Number(rawVal);
    if (!Number.isFinite(num) || num < 0) return "";
    return num.toFixed(1);
  }

  function formatReportBody(input) {
    const videoId = String(input?.videoId || "").trim();
    if (!VIDEO_ID_RE.test(videoId)) {
      throw new Error("影片 ID 無效");
    }
    const sec = Math.max(0, Math.floor(Number(input?.sec) || 0));
    const t = formatHHMMSS(sec);
    const cueId =
      input?.cueId !== undefined && input?.cueId !== null && String(input.cueId).trim() !== ""
        ? sanitizeSingleLineField(input.cueId)
        : "";
    const cueStart = formatCueSeconds(input?.cueStart);
    const cueEnd = formatCueSeconds(input?.cueEnd);
    const artifact = sanitizeSingleLineField(input?.artifact || "");

    let textVal = sanitizeSingleLineField(input?.text || "");
    let noteVal = truncateChars(sanitizeSingleLineField(input?.note || ""), MAX_NOTE_CHARS);
    if (/^#HD-SUBERR/i.test(noteVal)) noteVal = " " + noteVal;

    const buildBody = (txt, nt) =>
      [
        HEADER_LINE,
        `video_id=${videoId}`,
        `t=${t}`,
        `sec=${sec}`,
        `cue_id=${cueId}`,
        `cue_start=${cueStart}`,
        `cue_end=${cueEnd}`,
        `artifact=${artifact}`,
        `text=${txt}`,
        `note=${nt}`,
      ].join("\n");

    let body = buildBody(textVal, noteVal);
    if (body.length > MAX_BODY_CHARS) {
      const baseWithoutText = buildBody("", noteVal).length;
      const allowTextLen = Math.max(0, MAX_BODY_CHARS - baseWithoutText);
      textVal = allowTextLen > 0 ? truncateChars(textVal, allowTextLen) : "";
      // Re-verify UTF-16 length <= 500 in case of surrogate pairs
      while (textVal.length > 0 && buildBody(textVal, noteVal).length > MAX_BODY_CHARS) {
        const arr = Array.from(textVal.replace(/…$/u, ""));
        arr.pop();
        textVal = arr.length > 0 ? arr.join("") + "…" : "";
      }
      body = buildBody(textVal, noteVal);
    }

    if (body.length > MAX_BODY_CHARS) {
      const baseWithoutNote = buildBody(textVal, "").length;
      const allowNoteLen = Math.max(0, MAX_BODY_CHARS - baseWithoutNote);
      noteVal = allowNoteLen > 0 ? truncateChars(noteVal, allowNoteLen) : "";
      while (noteVal.length > 0 && buildBody(textVal, noteVal).length > MAX_BODY_CHARS) {
        const arr = Array.from(noteVal.replace(/…$/u, ""));
        arr.pop();
        noteVal = arr.length > 0 ? arr.join("") + "…" : "";
      }
      body = buildBody(textVal, noteVal);
    }

    return body;
  }

  function parseReportBody(rawBody) {
    const text = String(rawBody || "");
    const lines = text.split(/\r?\n/);
    if (!lines.length || lines[0].trim() !== HEADER_LINE) return null;
    const fields = {};
    const knownKeys = new Set([
      "video_id",
      "t",
      "sec",
      "cue_id",
      "cue_start",
      "cue_end",
      "artifact",
      "text",
      "note",
    ]);
    for (let i = 1; i < lines.length; i += 1) {
      const line = lines[i];
      const eq = line.indexOf("=");
      if (eq <= 0) continue;
      const k = line.slice(0, eq).trim();
      if (!knownKeys.has(k)) continue;
      fields[k] = line.slice(eq + 1);
    }
    if (!VIDEO_ID_RE.test(String(fields.video_id || ""))) return null;
    const secNum = Number(fields.sec);
    return {
      video_id: String(fields.video_id),
      t: String(fields.t || formatHHMMSS(secNum)),
      sec: Number.isFinite(secNum) && secNum >= 0 ? Math.floor(secNum) : 0,
      cue_id: String(fields.cue_id || ""),
      cue_start: String(fields.cue_start || ""),
      cue_end: String(fields.cue_end || ""),
      artifact: String(fields.artifact || ""),
      text: String(fields.text || ""),
      note: String(fields.note || ""),
    };
  }

  function generateIdempotencyKey() {
    if (global.crypto && typeof global.crypto.randomUUID === "function") {
      return "suberr-" + global.crypto.randomUUID();
    }
    return "suberr-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
  }

  function resolveReporterNickname(storage = global.localStorage) {
    try {
      const saved = String(storage?.getItem(NICKNAME_STORAGE_KEY) || "").trim();
      if (
        saved.length >= 1 &&
        saved.length <= 24 &&
        !saved.includes("站方") &&
        !/admin/i.test(saved)
      ) {
        return saved;
      }
    } catch {
      // ignore
    }
    return DEFAULT_REPORT_NICKNAME;
  }

  function makeDedupeKey(videoId, cueId, sec) {
    const cleanCue = String(cueId ?? "").trim();
    return cleanCue ? `${videoId}|cue:${cleanCue}` : `${videoId}|sec:${Math.floor(Number(sec) || 0)}`;
  }

  function readReportHistory(storage = global.localStorage, nowMs = Date.now()) {
    try {
      const raw = storage?.getItem(REPORTS_STORAGE_KEY);
      if (!raw) return { lastSentAt: 0, entries: {} };
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return { lastSentAt: 0, entries: {} };
      const entries = {};
      const rawEntries = parsed.entries && typeof parsed.entries === "object" ? parsed.entries : {};
      for (const [k, ts] of Object.entries(rawEntries)) {
        const num = Number(ts);
        if (Number.isFinite(num) && nowMs - num < DEDUPE_WINDOW_MS) {
          entries[k] = num;
        }
      }
      return {
        lastSentAt: Number.isFinite(Number(parsed.lastSentAt)) ? Number(parsed.lastSentAt) : 0,
        entries,
      };
    } catch {
      return { lastSentAt: 0, entries: {} };
    }
  }

  function recordSuccessfulReport(videoId, cueId, sec, storage = global.localStorage, nowMs = Date.now()) {
    try {
      if (!storage) return;
      const hist = readReportHistory(storage, nowMs);
      const key = makeDedupeKey(videoId, cueId, sec);
      hist.entries[key] = nowMs;
      hist.lastSentAt = nowMs;
      storage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(hist));
    } catch {
      // ignore
    }
  }

  function hasRecentDuplicate(videoId, cueId, sec, storage = global.localStorage, nowMs = Date.now()) {
    const hist = readReportHistory(storage, nowMs);
    const key = makeDedupeKey(videoId, cueId, sec);
    const ts = Number(hist.entries[key] || 0);
    return ts > 0 && nowMs - ts < DEDUPE_WINDOW_MS;
  }

  function remainingCooldownSec(storage = global.localStorage, nowMs = Date.now()) {
    const hist = readReportHistory(storage, nowMs);
    if (!hist.lastSentAt) return 0;
    const diff = COOLDOWN_MS - (nowMs - hist.lastSentAt);
    return diff > 0 ? Math.ceil(diff / 1000) : 0;
  }

  function mapDiscussionError(errorCode, status, retryAfterSec) {
    switch (errorCode) {
      case "reserved_official_nickname":
        return "暱稱包含站方保留字，已改用預設暱稱，請再按一次送出。";
      case "rate_limited_cooldown":
        return `發言過於頻繁，請稍候 ${retryAfterSec || 5} 秒再試（補充說明已保留）。`;
      case "rate_limited_10m":
      case "rate_limited_1h":
        return "已達短時間回報上限，請稍後再試（補充說明已保留）。";
      case "duplicate_message_recent":
        return "近期已有相同內容的翻譯回報，請稍後再試或補充說明。";
      case "daily_budget_exceeded":
      case "discussion_write_disabled":
        return "討論區目前暫時為唯讀模式，暫無法送出回報（補充說明已保留）。";
      case "discussion_disabled":
        return "討論／問題回報功能目前暫停開放。";
      case "payload_too_large":
      case "invalid_body_length":
        return "回報內容長度超過限制，請精簡補充說明後再試。";
      case "origin_not_allowed":
        return "來源網域驗證失敗，請從 holodocchi.com 開啟頁面。";
      default:
        if (status === 429) return "送出過於頻繁，請稍後再試（補充說明已保留）。";
        if (status >= 500) return "討論服務暫時無法使用，請稍後再試（補充說明已保留）。";
        return "送出失敗，請檢查網路連線後再試（補充說明已保留）。";
    }
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function createController(deps) {
    const trayEl =
      deps.trayEl ||
      (typeof document !== "undefined" ? document.getElementById("viewerSubtitleReportTray") : null);
    const storage = deps.storage !== undefined ? deps.storage : global.localStorage;
    const fetchImpl = deps.fetchImpl || (typeof global.fetch === "function" ? global.fetch.bind(global) : null);

    let snapshot = null;
    let activeIdempotencyKey = "";
    let isSubmitting = false;
    let awaitingDuplicateConfirm = false;

    const bootIsLocal =
      Boolean(
        global.location &&
          (global.location.hostname === "127.0.0.1" || global.location.hostname === "localhost")
      );
    const bootSearchParams = new URLSearchParams(global.location?.search || "");
    const bootUseMock = Boolean(bootIsLocal && bootSearchParams.get("mock") === "1");
    const bootSimError = bootIsLocal ? String(bootSearchParams.get("mock_discuss_error") || "") : "";

    function getDiscussionConfig() {
      const cfg = (global.HOLOVIEWER_CONFIG && global.HOLOVIEWER_CONFIG.discussion) || {};
      const isLocal =
        bootIsLocal ||
        Boolean(
          global.location &&
            (global.location.hostname === "127.0.0.1" || global.location.hostname === "localhost")
        );
      const sp = new URLSearchParams(global.location?.search || "");
      const useMock = Boolean(bootUseMock || (isLocal && sp.get("mock") === "1"));
      const simError = isLocal ? String(sp.get("mock_discuss_error") || bootSimError || "") : "";
      return {
        enabled: cfg.enabled !== false,
        apiBase: String(cfg.apiBase || "").replace(/\/$/, ""),
        messagesPath: cfg.messagesPath || "/api/discussion/v1/messages",
        useMock,
        simError,
      };
    }

    async function postToDiscussion(payload, idempotencyKey, dcfg) {
      if (dcfg.useMock) {
        if (dcfg.simError) {
          return {
            ok: false,
            status: dcfg.simError.startsWith("rate_limited") ? 429 : 403,
            data: { ok: false, error: dcfg.simError, retry_after_sec: 8 },
          };
        }
        let store = [];
        try {
          store = JSON.parse(global.sessionStorage?.getItem(MOCK_STORE_SESSION_KEY) || "[]");
          if (!Array.isArray(store)) store = [];
        } catch {
          store = [];
        }
        const existing = store.find((m) => m.idempotency_key === idempotencyKey);
        if (existing) {
          return { ok: true, status: 200, data: { ok: true, idempotent_replay: true, message: existing } };
        }
        const nextId = store.reduce((mx, m) => Math.max(mx, Number(m?.id || 0)), 100) + 1;
        const created = {
          id: nextId,
          nickname: payload.nickname,
          push_type: "推",
          body: payload.body,
          created_at: new Date().toISOString(),
          is_official: false,
          role: "user",
          idempotency_key: idempotencyKey,
        };
        store.push(created);
        try {
          global.sessionStorage?.setItem(MOCK_STORE_SESSION_KEY, JSON.stringify(store));
        } catch {
          // ignore
        }
        return { ok: true, status: 201, data: { ok: true, idempotent_replay: false, message: created } };
      }

      if (!fetchImpl || !dcfg.apiBase) {
        return { ok: false, status: 0, data: { ok: false, error: "discussion_disabled" } };
      }

      const res = await fetchImpl(dcfg.apiBase + dcfg.messagesPath, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(payload),
      });
      let data = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      return { ok: res.ok, status: res.status, data };
    }

    function closeReportBox() {
      snapshot = null;
      activeIdempotencyKey = "";
      isSubmitting = false;
      awaitingDuplicateConfirm = false;
      if (trayEl) {
        trayEl.hidden = true;
        trayEl.replaceChildren();
      }
      if (typeof deps.onTrayVisibilityChange === "function") {
        deps.onTrayVisibilityChange();
      }
    }

    function openFromCurrentPlayback() {
      if (typeof deps.isHolodocchiAiMode === "function" && !deps.isHolodocchiAiMode()) {
        return false;
      }
      const snap = typeof deps.capturePlaybackSnapshot === "function" ? deps.capturePlaybackSnapshot() : null;
      if (!snap || !VIDEO_ID_RE.test(String(snap.videoId || ""))) {
        return false;
      }

      // Close desktop <details> dropdown if open so nothing overlaps the player
      if (typeof deps.closeSubtitleDropdown === "function") {
        deps.closeSubtitleDropdown();
      }

      const sec = Math.max(0, Math.floor(Number(snap.sec) || 0));
      snapshot = {
        videoId: String(snap.videoId),
        sec,
        t: formatHHMMSS(sec),
        cueId: snap.cue?.id !== undefined && snap.cue?.id !== null ? String(snap.cue.id) : "",
        cueStart: snap.cue?.start,
        cueEnd: snap.cue?.end,
        text: String(snap.cue?.translation || "").trim(),
        artifact: String(snap.artifact || ""),
      };
      activeIdempotencyKey = generateIdempotencyKey();
      isSubmitting = false;
      awaitingDuplicateConfirm = false;
      renderBox();
      return true;
    }

    function renderBox() {
      if (!trayEl || !snapshot) return;
      trayEl.hidden = false;
      trayEl.replaceChildren();
      if (typeof deps.onTrayVisibilityChange === "function") {
        deps.onTrayVisibilityChange();
      }

      const dcfg = getDiscussionConfig();
      const wrap = el("div", "viewer-suberr-box");

      const head = el("div", "viewer-suberr-head");
      head.appendChild(el("strong", "viewer-suberr-title", "回報 AI 翻譯有誤"));
      const closeBtn = el("button", "viewer-suberr-close", "×");
      closeBtn.type = "button";
      closeBtn.setAttribute("aria-label", "關閉回報框");
      closeBtn.addEventListener("click", closeReportBox);
      head.appendChild(closeBtn);
      wrap.appendChild(head);

      const previewLine = el("div", "viewer-suberr-preview");
      const cueDisplay = snapshot.text ? snapshot.text : "（當下無字幕）";
      previewLine.textContent = `將回報：影片 ${snapshot.videoId}｜時間 ${snapshot.t}｜字幕：${cueDisplay}`;
      wrap.appendChild(previewLine);

      const formRow = el("div", "viewer-suberr-form");
      const noteInput = document.createElement("input");
      noteInput.type = "text";
      noteInput.id = "viewerSuberrNoteInput";
      noteInput.className = "viewer-suberr-note";
      noteInput.maxLength = MAX_NOTE_CHARS;
      noteInput.placeholder = "補充說明（選填，最多 120 字，例如：人名翻錯、漏譯、時間軸偏移）";
      noteInput.setAttribute("aria-label", "補充說明（選填，最多 120 字）");

      const actions = el("div", "viewer-suberr-actions");
      const submitBtn = el("button", "viewer-suberr-submit", "送出回報");
      submitBtn.type = "button";
      const cancelBtn = el("button", "viewer-suberr-cancel", "取消");
      cancelBtn.type = "button";
      cancelBtn.addEventListener("click", closeReportBox);

      const statusRow = el("div", "viewer-suberr-status");
      statusRow.setAttribute("role", "status");
      statusRow.setAttribute("aria-live", "polite");

      if (!dcfg.enabled || (!dcfg.useMock && !dcfg.apiBase)) {
        submitBtn.disabled = true;
        statusRow.classList.add("is-error");
        statusRow.textContent = "討論／問題回報功能目前暫停開放或為唯讀狀態，暫無法送出回報。";
      }

      const doSubmit = async (bypassDuplicateWarn = false) => {
        if (isSubmitting || !snapshot) return;
        const dcfgNow = getDiscussionConfig();
        if (!dcfgNow.enabled || (!dcfgNow.useMock && !dcfgNow.apiBase)) {
          statusRow.classList.add("is-error");
          statusRow.textContent = "討論區目前停用中，無法送出回報。";
          return;
        }

        const waitSec = remainingCooldownSec(storage);
        if (waitSec > 0) {
          statusRow.classList.remove("is-ok");
          statusRow.classList.add("is-error");
          statusRow.textContent = `兩次回報需間隔 10 秒，請稍候 ${waitSec} 秒再按送出（補充說明已保留）。`;
          return;
        }

        if (
          !bypassDuplicateWarn &&
          !awaitingDuplicateConfirm &&
          hasRecentDuplicate(snapshot.videoId, snapshot.cueId, snapshot.sec, storage)
        ) {
          awaitingDuplicateConfirm = true;
          statusRow.classList.remove("is-ok");
          statusRow.classList.add("is-warn");
          statusRow.replaceChildren();
          statusRow.appendChild(el("span", "", "這句你已經回報過了，是否仍要再次送出？"));
          const confirmDupBtn = el("button", "viewer-suberr-dup-confirm", "仍要送出");
          confirmDupBtn.type = "button";
          confirmDupBtn.addEventListener("click", () => void doSubmit(true));
          statusRow.appendChild(confirmDupBtn);
          return;
        }

        awaitingDuplicateConfirm = false;
        isSubmitting = true;
        submitBtn.disabled = true;
        submitBtn.textContent = "送出中…";
        statusRow.className = "viewer-suberr-status";
        statusRow.textContent = "正在送出回報…";

        const body = formatReportBody({
          videoId: snapshot.videoId,
          sec: snapshot.sec,
          cueId: snapshot.cueId,
          cueStart: snapshot.cueStart,
          cueEnd: snapshot.cueEnd,
          artifact: snapshot.artifact,
          text: snapshot.text,
          note: noteInput.value,
        });

        let nickname = resolveReporterNickname(storage);
        const payload = {
          nickname,
          push_type: "推",
          body,
          idempotency_key: activeIdempotencyKey,
        };

        try {
          const result = await postToDiscussion(payload, activeIdempotencyKey, dcfgNow);
          if (result.ok && result.data && result.data.ok) {
            recordSuccessfulReport(snapshot.videoId, snapshot.cueId, snapshot.sec, storage);
            if (!dcfgNow.useMock && typeof global.fetch === "function") {
              global
                .fetch("/api/user/subtitle-report", {
                  method: "POST",
                  keepalive: true,
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({
                    video_id: snapshot.videoId,
                    sec: Math.max(0, Math.floor(Number(snapshot.sec) || 0)),
                    cue_id:
                      snapshot.cueId !== undefined && snapshot.cueId !== null
                        ? String(snapshot.cueId).trim()
                        : "",
                    cue_start: formatCueSeconds(snapshot.cueStart),
                    cue_end: formatCueSeconds(snapshot.cueEnd),
                    artifact: sanitizeSingleLineField(snapshot.artifact || ""),
                    text: truncateChars(sanitizeSingleLineField(snapshot.text || ""), 220),
                    note: truncateChars(sanitizeSingleLineField(noteInput.value || ""), MAX_NOTE_CHARS),
                  }),
                })
                .catch(() => {});
            }
            statusRow.className = "viewer-suberr-status is-ok";
            statusRow.replaceChildren();
            statusRow.appendChild(el("span", "", "已送出翻譯回報，謝謝！ "));
            const discussLink = el("a", "viewer-suberr-discuss-link", "到討論區查看 →");
            discussLink.href = dcfgNow.useMock ? "/discuss/?mock=1" : "/discuss/";
            discussLink.target = "_blank";
            discussLink.rel = "noopener noreferrer";
            statusRow.appendChild(discussLink);
            submitBtn.textContent = "已送出";
            submitBtn.disabled = true;
            noteInput.disabled = true;
            cancelBtn.textContent = "關閉";
            return;
          }

          const errCode = result.data && result.data.error;
          const retrySec = result.data && result.data.retry_after_sec;
          if (errCode === "reserved_official_nickname") {
            try {
              storage?.removeItem(NICKNAME_STORAGE_KEY);
            } catch {
              // ignore
            }
          }
          if (result.status >= 400 && result.status < 500 && result.status !== 429) {
            activeIdempotencyKey = generateIdempotencyKey();
          }
          statusRow.className = "viewer-suberr-status is-error";
          statusRow.textContent = mapDiscussionError(errCode, result.status, retrySec);
          submitBtn.disabled = false;
          submitBtn.textContent = "送出回報";
        } catch {
          statusRow.className = "viewer-suberr-status is-error";
          statusRow.textContent = "連線失敗，補充說明已保留，請稍後再試。";
          submitBtn.disabled = false;
          submitBtn.textContent = "送出回報";
        } finally {
          isSubmitting = false;
        }
      };

      submitBtn.addEventListener("click", () => void doSubmit(false));
      noteInput.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" && !ev.isComposing) {
          ev.preventDefault();
          void doSubmit(false);
        } else if (ev.key === "Escape") {
          ev.preventDefault();
          closeReportBox();
        }
      });

      actions.append(submitBtn, cancelBtn);
      formRow.append(noteInput, actions);
      wrap.append(formRow, statusRow);
      trayEl.appendChild(wrap);
      noteInput.focus();
    }

    return {
      openFromCurrentPlayback,
      closeReportBox,
      isOpen: () => Boolean(snapshot && trayEl && !trayEl.hidden),
      getSnapshot: () => (snapshot ? { ...snapshot } : null),
    };
  }

  return {
    HEADER_LINE,
    REPORTS_STORAGE_KEY,
    MOCK_STORE_SESSION_KEY,
    MAX_BODY_CHARS,
    MAX_NOTE_CHARS,
    formatHHMMSS,
    sanitizeSingleLineField,
    formatReportBody,
    parseReportBody,
    makeDedupeKey,
    hasRecentDuplicate,
    remainingCooldownSec,
    recordSuccessfulReport,
    createController,
  };
});
