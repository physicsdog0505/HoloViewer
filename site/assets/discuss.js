(function () {
  "use strict";

  var NICKNAME_STORAGE_KEY = "holodocchi_discussion_nickname_v1";
  var DEFAULT_PUSH_TYPE = "推";
  var DEFAULT_POLL_MS = 15000;
  var MAX_BACKOFF_MS = 120000;
  var DEFAULT_PAGE_SIZE = 50;

  var cfg = (window.HOLOVIEWER_CONFIG && window.HOLOVIEWER_CONFIG.discussion) || {};
  var urlParams = new URLSearchParams(window.location.search);
  var isLocalHost =
    window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost";
  var useMock = isLocalHost && urlParams.get("mock") === "1";

  var apiBase = String(cfg.apiBase || "").replace(/\/$/, "");
  if (isLocalHost && urlParams.get("apiBase")) {
    var override = urlParams.get("apiBase").trim().replace(/\/$/, "");
    if (/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(override)) {
      apiBase = override;
    }
  }
  var messagesPath = cfg.messagesPath || "/api/discussion/v1/messages";
  var basePollMs = Number(cfg.pollIntervalMs) > 0 ? Number(cfg.pollIntervalMs) : DEFAULT_POLL_MS;
  var pageSize = Number(cfg.pageSize) > 0 ? Number(cfg.pageSize) : DEFAULT_PAGE_SIZE;
  var featureEnabled = cfg.enabled !== false;

  var listEl = document.getElementById("discussList");
  var emptyEl = document.getElementById("discussEmpty");
  var bannerEl = document.getElementById("discussBanner");
  var olderBarEl = document.getElementById("discussOlderBar");
  var loadOlderBtn = document.getElementById("discussLoadOlder");
  var jumpLatestBtn = document.getElementById("discussJumpLatest");
  var refreshBtn = document.getElementById("discussRefresh");
  var nickInput = document.getElementById("discussNickname");
  var bodyInput = document.getElementById("discussBody");
  var submitBtn = document.getElementById("discussSubmit");
  var formStatusEl = document.getElementById("discussFormStatus");
  var mobileNavBtn = document.getElementById("mobileNavButton");
  var mobileNavEl = document.getElementById("mobileNav");

  var messagesById = new Map();
  var messageRows = new Map();
  var orderedIds = [];
  var hasMoreBefore = false;
  var nextBeforeId = null;
  var latestKnownId = null;
  var isSubmitting = false;
  var isLoadingOlder = false;
  var writeEnabled = true;
  var pollTimer = null;
  var pollFailures = 0;
  var pendingIdempotencyKey = generateIdempotencyKey();

  function generateIdempotencyKey() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return "web-" + window.crypto.randomUUID();
    }
    return "web-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
  }

  function readSavedNickname() {
    try {
      return window.localStorage.getItem(NICKNAME_STORAGE_KEY) || "";
    } catch (_e) {
      return "";
    }
  }

  function saveNickname(nick) {
    try {
      window.localStorage.setItem(NICKNAME_STORAGE_KEY, nick);
    } catch (_e) {
    }
  }

  var taiwanFormatter;
  function formatTaiwanTime(isoStr) {
    try {
      var d = new Date(isoStr);
      if (Number.isNaN(d.getTime())) return "";
      var parts = (taiwanFormatter || (taiwanFormatter = new Intl.DateTimeFormat("zh-TW", {
        timeZone: "Asia/Taipei",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }))).formatToParts(d);
      var map = {};
      for (var i = 0; i < parts.length; i += 1) {
        map[parts[i].type] = parts[i].value;
      }
      return (map.month || "00") + "/" + (map.day || "00") + " " + (map.hour || "00") + ":" + (map.minute || "00");
    } catch (_e) {
      return "";
    }
  }

  function setBanner(msg) {
    if (!bannerEl) return;
    if (!msg) {
      bannerEl.textContent = "";
      bannerEl.hidden = true;
    } else {
      bannerEl.textContent = msg;
      bannerEl.hidden = false;
    }
  }

  function setFormStatus(msg, kind) {
    if (!formStatusEl) return;
    formStatusEl.textContent = msg || "";
    formStatusEl.classList.remove("is-error", "is-ok");
    if (kind === "error") formStatusEl.classList.add("is-error");
    if (kind === "ok") formStatusEl.classList.add("is-ok");
  }

  function mapErrorMessage(errorCode, status, retryAfterSec) {
    switch (errorCode) {
      case "reserved_official_nickname":
        return "此暱稱保留給站方使用，請更換其他暱稱。";
      case "invalid_nickname_length":
      case "nickname_required":
        return "請輸入 1 到 24 字以內的暱稱。";
      case "invalid_body_length":
      case "body_required":
        return "請輸入 1 到 500 字以內的內容。";
      case "rate_limited_cooldown":
        return "發言過於頻繁，請稍候 " + (retryAfterSec || 5) + " 秒再試。";
      case "rate_limited_10m":
      case "rate_limited_1h":
        return "已達短時間發言上限，請稍後再試（草稿已保留）。";
      case "duplicate_message_recent":
        return "剛剛已送出相同內容，請稍後再試或修改文字。";
      case "daily_budget_exceeded":
      case "discussion_write_disabled":
        return "討論串目前暫時改為唯讀模式，請稍後再試（草稿已保留）。";
      case "discussion_disabled":
        return "討論／問題回報功能目前暫停開放。";
      case "payload_too_large":
        return "送出內容過長，請精簡後再試。";
      case "origin_not_allowed":
        return "來源網域驗證失敗，請從 holodocchi.com 開啟頁面。";
      default:
        if (status === 429) return "請求過於頻繁，請稍後再試（草稿已保留）。";
        if (status >= 500) return "討論服務暫時無法使用，請稍後再試（草稿已保留）。";
        return "送出失敗，請檢查連線後再試（草稿已保留）。";
    }
  }

  function parseSubtitleReportCard(rawBody) {
    var text = String(rawBody || "");
    var lines = text.split(/\r?\n/);
    if (!lines.length || lines[0].trim() !== "#HD-SUBERR v1") return null;
    var map = {};
    for (var i = 1; i < lines.length; i += 1) {
      var eq = lines[i].indexOf("=");
      if (eq <= 0) continue;
      var k = lines[i].slice(0, eq).trim();
      map[k] = lines[i].slice(eq + 1);
    }
    if (!/^[A-Za-z0-9_-]{11}$/.test(String(map.video_id || ""))) return null;
    return map;
  }

  function buildSubtitleReportCardNode(parsed) {
    var card = document.createElement("span");
    card.className = "discuss-suberr-card";

    var head = document.createElement("span");
    head.className = "discuss-suberr-head";

    var badge = document.createElement("span");
    badge.className = "discuss-suberr-badge";
    badge.textContent = "翻譯回報";
    head.appendChild(badge);

    var vidLink = document.createElement("a");
    vidLink.className = "discuss-suberr-link";
    var secNum = Math.max(0, Math.floor(Number(parsed.sec) || 0));
    vidLink.href =
      "/viewer/?stream=" +
      encodeURIComponent(parsed.video_id) +
      "&ptt=video" +
      (secNum > 0 ? "&t=" + String(secNum) : "");
    vidLink.textContent = "影片 " + parsed.video_id + " · " + (parsed.t || "00:00:00");
    head.appendChild(vidLink);
    card.appendChild(head);

    var subLine = document.createElement("span");
    subLine.className = "discuss-suberr-line";
    subLine.textContent = "字幕：" + (parsed.text ? parsed.text : "（當下無字幕）");
    card.appendChild(subLine);

    if (parsed.note) {
      var noteLine = document.createElement("span");
      noteLine.className = "discuss-suberr-note";
      noteLine.textContent = "備註：" + parsed.note;
      card.appendChild(noteLine);
    }
    return card;
  }

  function createPushNode(msg) {
    var row = document.createElement("article");
    row.className = "discuss-push" + (msg.is_official ? " is-official" : "");
    row.dataset.messageId = String(msg.id);

    var mainEl = document.createElement("div");
    mainEl.className = "discuss-push-main";

    var prefixEl = document.createElement("div");
    prefixEl.className = "discuss-push-prefix";

    if (msg.is_official) {
      var badgeEl = document.createElement("span");
      badgeEl.className = "discuss-official-badge";
      badgeEl.textContent = "站方";
      prefixEl.appendChild(badgeEl);
    }

    var nickEl = document.createElement("span");
    nickEl.className = "discuss-push-nick";
    nickEl.textContent = msg.nickname || "";
    prefixEl.appendChild(nickEl);

    var sepEl = document.createElement("span");
    sepEl.className = "discuss-push-sep";
    sepEl.textContent = ":";
    prefixEl.appendChild(sepEl);

    mainEl.appendChild(prefixEl);

    var bodyEl = document.createElement("div");
    bodyEl.className = "discuss-push-body";
    var parsedReport = parseSubtitleReportCard(msg.body);
    if (parsedReport) {
      row.classList.add("is-suberr-report");
      bodyEl.appendChild(buildSubtitleReportCardNode(parsedReport));
    } else {
      bodyEl.textContent = msg.body || "";
    }
    mainEl.appendChild(bodyEl);

    var timeEl = document.createElement("time");
    timeEl.className = "discuss-push-time";
    timeEl.dateTime = msg.created_at || "";
    timeEl.textContent = formatTaiwanTime(msg.created_at);

    row.appendChild(mainEl);
    row.appendChild(timeEl);
    return row;
  }

  function isNearBottom() {
    if (!listEl) return true;
    return listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 64;
  }

  function scrollToBottom() {
    if (!listEl) return;
    listEl.scrollTop = listEl.scrollHeight;
    if (jumpLatestBtn) jumpLatestBtn.hidden = true;
  }

  function insertMessageRow(id) {
    var message = messagesById.get(id);
    var node = createPushNode(message);
    var previous = messageRows.get(id);
    if (previous) {
      previous.replaceWith(node);
    } else {
      var low = 0, high = orderedIds.length;
      if (high && orderedIds[high - 1] < id) low = high;
      while (low < high) {
        var mid = (low + high) >>> 1;
        if (orderedIds[mid] < id) low = mid + 1;
        else high = mid;
      }
      var next = messageRows.get(orderedIds[low]);
      orderedIds.splice(low, 0, id);
      listEl.insertBefore(node, next || null);
    }
    messageRows.set(id, node);
  }

  function mergeAndRender(incomingMessages, mode) {
    if (!Array.isArray(incomingMessages)) return 0;
    var added = 0;
    var dirty = new Set();
    for (var i = 0; i < incomingMessages.length; i += 1) {
      var msg = incomingMessages[i];
      if (!msg || typeof msg.id !== "number") continue;
      if (!messagesById.has(msg.id)) {
        added += 1;
      } else if (JSON.stringify(messagesById.get(msg.id)) === JSON.stringify(msg)) {
        continue;
      }
      messagesById.set(msg.id, msg);
      dirty.add(msg.id);
      if (latestKnownId === null || msg.id > latestKnownId) latestKnownId = msg.id;
    }

    var prevScrollHeight = mode === "older" ? listEl.scrollHeight : 0;
    var prevScrollTop = mode === "older" ? listEl.scrollTop : 0;
    var wasNearBottom = mode === "poll" && added > 0 && isNearBottom();
    if (mode === "initial") {
      listEl.textContent = "";
      messageRows.clear();
      orderedIds.length = 0;
      Array.from(messagesById.keys()).sort(function (a, b) { return a - b; }).forEach(insertMessageRow);
    } else {
      dirty.forEach(insertMessageRow);
    }

    if (orderedIds.length === 0) {
      listEl.hidden = true;
      emptyEl.hidden = false;
      emptyEl.textContent = "目前還沒有留言。";
    } else {
      emptyEl.hidden = true;
      listEl.hidden = false;
    }

    if (olderBarEl) {
      olderBarEl.hidden = !hasMoreBefore;
    }

    if (mode === "initial" || mode === "post") {
      scrollToBottom();
    } else if (mode === "older") {
      var delta = listEl.scrollHeight - prevScrollHeight;
      listEl.scrollTop = prevScrollTop + delta;
    } else if (mode === "poll" && added > 0) {
      if (wasNearBottom) {
        scrollToBottom();
      } else if (jumpLatestBtn) {
        jumpLatestBtn.hidden = false;
      }
    }
    return added;
  }

  var MOCK_SESSION_KEY = "hv_discuss_mock_store_v1";
  var mockStore = [
    {
      id: 1,
      nickname: "HoloDocchi 站方",
      push_type: DEFAULT_PUSH_TYPE,
      body: "歡迎使用 HoloDocchi 討論 / 問題回報專串。",
      created_at: new Date(Date.now() - 3600 * 1000 * 2).toISOString(),
      is_official: true,
      role: "official",
    },
    {
      id: 2,
      nickname: "peko_watcher",
      push_type: DEFAULT_PUSH_TYPE,
      body: "今日直播頁面的切換速度很快，感謝維護！",
      created_at: new Date(Date.now() - 3600 * 1000).toISOString(),
      is_official: false,
      role: "user",
    },
  ];
  var mockNextId = 3;

  function syncMockStoreFromSession() {
    if (!useMock) return;
    try {
      var extra = JSON.parse(window.sessionStorage.getItem(MOCK_SESSION_KEY) || "[]");
      if (!Array.isArray(extra)) return;
      for (var i = 0; i < extra.length; i += 1) {
        var item = extra[i];
        if (!item || typeof item.id !== "number") continue;
        var exists = mockStore.some(function (m) {
          return m.id === item.id;
        });
        if (!exists) {
          mockStore.push(item);
        }
        if (item.id >= mockNextId) {
          mockNextId = item.id + 1;
        }
      }
    } catch (_e) {}
  }

  function saveMockItemToSession(item) {
    if (!useMock) return;
    try {
      var extra = JSON.parse(window.sessionStorage.getItem(MOCK_SESSION_KEY) || "[]");
      if (!Array.isArray(extra)) extra = [];
      extra.push(item);
      window.sessionStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(extra));
    } catch (_e) {}
  }

  async function apiGetMessages(params) {
    if (useMock) {
      syncMockStoreFromSession();
      var filtered = mockStore.slice();
      if (params.after_id) {
        filtered = filtered.filter(function (m) {
          return m.id > params.after_id;
        });
      } else if (params.before_id) {
        filtered = filtered.filter(function (m) {
          return m.id < params.before_id;
        });
      }
      var slice = filtered.slice(-pageSize);
      return {
        ok: true,
        status: 200,
        data: {
          ok: true,
          thread: { id: "official-feedback-v1", write_enabled: true },
          messages: slice,
          paging: {
            limit: pageSize,
            has_more_before: filtered.length > slice.length,
            next_before_id: slice.length > 0 ? slice[0].id : null,
            has_more_after: false,
            next_after_id: slice.length > 0 ? slice[slice.length - 1].id : params.after_id || null,
          },
          meta: { untrusted_user_content: true },
        },
      };
    }

    var qs = new URLSearchParams();
    qs.set("limit", String(pageSize));
    if (params.before_id) qs.set("before_id", String(params.before_id));
    if (params.after_id) qs.set("after_id", String(params.after_id));

    var res = await fetch(apiBase + messagesPath + "?" + qs.toString(), {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    var data = null;
    try {
      data = await res.json();
    } catch (_e) {
      data = null;
    }
    return { ok: res.ok, status: res.status, data: data };
  }

  async function apiPostMessage(payload, idempotencyKey) {
    if (useMock) {
      var nickLower = String(payload.nickname || "").toLowerCase();
      if (nickLower.indexOf("站方") !== -1 || nickLower.indexOf("admin") !== -1) {
        return { ok: false, status: 403, data: { ok: false, error: "reserved_official_nickname" } };
      }
      var created = {
        id: mockNextId++,
        nickname: payload.nickname,
        push_type: DEFAULT_PUSH_TYPE,
        body: payload.body,
        created_at: new Date().toISOString(),
        is_official: false,
        role: "user",
      };
      mockStore.push(created);
      saveMockItemToSession(created);
      return { ok: true, status: 201, data: { ok: true, idempotent_replay: false, message: created } };
    }

    var res = await fetch(apiBase + messagesPath, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(payload),
    });
    var data = null;
    try {
      data = await res.json();
    } catch (_e) {
      data = null;
    }
    return { ok: res.ok, status: res.status, data: data };
  }

  function applyWriteAvailability(enabled) {
    writeEnabled = Boolean(enabled);
    if (!writeEnabled) {
      submitBtn.disabled = true;
      setBanner("討論串目前暫時為唯讀模式，仍可閱讀既有推文與站方回覆。");
    } else if (!isSubmitting) {
      submitBtn.disabled = false;
    }
  }

  async function loadInitial() {
    if (!featureEnabled) {
      emptyEl.textContent = "討論／問題回報功能目前暫停開放，不影響網站其他功能。";
      submitBtn.disabled = true;
      return;
    }
    if (!useMock && !apiBase) {
      emptyEl.textContent = "討論服務尚未設定端點，請稍後再試。";
      submitBtn.disabled = true;
      return;
    }

    try {
      var result = await apiGetMessages({});
      if (!result.ok || !result.data || !result.data.ok) {
        var code = result.data && result.data.error;
        setBanner(mapErrorMessage(code, result.status));
        emptyEl.textContent = "討論服務暫時無法連線，請稍後再試。";
        scheduleNextPoll(true);
        return;
      }
      setBanner("");
      pollFailures = 0;
      hasMoreBefore = Boolean(result.data.paging && result.data.paging.has_more_before);
      nextBeforeId = (result.data.paging && result.data.paging.next_before_id) || null;
      applyWriteAvailability(result.data.thread ? result.data.thread.write_enabled : true);
      mergeAndRender(result.data.messages || [], "initial");
      scheduleNextPoll(false);
    } catch (_err) {
      setBanner("無法連線至討論服務，請稍後再試（其他網站功能不受影響）。");
      emptyEl.textContent = "討論服務暫時無法連線。";
      scheduleNextPoll(true);
    }
  }

  async function loadOlder() {
    if (isLoadingOlder || !hasMoreBefore || !nextBeforeId) return;
    isLoadingOlder = true;
    loadOlderBtn.disabled = true;
    loadOlderBtn.textContent = "載入中…";
    try {
      var result = await apiGetMessages({ before_id: nextBeforeId });
      if (result.ok && result.data && result.data.ok) {
        hasMoreBefore = Boolean(result.data.paging && result.data.paging.has_more_before);
        nextBeforeId = (result.data.paging && result.data.paging.next_before_id) || null;
        mergeAndRender(result.data.messages || [], "older");
        setBanner("");
      } else {
        setBanner("載入歷史推文失敗，請稍後再試。");
      }
    } catch (_err) {
      setBanner("載入歷史推文失敗，請檢查網路連線。");
    } finally {
      isLoadingOlder = false;
      loadOlderBtn.disabled = false;
      loadOlderBtn.textContent = "↑ 載入更早的推文";
    }
  }

  async function pollIncremental() {
    if (document.visibilityState !== "visible" || !featureEnabled) return;
    if (!useMock && !apiBase) return;
    try {
      var params = latestKnownId ? { after_id: latestKnownId } : {};
      var result = await apiGetMessages(params);
      if (result.ok && result.data && result.data.ok) {
        pollFailures = 0;
        setBanner("");
        if (!latestKnownId && result.data.paging) {
          hasMoreBefore = Boolean(result.data.paging.has_more_before);
          nextBeforeId = result.data.paging.next_before_id || null;
        }
        applyWriteAvailability(result.data.thread ? result.data.thread.write_enabled : true);
        mergeAndRender(result.data.messages || [], latestKnownId ? "poll" : "initial");
        scheduleNextPoll(false);
      } else {
        scheduleNextPoll(true);
      }
    } catch (_err) {
      scheduleNextPoll(true);
    }
  }

  function clearPollTimer() {
    if (pollTimer !== null) {
      window.clearTimeout(pollTimer);
      pollTimer = null;
    }
  }

  function scheduleNextPoll(hadError) {
    clearPollTimer();
    if (document.visibilityState !== "visible" || !featureEnabled) return;
    if (hadError) {
      pollFailures = Math.min(pollFailures + 1, 5);
    }
    var delay = hadError
      ? Math.min(basePollMs * Math.pow(2, pollFailures), MAX_BACKOFF_MS)
      : basePollMs;
    pollTimer = window.setTimeout(pollIncremental, delay);
  }

  async function handleSubmit() {
    if (isSubmitting || !writeEnabled || !featureEnabled) return;
    var nickname = (nickInput.value || "").trim();
    var body = (bodyInput.value || "").trim();

    if (!nickname) {
      setFormStatus("請先輸入暱稱。", "error");
      nickInput.focus();
      return;
    }
    if (!body) {
      setFormStatus("請輸入問題或內容。", "error");
      bodyInput.focus();
      return;
    }
    var urlMatches = body.match(/https?:\/\/\S+/gi);
    if (urlMatches && urlMatches.length >= 3) {
      setFormStatus("單則留言請勿包含過多外部連結（最多 2 個）。", "error");
      bodyInput.focus();
      return;
    }
    if (/(.)\1{19,}/.test(body)) {
      setFormStatus("請勿輸入重複洗版字元。", "error");
      bodyInput.focus();
      return;
    }
    var nowMs = Date.now();
    if (window.__hvDiscussLastPostAt && (nowMs - window.__hvDiscussLastPostAt) < 15000) {
      var waitSec = Math.ceil((15000 - (nowMs - window.__hvDiscussLastPostAt)) / 1000);
      setFormStatus("發言過於頻繁，請於 " + waitSec + " 秒後再試。", "error");
      return;
    }

    var ctxPrefix = String(window.__holodocchiDiscussContextTag || "");
    if (ctxPrefix && body.indexOf(ctxPrefix.trim()) === -1 && (ctxPrefix.length + body.length) <= 500) {
      body = ctxPrefix + body;
    }
    var payload = {
      nickname: nickname,
      push_type: DEFAULT_PUSH_TYPE,
      body: body,
      idempotency_key: pendingIdempotencyKey,
    };

    isSubmitting = true;
    submitBtn.disabled = true;
    submitBtn.textContent = "送出中…";
    setFormStatus("正在送出…", "");

    try {
      var result = await apiPostMessage(payload, pendingIdempotencyKey);
      if (result.ok && result.data && result.data.ok && result.data.message) {
        window.__hvDiscussLastPostAt = Date.now();
        window.__holodocchiDiscussContextTag = "";
        saveNickname(nickname);
        bodyInput.value = "";
        pendingIdempotencyKey = generateIdempotencyKey();
        mergeAndRender([result.data.message], "post");
        setFormStatus("已送出。", "ok");
        bodyInput.focus();
      } else {
        var errCode = result.data && result.data.error;
        var retrySec = result.data && result.data.retry_after_sec;
        if (result.status >= 400 && result.status < 500 && result.status !== 429) {
          pendingIdempotencyKey = generateIdempotencyKey();
        }
        setFormStatus(mapErrorMessage(errCode, result.status, retrySec), "error");
      }
    } catch (_err) {
      setFormStatus("連線失敗，草稿已保留，請稍後再試。", "error");
    } finally {
      isSubmitting = false;
      submitBtn.textContent = "送出";
      if (writeEnabled) submitBtn.disabled = false;
    }
  }

  function init() {
    var savedNick = readSavedNickname();
    var contextTag = "";
    try {
      var initParams = new URLSearchParams(window.location.search);
      var fromPage = String(initParams.get("from") || "").trim();
      var fromVid = String(initParams.get("v") || "").trim();
      var ctxParts = [];
      if (/^\/[A-Za-z0-9/_-]{1,79}$/.test(fromPage) && fromPage !== "/discuss" && fromPage !== "/discuss/") {
        ctxParts.push(fromPage);
      }
      if (/^[A-Za-z0-9_-]{11}$/.test(fromVid)) {
        ctxParts.push("影片 " + fromVid);
      }
      if (ctxParts.length > 0) {
        contextTag = "[回報來源 " + ctxParts.join(" · ") + "] ";
        setFormStatus("首則留言將自動附帶回報來源：" + ctxParts.join(" · "), "");
      }
    } catch (_e) {}

    if (savedNick && nickInput) {
      nickInput.value = savedNick;
    }
    window.__holodocchiDiscussContextTag = contextTag;

    submitBtn.addEventListener("click", handleSubmit);
    bodyInput.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) {
        ev.preventDefault();
        handleSubmit();
      }
    });

    if (loadOlderBtn) {
      loadOlderBtn.addEventListener("click", loadOlder);
    }
    if (refreshBtn) {
      refreshBtn.addEventListener("click", function () {
        pollIncremental();
      });
    }
    if (jumpLatestBtn) {
      jumpLatestBtn.addEventListener("click", scrollToBottom);
    }
    if (listEl) {
      listEl.addEventListener("scroll", function () {
        if (isNearBottom() && jumpLatestBtn) {
          jumpLatestBtn.hidden = true;
        }
      });
    }

    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") {
        pollIncremental();
      } else {
        clearPollTimer();
      }
    });

    if (mobileNavBtn && mobileNavEl) {
      mobileNavBtn.addEventListener("click", function () {
        var open = mobileNavEl.hidden;
        mobileNavEl.hidden = !open;
        mobileNavBtn.setAttribute("aria-expanded", open ? "true" : "false");
      });
    }

    loadInitial();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
