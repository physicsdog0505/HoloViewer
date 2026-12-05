(function () {
  "use strict";

  var NICKNAME_STORAGE_KEY = "holodocchi_discussion_nickname_v1";
  var DEFAULT_POLL_MS = 15000;
  var MAX_BACKOFF_MS = 120000;
  var DEFAULT_PAGE_SIZE = 50;

  var cfg = (window.HOLOVIEWER_CONFIG && window.HOLOVIEWER_CONFIG.discussion) || {};
  var urlParams = new URLSearchParams(window.location.search);
  var isLocalHost =
    window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost";
  // Mock data is a localhost-only development aid. A production query string
  // must never replace real public discussion content with fixture messages.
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

  // DOM elements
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
  var contextWrapEl = document.getElementById("discussContextWrap");
  var contextConsentEl = document.getElementById("discussContextConsent");
  var contextLabelEl = document.getElementById("discussContextLabel");
  var typeButtons = Array.prototype.slice.call(document.querySelectorAll(".discuss-type-btn"));
  var mobileNavBtn = document.getElementById("mobileNavButton");
  var mobileNavEl = document.getElementById("mobileNav");

  // State
  var messagesById = new Map();
  var orderedIds = [];
  var selectedPushType = "推";
  var hasMoreBefore = false;
  var nextBeforeId = null;
  var latestKnownId = null;
  var isSubmitting = false;
  var isLoadingOlder = false;
  var writeEnabled = true;
  var pollTimer = null;
  var pollFailures = 0;
  var pendingIdempotencyKey = generateIdempotencyKey();
  var optionalContext = parseOptionalContextFromQuery(urlParams);

  function generateIdempotencyKey() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return "web-" + window.crypto.randomUUID();
    }
    return "web-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
  }

  function parseOptionalContextFromQuery(params) {
    var rawFrom = (params.get("from") || "").trim().split(/[?#]/, 1)[0];
    var cleanPath = /^\/[A-Za-z0-9/_-]{0,79}$/.test(rawFrom) ? rawFrom : null;
    var rawVid = (params.get("v") || "").trim();
    var cleanVid = /^[A-Za-z0-9_-]{11}$/.test(rawVid) ? rawVid : null;
    if (!cleanPath && !cleanVid) return null;
    return { page_path: cleanPath, video_id: cleanVid };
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
      // Ignore storage quota / private mode errors
    }
  }

  function formatTaiwanTime(isoStr) {
    try {
      var d = new Date(isoStr);
      if (Number.isNaN(d.getTime())) return "";
      var parts = new Intl.DateTimeFormat("zh-TW", {
        timeZone: "Asia/Taipei",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).formatToParts(d);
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
        return "請輸入 1 到 500 字以內的推文內容。";
      case "invalid_push_type":
        return "目前僅支援「推」與「→」。";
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

  function createPushNode(msg) {
    var row = document.createElement("article");
    row.className = "discuss-push" + (msg.is_official ? " is-official" : "");
    row.dataset.messageId = String(msg.id);

    var typeEl = document.createElement("span");
    typeEl.className = "discuss-push-type" + (msg.push_type === "→" ? " kind-arrow" : "");
    typeEl.textContent = msg.push_type === "→" ? "→" : "推";

    var mainEl = document.createElement("div");
    mainEl.className = "discuss-push-main";

    if (msg.is_official) {
      var badgeEl = document.createElement("span");
      badgeEl.className = "discuss-official-badge";
      badgeEl.textContent = "站方";
      mainEl.appendChild(badgeEl);
    }

    var nickEl = document.createElement("span");
    nickEl.className = "discuss-push-nick";
    nickEl.textContent = msg.nickname || "";
    mainEl.appendChild(nickEl);

    var sepEl = document.createElement("span");
    sepEl.className = "discuss-push-sep";
    sepEl.textContent = ":";
    mainEl.appendChild(sepEl);

    var bodyEl = document.createElement("span");
    bodyEl.className = "discuss-push-body";
    bodyEl.textContent = msg.body || "";
    mainEl.appendChild(bodyEl);

    if (msg.context && (msg.context.page_path || msg.context.video_id)) {
      var ctxEl = document.createElement("span");
      ctxEl.className = "discuss-push-ctx";
      var parts = [];
      if (msg.context.page_path) parts.push(msg.context.page_path);
      if (msg.context.video_id) parts.push("v=" + msg.context.video_id);
      ctxEl.textContent = "[" + parts.join(" ") + "]";
      mainEl.appendChild(ctxEl);
    }

    var timeEl = document.createElement("time");
    timeEl.className = "discuss-push-time";
    timeEl.dateTime = msg.created_at || "";
    timeEl.textContent = formatTaiwanTime(msg.created_at);

    row.appendChild(typeEl);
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

  function mergeAndRender(incomingMessages, mode) {
    if (!Array.isArray(incomingMessages)) return 0;
    var added = 0;
    var prevScrollHeight = listEl ? listEl.scrollHeight : 0;
    var prevScrollTop = listEl ? listEl.scrollTop : 0;
    var wasNearBottom = isNearBottom();

    for (var i = 0; i < incomingMessages.length; i += 1) {
      var msg = incomingMessages[i];
      if (!msg || typeof msg.id !== "number") continue;
      if (!messagesById.has(msg.id)) {
        messagesById.set(msg.id, msg);
        orderedIds.push(msg.id);
        added += 1;
      } else {
        messagesById.set(msg.id, msg);
      }
      if (latestKnownId === null || msg.id > latestKnownId) {
        latestKnownId = msg.id;
      }
    }

    if (added > 0 || mode === "initial") {
      orderedIds.sort(function (a, b) {
        return a - b;
      });
      var frag = document.createDocumentFragment();
      for (var j = 0; j < orderedIds.length; j += 1) {
        frag.appendChild(createPushNode(messagesById.get(orderedIds[j])));
      }
      listEl.textContent = "";
      listEl.appendChild(frag);
    }

    if (orderedIds.length === 0) {
      listEl.hidden = true;
      emptyEl.hidden = false;
      emptyEl.textContent = "目前還沒有推文，歡迎留下第一則討論或問題回報！";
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

  // --- Mock API adapter (enabled only via ?mock=1 for offline UI preview/testing) ---
  var mockStore = [
    {
      id: 1,
      nickname: "HoloDocchi 站方",
      push_type: "推",
      body: "歡迎使用 HoloDocchi 討論／問題回報專串！任何網站異常、字幕或直播顯示問題都可以在這裡回報。",
      created_at: new Date(Date.now() - 3600 * 1000 * 2).toISOString(),
      is_official: true,
      role: "official",
      context: null,
    },
    {
      id: 2,
      nickname: "peko_watcher",
      push_type: "推",
      body: "今日直播頁面的切換速度很快，感謝維護！",
      created_at: new Date(Date.now() - 3600 * 1000).toISOString(),
      is_official: false,
      role: "user",
      context: { page_path: "/", video_id: null },
    },
  ];
  var mockNextId = 3;

  async function apiGetMessages(params) {
    if (useMock) {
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
        push_type: payload.push_type,
        body: payload.body,
        created_at: new Date().toISOString(),
        is_official: false,
        role: "user",
        context: payload.context || null,
      };
      mockStore.push(created);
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
      setFormStatus("請輸入推文或問題回報內容。", "error");
      bodyInput.focus();
      return;
    }

    var payload = {
      nickname: nickname,
      push_type: selectedPushType,
      body: body,
      idempotency_key: pendingIdempotencyKey,
    };
    if (optionalContext && contextConsentEl && contextConsentEl.checked) {
      payload.context = optionalContext;
    }

    isSubmitting = true;
    submitBtn.disabled = true;
    submitBtn.textContent = "送出中…";
    setFormStatus("正在送出…", "");

    try {
      var result = await apiPostMessage(payload, pendingIdempotencyKey);
      if (result.ok && result.data && result.data.ok && result.data.message) {
        // Remember nickname locally, clear ONLY message body per spec
        saveNickname(nickname);
        bodyInput.value = "";
        pendingIdempotencyKey = generateIdempotencyKey();
        mergeAndRender([result.data.message], "post");
        setFormStatus("已送出推文。", "ok");
        bodyInput.focus();
      } else {
        var errCode = result.data && result.data.error;
        var retrySec = result.data && result.data.retry_after_sec;
        // Preserve draft on failure; rotate idempotency key on validation/rejection errors
        if (result.status >= 400 && result.status < 500 && result.status !== 429) {
          pendingIdempotencyKey = generateIdempotencyKey();
        }
        setFormStatus(mapErrorMessage(errCode, result.status, retrySec), "error");
      }
    } catch (_err) {
      // Preserve draft & keep idempotency key for safe retry
      setFormStatus("連線失敗，草稿已保留，請稍後再試。", "error");
    } finally {
      isSubmitting = false;
      submitBtn.textContent = "送出";
      if (writeEnabled) submitBtn.disabled = false;
    }
  }

  function init() {
    // Restore remembered nickname
    var savedNick = readSavedNickname();
    if (savedNick && nickInput) {
      nickInput.value = savedNick;
    }

    // Optional page/video context consent checkbox
    if (optionalContext && contextWrapEl && contextLabelEl) {
      var parts = [];
      if (optionalContext.page_path) parts.push("頁面 " + optionalContext.page_path);
      if (optionalContext.video_id) parts.push("影片 " + optionalContext.video_id);
      contextLabelEl.textContent = "附帶來源資訊（選填）：" + parts.join(" · ");
      contextWrapEl.hidden = false;
    }

    // Push type buttons (推 / →)
    typeButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        selectedPushType = btn.dataset.pushType === "→" ? "→" : "推";
        typeButtons.forEach(function (other) {
          var active = other === btn;
          other.classList.toggle("active", active);
          other.setAttribute("aria-pressed", active ? "true" : "false");
        });
      });
    });

    // Submit via button or Enter key in body input
    submitBtn.addEventListener("click", handleSubmit);
    bodyInput.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" && !ev.isComposing) {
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

    // Suspend polling in background, resume when visible
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") {
        pollIncremental();
      } else {
        clearPollTimer();
      }
    });

    // Mobile drawer toggle (matches other standalone pages)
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
