(function (global) {
  "use strict";

  const core = global.HoloViewerRelayCore;
  if (!core) return;

  let latestCatalogRows = [];
  let currentGroupFilter = "hololive";
  let currentContentFilter = "all";
  let builderOpen = false;
  const builderItems = [];
  const builderMeta = new Map();
  let dragVideoId = null;
  let historyCache = new Map();

  const $ = (id) => document.getElementById(id);

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function safeAvatarUrl(raw) {
    try {
      const u = new URL(String(raw || ""));
      if (
        u.protocol === "https:" &&
        ["yt3.ggpht.com", "yt3.googleusercontent.com", "i.ytimg.com"].includes(u.hostname)
      ) {
        return u.href;
      }
    } catch {
      // ignore
    }
    return "";
  }

  function rememberMeta(item) {
    const id = core.extractVideoId(item?.video_id || item?.videoId);
    if (!id) return;
    const prev = builderMeta.get(id) || {};
    builderMeta.set(id, {
      video_id: id,
      title: String(item?.title || prev.title || id),
      channel_id: String(item?.channel_id || item?.channelId || prev.channel_id || ""),
      channel_name: String(
        item?.channel_title || item?.channel_name || item?.channelName || prev.channel_name || ""
      ),
      avatar_url: safeAvatarUrl(item?.avatar_url || item?.avatarUrl || prev.avatar_url || ""),
      member_accent: String(item?.member_accent || item?.memberAccent || prev.member_accent || ""),
      lifecycle_state: String(item?.lifecycle_state || item?.lifecycleState || prev.lifecycle_state || ""),
      start_at: String(item?.start_at || item?.startAt || prev.start_at || ""),
    });
  }

  function stashMetaForViewer(ids) {
    try {
      const raw = global.sessionStorage.getItem("holoviewer-stream-meta") || "{}";
      const prev = JSON.parse(raw);
      const next = prev && typeof prev === "object" ? { ...prev } : {};
      for (const id of ids) {
        const m = builderMeta.get(id);
        if (!m) continue;
        next[id] = {
          video_id: id,
          title: m.title,
          channel_id: m.channel_id,
          channel_name: m.channel_name,
          channel_title: m.channel_name,
          avatar_url: m.avatar_url,
          member_accent: m.member_accent,
        };
      }
      global.sessionStorage.setItem("holoviewer-stream-meta", JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }

  async function copyText(text, btn, okLabel, defaultLabel) {
    let copied = false;
    try {
      if (global.navigator?.clipboard?.writeText) {
        await global.navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      // fallback
    }
    if (!copied) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.className = "sr-only";
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand("copy");
        ta.remove();
      } catch {
        // ignore
      }
    }
    if (btn) {
      btn.textContent = copied ? okLabel : "複製失敗";
      global.setTimeout(() => {
        btn.textContent = defaultLabel;
      }, 2000);
    }
    return copied;
  }

  function createAvatarNode(avatarUrl, name, accent) {
    const wrap = el("span", "relay-avatar");
    if (/^#[0-9a-fA-F]{6}$/.test(String(accent || ""))) {
      wrap.style.setProperty("--relay-accent", accent);
    }
    const safe = safeAvatarUrl(avatarUrl);
    if (safe) {
      const img = document.createElement("img");
      img.src = safe;
      img.alt = "";
      img.loading = "lazy";
      img.addEventListener("error", () => {
        wrap.replaceChildren(el("span", "relay-avatar-fallback", [...String(name || "H")][0] || "H"));
      });
      wrap.appendChild(img);
    } else {
      wrap.appendChild(el("span", "relay-avatar-fallback", [...String(name || "H")][0] || "H"));
    }
    return wrap;
  }

  function renderDetectedRelays() {
    const section = $("home-relay-section");
    if (!section) return;
    let relays = [];
    try {
      relays = core.detectRelays(latestCatalogRows, {
        groupFilter: currentGroupFilter,
        contentFilter: currentContentFilter,
      });
    } catch {
      relays = [];
    }
    section.replaceChildren();
    if (!relays.length) {
      section.hidden = true;
      return;
    }
    section.hidden = false;

    const head = el("div", "section-head");
    const headTitle = el("div");
    headTitle.append(el("h2", "", "接力直播"), el("p", "", "RELAY STREAM"));
    head.appendChild(headTitle);
    section.appendChild(head);

    const grid = el("div", "relay-card-grid");
    for (const relay of relays) {
      relay.legs.forEach((leg) => rememberMeta(leg.raw || leg));
      const card = el("article", "relay-detected-card");
      card.dataset.relayKey = relay.key;

      const top = el("div", "relay-card-top");
      const badgeRow = el("div", "relay-card-badges");
      badgeRow.appendChild(el("span", "relay-badge-tag", relay.label));
      badgeRow.appendChild(el("span", "relay-badge-count", `共 ${relay.legCount} 棒`));
      if (relay.firstStartTimeLabel) {
        badgeRow.appendChild(el("span", "relay-badge-time", `首棒 ${relay.firstStartTimeLabel}`));
      }
      top.appendChild(badgeRow);
      top.appendChild(el("div", "relay-card-status", relay.statusText));
      card.appendChild(top);

      const avatars = el("div", "relay-avatar-strip");
      relay.legs.forEach((leg, idx) => {
        const chip = el("div", "relay-leg-pill");
        if (idx === relay.liveIndex) chip.classList.add("is-live");
        else if (leg.lifecycleState === "ended") chip.classList.add("is-ended");
        if (leg.unembeddableHint) chip.classList.add("is-restricted");
        const av = createAvatarNode(leg.avatarUrl, leg.channelName, leg.memberAccent);
        const labelText = `${idx + 1}. ${leg.channelName}`;
        const timeText = core.formatTaipeiTime(leg.startMs);
        chip.title =
          `${labelText}${timeText ? ` (${timeText})` : ""} — ${leg.title}` +
          (leg.unembeddableHint ? "（可能無法嵌入播放）" : "");
        chip.appendChild(av);
        const copy = el("div", "relay-leg-pill-copy");
        copy.appendChild(el("strong", "", `${idx + 1}棒 ${leg.channelName}`));
        const sub = leg.unembeddableHint
          ? `${timeText ? timeText + " · " : ""}可能無法嵌入播放`
          : timeText || (leg.lifecycleState === "live" ? "直播中" : "");
        if (sub) copy.appendChild(el("small", "", sub));
        chip.appendChild(copy);
        avatars.appendChild(chip);
      });
      card.appendChild(avatars);

      const actions = el("div", "relay-card-actions");
      const ctaText = relay.allEnded ? "依序補檔整場接力" : "一鍵追整場接力";
      const watchBtn = el("a", "primary-action relay-watch-cta", ctaText);
      watchBtn.href = relay.viewerUrl;
      watchBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        stashMetaForViewer(relay.legs.map((l) => l.videoId));
        global.location.href = relay.viewerUrl;
      });
      const copyBtn = el("button", "subtle-action relay-copy-btn", "複製接力連結");
      copyBtn.type = "button";
      copyBtn.addEventListener("click", () => {
        const fullUrl = `${global.location.origin}${relay.viewerUrl}`;
        void copyText(fullUrl, copyBtn, "已複製接力連結", "複製接力連結");
      });
      actions.append(watchBtn, copyBtn);
      card.appendChild(actions);
      grid.appendChild(card);
    }
    section.appendChild(grid);
  }

  function syncHomeCardCheckState() {
    document.body.classList.toggle("relay-builder-active", builderOpen);
    const toggleBtn = $("homeRelayBuilderBtn");
    if (toggleBtn) {
      toggleBtn.classList.toggle("active", builderOpen);
      toggleBtn.setAttribute("aria-expanded", String(builderOpen));
      toggleBtn.textContent = builderOpen ? "結束自組接力" : "自組接力";
    }
    const cards = document.querySelectorAll("#home .stream-card");
    cards.forEach((card) => {
      const vid = String(card.id || "").replace(/^stream-/, "");
      const idx = builderItems.indexOf(vid);
      card.classList.toggle("is-relay-picked", builderOpen && idx >= 0);
      let badge = card.querySelector(".relay-pick-order-badge");
      if (builderOpen && idx >= 0) {
        if (!badge) {
          badge = el("span", "relay-pick-order-badge");
          card.querySelector(".card-thumb")?.appendChild(badge);
        }
        badge.textContent = `第 ${idx + 1} 棒`;
      } else if (badge) {
        badge.remove();
      }
    });
  }

  function moveBuilderItem(fromIdx, toIdx) {
    if (
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= builderItems.length ||
      toIdx >= builderItems.length
    ) {
      return;
    }
    const [moved] = builderItems.splice(fromIdx, 1);
    builderItems.splice(toIdx, 0, moved);
    renderBuilderList();
    syncHomeCardCheckState();
  }

  function toggleBuilderVideo(videoId, itemMeta = null) {
    const id = core.extractVideoId(videoId);
    if (!id) return false;
    if (itemMeta) rememberMeta({ ...itemMeta, video_id: id });
    const existing = builderItems.indexOf(id);
    if (existing >= 0) {
      builderItems.splice(existing, 1);
    } else {
      if (builderItems.length >= core.RELAY_MAX_LEGS) return false;
      builderItems.push(id);
    }
    renderBuilderList();
    syncHomeCardCheckState();
    renderBuilderHistoryPickerRows(currentBuilderHistoryRows);
    return true;
  }

  let currentBuilderHistoryRows = [];

  function renderBuilderHistoryPickerRows(rows) {
    const box = $("relayHistoryList");
    if (!box) return;
    box.replaceChildren();
    if (!Array.isArray(rows) || !rows.length) {
      box.appendChild(el("p", "empty-note", "此日期尚無可選的已結束直播。"));
      return;
    }
    for (const row of rows) {
      const id = core.extractVideoId(row?.video_id);
      if (!id) continue;
      rememberMeta(row);
      const pickedIdx = builderItems.indexOf(id);
      const btn = el(
        "button",
        "relay-history-pick-item" + (pickedIdx >= 0 ? " is-picked" : "")
      );
      btn.type = "button";
      btn.dataset.videoId = id;
      const ch = String(row?.channel_title || row?.channel_name || id);
      const title = String(row?.title || id);
      const time = core.formatTaipeiTime(core.streamStartMs(row));
      btn.appendChild(
        el("span", "relay-history-pick-check", pickedIdx >= 0 ? `${pickedIdx + 1}` : "+")
      );
      const copy = el("span", "relay-history-pick-copy");
      copy.appendChild(el("strong", "", `${ch}${time ? " · " + time : ""}`));
      copy.appendChild(el("small", "", title));
      btn.appendChild(copy);
      btn.addEventListener("click", () => {
        toggleBuilderVideo(id, row);
      });
      box.appendChild(btn);
    }
  }

  async function loadBuilderHistoryDay(day) {
    const status = $("relayHistoryStatus");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ""))) return;
    if (historyCache.has(day)) {
      currentBuilderHistoryRows = historyCache.get(day);
      if (status) status.textContent = `${day} · 共 ${currentBuilderHistoryRows.length} 場`;
      renderBuilderHistoryPickerRows(currentBuilderHistoryRows);
      return;
    }
    const apiBase = String(global.HOLOVIEWER_CONFIG?.apiBase || "").replace(/\/$/, "");
    if (!apiBase || !/^https:\/\//.test(apiBase)) {
      if (status) status.textContent = "歷史 API 未設定";
      return;
    }
    if (status) status.textContent = "載入歷史清單中…";
    try {
      const res = await fetch(
        `${apiBase}/v1/history?day=${encodeURIComponent(day)}&limit=50&offset=0`,
        { mode: "cors", credentials: "omit", headers: { Accept: "application/json" } }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const items = Array.isArray(data?.items) ? data.items : Array.isArray(data?.streams) ? data.streams : [];
      historyCache.set(day, items);
      currentBuilderHistoryRows = items;
      if (status) status.textContent = `${day} · 共 ${items.length} 場（點選加入接力）`;
      renderBuilderHistoryPickerRows(items);
    } catch {
      if (status) status.textContent = "暫時無法讀取該日歷史清單，仍可直接貼上 YouTube 連結。";
    }
  }

  function renderBuilderList() {
    const list = $("relayBuilderList");
    const countEl = $("relayBuilderCount");
    const startBtn = $("relayBuilderStartBtn");
    const copyBtn = $("relayBuilderCopyBtn");
    const clearBtn = $("relayBuilderClearBtn");
    if (!list) return;

    if (countEl) countEl.textContent = `已選 ${builderItems.length} 棒`;
    const hasItems = builderItems.length >= 1;
    if (startBtn) startBtn.disabled = !hasItems;
    if (copyBtn) copyBtn.disabled = !hasItems;
    if (clearBtn) clearBtn.disabled = !hasItems;

    list.replaceChildren();
    if (!builderItems.length) {
      list.appendChild(
        el(
          "div",
          "relay-builder-empty",
          "直接點選下方「今日直播」卡片、貼上 YouTube 連結，或展開「從歷史日期挑選」依序加入接力棒次。"
        )
      );
      return;
    }

    builderItems.forEach((id, index) => {
      const meta = builderMeta.get(id) || { video_id: id, title: id, channel_name: id };
      const row = el("div", "selected-item relay-builder-item");
      row.draggable = true;
      row.dataset.video = id;
      row.dataset.index = String(index);

      const grip = el("span", "drag-handle", "⠿");
      grip.title = "拖曳調整棒次順序";
      grip.setAttribute("aria-hidden", "true");

      const orderBadge = el("span", "relay-builder-leg-num", `第 ${index + 1} 棒`);
      const av = createAvatarNode(meta.avatar_url, meta.channel_name || id, meta.member_accent);

      const copy = el("div", "selected-name relay-builder-name");
      copy.appendChild(el("span", "selected-channel", meta.channel_name || id));
      copy.appendChild(el("span", "selected-title", meta.title || id));

      const actions = el("div", "item-actions relay-builder-item-actions");
      const upBtn = el("button", "relay-move-up", "↑");
      upBtn.type = "button";
      upBtn.title = "上移一棒";
      upBtn.setAttribute("aria-label", `將第 ${index + 1} 棒上移`);
      upBtn.disabled = index === 0;
      upBtn.addEventListener("click", () => moveBuilderItem(index, index - 1));

      const downBtn = el("button", "relay-move-down", "↓");
      downBtn.type = "button";
      downBtn.title = "下移一棒";
      downBtn.setAttribute("aria-label", `將第 ${index + 1} 棒下移`);
      downBtn.disabled = index === builderItems.length - 1;
      downBtn.addEventListener("click", () => moveBuilderItem(index, index + 1));

      const rmBtn = el("button", "relay-remove-btn", "×");
      rmBtn.type = "button";
      rmBtn.title = "移除此棒";
      rmBtn.setAttribute("aria-label", `移除第 ${index + 1} 棒`);
      rmBtn.addEventListener("click", () => toggleBuilderVideo(id));

      actions.append(upBtn, downBtn, rmBtn);

      row.addEventListener("dragstart", (ev) => {
        dragVideoId = id;
        row.classList.add("dragging");
        if (ev.dataTransfer) {
          ev.dataTransfer.effectAllowed = "move";
          ev.dataTransfer.setData("text/plain", id);
        }
      });
      row.addEventListener("dragover", (ev) => {
        ev.preventDefault();
        row.classList.add("drag-over");
      });
      row.addEventListener("dragleave", () => {
        row.classList.remove("drag-over");
      });
      row.addEventListener("drop", (ev) => {
        ev.preventDefault();
        row.classList.remove("drag-over");
        if (dragVideoId) {
          moveBuilderItem(builderItems.indexOf(dragVideoId), builderItems.indexOf(id));
        }
      });
      row.addEventListener("dragend", () => {
        dragVideoId = null;
        list
          .querySelectorAll(".relay-builder-item")
          .forEach((r) => r.classList.remove("dragging", "drag-over"));
      });

      row.append(grip, orderBadge, av, copy, actions);
      list.appendChild(row);
    });
  }

  function ensureBuilderDom() {
    const panel = $("home-relay-builder");
    if (!panel || panel.dataset.bound === "1") return;
    panel.dataset.bound = "1";

    const head = el("div", "relay-builder-head");
    const titleWrap = el("div");
    titleWrap.appendChild(el("h2", "", "自組接力佇列"));
    titleWrap.appendChild(
      el(
        "p",
        "relay-builder-sub",
        "勾選模式已開啟：點選下方今日直播卡片即可加入棒次，支援拖曳與上下鍵調整順序（上限 40 棒）。"
      )
    );
    const countBadge = el("strong", "relay-builder-count", "已選 0 棒");
    countBadge.id = "relayBuilderCount";
    head.append(titleWrap, countBadge);

    const urlRow = el("div", "relay-builder-url-row");
    const urlInput = document.createElement("input");
    urlInput.id = "relayBuilderUrlInput";
    urlInput.type = "text";
    urlInput.placeholder = "貼上 YouTube 連結或 11 碼影片 ID 加入棒次…";
    urlInput.setAttribute("aria-label", "貼上 YouTube 連結或影片 ID 加入接力");
    const addUrlBtn = el("button", "subtle-action", "加入棒次");
    addUrlBtn.type = "button";
    const urlErr = el("span", "relay-builder-error");
    urlErr.id = "relayBuilderError";
    urlErr.hidden = true;

    const handleAddUrl = () => {
      const raw = urlInput.value.trim();
      const ids = core.extractYoutubeIdsFromText(raw);
      if (!ids.length) {
        urlErr.textContent = "請輸入有效的 YouTube 影片連結或 11 碼 ID。";
        urlErr.hidden = false;
        return;
      }
      urlErr.hidden = true;
      for (const id of ids) {
        if (!builderItems.includes(id) && builderItems.length < core.RELAY_MAX_LEGS) {
          const matched = latestCatalogRows.find((r) => String(r?.video_id || "") === id);
          if (matched) rememberMeta(matched);
          builderItems.push(id);
        }
      }
      urlInput.value = "";
      renderBuilderList();
      syncHomeCardCheckState();
    };
    addUrlBtn.addEventListener("click", handleAddUrl);
    urlInput.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && !ev.isComposing) {
        ev.preventDefault();
        handleAddUrl();
      }
    });
    urlRow.append(urlInput, addUrlBtn);

    const historyDetails = document.createElement("details");
    historyDetails.className = "relay-builder-history";
    const summary = el("summary", "", "從歷史日期挑選已結束影片");
    const histToolbar = el("div", "relay-builder-history-bar");
    const dateLabel = el("label", "", "日期 ");
    const dateInput = document.createElement("input");
    dateInput.type = "date";
    dateInput.id = "relayHistoryDateInput";
    const yesterday = new Date(Date.now() - 86400 * 1000);
    const defaultDay = core.taipeiDayFromMs(yesterday.getTime());
    dateInput.value = defaultDay;
    dateLabel.appendChild(dateInput);
    const loadHistBtn = el("button", "subtle-action", "載入");
    loadHistBtn.type = "button";
    const histStatus = el("span", "relay-history-status", "");
    histStatus.id = "relayHistoryStatus";
    histToolbar.append(dateLabel, loadHistBtn, histStatus);
    const histList = el("div", "relay-history-list");
    histList.id = "relayHistoryList";
    historyDetails.append(summary, histToolbar, histList);

    historyDetails.addEventListener("toggle", () => {
      if (historyDetails.open && !currentBuilderHistoryRows.length && dateInput.value) {
        void loadBuilderHistoryDay(dateInput.value);
      }
    });
    dateInput.addEventListener("change", () => {
      if (dateInput.value) void loadBuilderHistoryDay(dateInput.value);
    });
    loadHistBtn.addEventListener("click", () => {
      if (dateInput.value) void loadBuilderHistoryDay(dateInput.value);
    });

    const list = el("div", "selected-list relay-builder-list");
    list.id = "relayBuilderList";

    const footer = el("div", "relay-builder-actions");
    const startBtn = el("button", "primary-action", "開始接力觀看");
    startBtn.id = "relayBuilderStartBtn";
    startBtn.type = "button";
    startBtn.disabled = true;
    startBtn.addEventListener("click", () => {
      if (!builderItems.length) return;
      stashMetaForViewer(builderItems);
      const url = core.buildRelayViewerUrl(builderItems);
      if (url) global.location.href = url;
    });

    const copyBtn = el("button", "subtle-action", "複製接力連結");
    copyBtn.id = "relayBuilderCopyBtn";
    copyBtn.type = "button";
    copyBtn.disabled = true;
    copyBtn.addEventListener("click", () => {
      if (!builderItems.length) return;
      const url = `${global.location.origin}${core.buildRelayViewerUrl(builderItems)}`;
      void copyText(url, copyBtn, "已複製接力連結", "複製接力連結");
    });

    const clearBtn = el("button", "subtle-action", "清空已選");
    clearBtn.id = "relayBuilderClearBtn";
    clearBtn.type = "button";
    clearBtn.disabled = true;
    clearBtn.addEventListener("click", () => {
      builderItems.splice(0, builderItems.length);
      renderBuilderList();
      syncHomeCardCheckState();
      renderBuilderHistoryPickerRows(currentBuilderHistoryRows);
    });

    const closeBtn = el("button", "subtle-action", "關閉勾選模式");
    closeBtn.type = "button";
    closeBtn.addEventListener("click", () => setBuilderOpen(false));

    footer.append(startBtn, copyBtn, clearBtn, closeBtn);
    panel.append(head, urlRow, urlErr, historyDetails, list, footer);
    renderBuilderList();
  }

  function setBuilderOpen(next) {
    builderOpen = Boolean(next);
    const panel = $("home-relay-builder");
    if (panel) {
      ensureBuilderDom();
      panel.hidden = !builderOpen;
    }
    syncHomeCardCheckState();
  }

  function bindHomeDelegation() {
    const toggleBtn = $("homeRelayBuilderBtn");
    if (toggleBtn && toggleBtn.dataset.bound !== "1") {
      toggleBtn.dataset.bound = "1";
      toggleBtn.addEventListener("click", () => setBuilderOpen(!builderOpen));
    }

    const homeSection = $("home");
    if (homeSection && homeSection.dataset.relayBound !== "1") {
      homeSection.dataset.relayBound = "1";
      homeSection.addEventListener(
        "click",
        (ev) => {
          if (!builderOpen) return;
          const card = ev.target.closest(".stream-card");
          if (!card) return;
          if (ev.target.closest("[data-youtube-href],.card-bookmark-btn")) return;
          ev.preventDefault();
          ev.stopPropagation();
          const vid = String(card.id || "").replace(/^stream-/, "");
          const row = latestCatalogRows.find((r) => String(r?.video_id || "") === vid);
          toggleBuilderVideo(vid, row || null);
        },
        true
      );
    }
  }

  function onCatalogRows(rows, groupFilter, contentFilter) {
    latestCatalogRows = Array.isArray(rows) ? rows : [];
    if (groupFilter) currentGroupFilter = String(groupFilter).toLowerCase();
    if (contentFilter !== undefined) {
      currentContentFilter = String(contentFilter || "all").toLowerCase();
    }
    for (const r of latestCatalogRows) rememberMeta(r);
    bindHomeDelegation();
    renderDetectedRelays();
    syncHomeCardCheckState();
  }

  function onFilterChange(groupFilter, contentFilter) {
    if (groupFilter) currentGroupFilter = String(groupFilter).toLowerCase();
    if (contentFilter !== undefined) {
      currentContentFilter = String(contentFilter || "all").toLowerCase();
    }
    renderDetectedRelays();
    syncHomeCardCheckState();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindHomeDelegation, { once: true });
  } else {
    bindHomeDelegation();
  }

  global.HoloViewerHomeRelay = {
    onCatalogRows,
    onFilterChange,
    isBuilderSelectionMode: () => builderOpen,
    setBuilderOpen,
    getBuilderItems: () => builderItems.slice(),
    toggleBuilderVideo,
  };
})(window);
