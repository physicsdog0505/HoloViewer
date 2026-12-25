(function (global) {
  "use strict";

  const core = global.HoloViewerRelayCore;
  if (!core) return;

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function safeAvatar(raw) {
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

  function createController(deps) {
    const relayIds = core.parseRelayParam(deps.initialRelayParams || []);
    const active = relayIds.length > 0;
    const barEl = deps.barEl || document.getElementById("viewerRelayBar");

    let currentIndex = 0;
    if (active) {
      const explicitStream = String(deps.explicitStreamId || "");
      if (explicitStream && relayIds.includes(explicitStream)) {
        currentIndex = relayIds.indexOf(explicitStream);
      } else {
        const initCatalogMap = deps.getCatalogMap ? deps.getCatalogMap() : new Map();
        currentIndex = core.resolveInitialRelayIndex(relayIds, initCatalogMap, "");
      }
    }

    let vodMode = false;
    let initialCatalogResolved = false;
    let pausedAutoSwitchForLeg = false;
    let countdownRemaining = 0;
    let countdownTargetIndex = -1;
    let countdownTimer = null;
    let pollTimer = null;
    let toastMessage = "";
    let toastTimer = null;
    let autoplayBlocked = false;
    let autoplayCheckTimer = null;
    let errorPrompt = null; // { message, targetIndex }
    let overduePromptIndex = -1;
    let finished = false;
    const observedUpcomingIds = new Set();

    function syncTrayVisibility() {
      if (typeof deps.onTrayVisibilityChange === "function") {
        deps.onTrayVisibilityChange();
      }
    }

    function getCatalogMap() {
      const rows = deps.getCatalogRows ? deps.getCatalogRows() : [];
      const map = new Map();
      for (const r of rows) {
        const id = String(r?.video_id || "");
        if (id) map.set(id, r);
      }
      return map;
    }

    function getLegMeta(index) {
      const videoId = relayIds[index] || "";
      const catalogMap = getCatalogMap();
      const row = catalogMap.get(videoId) || null;
      const streamInfo = deps.getStreamMeta ? deps.getStreamMeta(videoId) : null;
      const channelName = String(
        row?.channel_title ||
          row?.channel_name ||
          streamInfo?.channelName ||
          streamInfo?.label ||
          `第 ${index + 1} 棒`
      );
      const avatarUrl = safeAvatar(row?.avatar_url || streamInfo?.avatarUrl || "");
      const accent = String(row?.member_accent || streamInfo?.accent || "");
      const lifecycle = String(row?.lifecycle_state || "").toLowerCase();
      const startMs = core.streamStartMs(row);
      const startTime = Number.isFinite(startMs) ? core.formatTaipeiTime(startMs) : "";
      const unembeddable = row ? core.isPotentiallyUnembeddable(row) : false;
      return {
        index,
        videoId,
        channelName,
        title: String(row?.title || streamInfo?.title || videoId),
        avatarUrl,
        accent,
        lifecycle,
        startMs,
        startTime,
        unembeddable,
        row,
      };
    }

    function clearCountdown() {
      if (countdownTimer) {
        global.clearInterval(countdownTimer);
        countdownTimer = null;
      }
      countdownRemaining = 0;
      countdownTargetIndex = -1;
    }

    function showToast(msg, durationMs = 4200) {
      toastMessage = msg;
      if (toastTimer) global.clearTimeout(toastTimer);
      if (durationMs > 0) {
        toastTimer = global.setTimeout(() => {
          toastMessage = "";
          render();
        }, durationMs);
      }
      render();
    }

    function refreshLifecycleObservation() {
      const map = getCatalogMap();
      for (const id of relayIds) {
        const st = String(map.get(id)?.lifecycle_state || "").toLowerCase();
        if (st === "upcoming" || st === "waiting") {
          observedUpcomingIds.add(id);
        }
      }
      vodMode = core.isVodCatchupMode(relayIds, map);
    }

    function scheduleAutoplayCheck() {
      if (autoplayCheckTimer) global.clearTimeout(autoplayCheckTimer);
      autoplayBlocked = false;
      autoplayCheckTimer = global.setTimeout(() => {
        const state = deps.getPrimaryPlayerState ? deps.getPrimaryPlayerState() : null;
        // YT.PlayerState.PLAYING === 1, BUFFERING === 3
        if (state !== null && state !== 1 && state !== 3) {
          autoplayBlocked = true;
          render();
        }
      }, 1800);
    }

    function switchToLeg(targetIndex, options = {}) {
      if (!active || targetIndex < 0 || targetIndex >= relayIds.length) return;
      clearCountdown();
      pausedAutoSwitchForLeg = false;
      errorPrompt = null;
      overduePromptIndex = -1;
      finished = false;
      autoplayBlocked = false;

      const prevIndex = currentIndex;
      currentIndex = targetIndex;
      const meta = getLegMeta(currentIndex);

      if (typeof deps.onSwitchVideo === "function") {
        deps.onSwitchVideo(meta.videoId, meta.row || { video_id: meta.videoId, channel_name: meta.channelName, title: meta.title }, {
          preserveMute: true,
          autoplay: options.autoplay !== false,
        });
      }

      if (options.silentToast !== true && prevIndex !== currentIndex) {
        showToast(`已切換到第 ${currentIndex + 1} 棒：${meta.channelName}`);
      } else {
        render();
      }

      if (options.autoplay !== false) {
        scheduleAutoplayCheck();
      }
    }

    function startCountdown(nextIndex) {
      if (nextIndex < 0 || nextIndex >= relayIds.length) return;
      if (countdownTimer && countdownTargetIndex === nextIndex) return;
      clearCountdown();
      countdownTargetIndex = nextIndex;
      countdownRemaining = 10;
      render();
      countdownTimer = global.setInterval(() => {
        countdownRemaining -= 1;
        if (countdownRemaining <= 0) {
          const target = countdownTargetIndex;
          clearCountdown();
          switchToLeg(target, { autoplay: true });
          return;
        }
        render();
      }, 1000);
    }

    function pauseCountdown() {
      clearCountdown();
      pausedAutoSwitchForLeg = true;
      render();
    }

    function checkAutoSwitch({ playerEnded = false } = {}) {
      if (!active) return;
      refreshLifecycleObservation();
      const map = getCatalogMap();
      const nextId = relayIds[currentIndex + 1] || "";
      const decision = core.evaluateAutoSwitch({
        currentIndex,
        relayIds,
        catalogById: map,
        playerEnded,
        nextWasUpcoming: nextId ? observedUpcomingIds.has(nextId) : false,
        pausedByUser: pausedAutoSwitchForLeg,
        vodMode,
        nowMs: Date.now(),
      });

      if (decision.action === "finished") {
        clearCountdown();
        finished = true;
        render();
        return;
      }
      if (decision.action === "immediate_next") {
        switchToLeg(decision.nextIndex, { autoplay: true });
        return;
      }
      if (decision.action === "countdown") {
        overduePromptIndex = -1;
        startCountdown(decision.nextIndex);
        return;
      }
      if (decision.action === "next_overdue") {
        overduePromptIndex = decision.nextIndex;
        render();
        return;
      }
      if (decision.action === "waiting_next") {
        render();
      }
    }

    function handleCatalogUpdated() {
      if (!active) return;
      const wasResolved = initialCatalogResolved;
      initialCatalogResolved = true;
      refreshLifecycleObservation();

      // If user opened /viewer/?relay=... without explicit stream= and a live leg is currently active,
      // jump initially to the active live leg before user interaction.
      if (!wasResolved && !deps.explicitStreamId && !vodMode) {
        const map = getCatalogMap();
        const bestIdx = core.resolveInitialRelayIndex(relayIds, map, "");
        if (bestIdx !== currentIndex && bestIdx >= 0 && bestIdx < relayIds.length) {
          switchToLeg(bestIdx, { autoplay: true, silentToast: true });
          return;
        }
      }

      checkAutoSwitch({ playerEnded: false });
      render();
    }

    function handlePlayerStateChange(state) {
      if (!active) return;
      // YT.PlayerState.PLAYING === 1
      if (state === 1 && autoplayBlocked) {
        autoplayBlocked = false;
        render();
      }
      // YT.PlayerState.ENDED === 0
      if (state === 0) {
        checkAutoSwitch({ playerEnded: true });
      }
    }

    function handlePlayerError(errorCode) {
      if (!active) return;
      const code = Number(errorCode);
      if (![100, 101, 150].includes(code)) return;
      clearCountdown();
      const hasNext = currentIndex + 1 < relayIds.length;
      if (vodMode && hasNext) {
        const nextMeta = getLegMeta(currentIndex + 1);
        showToast(`第 ${currentIndex + 1} 棒無法嵌入播放，自動跳往下一棒（${nextMeta.channelName}）…`, 3200);
        global.setTimeout(() => {
          if (currentIndex + 1 < relayIds.length) {
            switchToLeg(currentIndex + 1, { autoplay: true });
          }
        }, 1600);
        return;
      }
      errorPrompt = {
        message: hasNext
          ? `第 ${currentIndex + 1} 棒無法嵌入播放（可能為會員限定或未公開存檔）`
          : `第 ${currentIndex + 1} 棒無法嵌入播放，且已是最後一棒`,
        targetIndex: hasNext ? currentIndex + 1 : -1,
      };
      render();
    }

    function render() {
      if (!barEl) return;
      if (!active) {
        barEl.hidden = true;
        syncTrayVisibility();
        return;
      }
      barEl.hidden = false;
      barEl.replaceChildren();
      syncTrayVisibility();

      const cur = getLegMeta(currentIndex);
      const prev = currentIndex > 0 ? getLegMeta(currentIndex - 1) : null;
      const next = currentIndex + 1 < relayIds.length ? getLegMeta(currentIndex + 1) : null;

      // 1. Top summary + alert/countdown row
      const topRow = el("div", "viewer-relay-top");

      const summaryWrap = el("div", "viewer-relay-summary");
      if (vodMode) {
        summaryWrap.appendChild(
          el("span", "viewer-relay-mode-pill is-vod", `補檔連播 第 ${currentIndex + 1} / ${relayIds.length} 棒`)
        );
        summaryWrap.appendChild(
          el("strong", "viewer-relay-current-name", `${cur.channelName}`)
        );
      } else {
        summaryWrap.appendChild(el("span", "viewer-relay-mode-pill", "接力模式"));
        const prevText = prev ? `上一棒（${prev.channelName}）` : "起點";
        const curStateLabel = finished
          ? "已結束"
          : cur.lifecycle === "upcoming"
          ? `待機中${cur.startTime ? " " + cur.startTime : ""}`
          : "進行中";
        const curText = `第 ${currentIndex + 1} 棒・${curStateLabel}（${cur.channelName}）`;
        let nextText = "終點";
        if (next) {
          const nextSchedule =
            next.lifecycle !== "live" && next.startTime ? ` · ${next.startTime} 預定` : "";
          nextText = `下一棒（${next.channelName}${nextSchedule}）`;
        }
        const flow = el("span", "viewer-relay-flow", `${prevText} → ${curText} → ${nextText}`);
        summaryWrap.appendChild(flow);
      }
      topRow.appendChild(summaryWrap);

      const navActions = el("div", "viewer-relay-nav");
      if (vodMode) {
        const prevBtn = el("button", "viewer-relay-btn", "← 上一棒");
        prevBtn.type = "button";
        prevBtn.disabled = currentIndex <= 0;
        prevBtn.addEventListener("click", () => switchToLeg(currentIndex - 1, { autoplay: true }));

        const nextBtn = el("button", "viewer-relay-btn", "下一棒 →");
        nextBtn.type = "button";
        nextBtn.disabled = currentIndex >= relayIds.length - 1;
        nextBtn.addEventListener("click", () => switchToLeg(currentIndex + 1, { autoplay: true }));

        navActions.append(prevBtn, nextBtn);
      }
      if (autoplayBlocked) {
        const playBtn = el("button", "viewer-relay-btn is-primary", "▶ 點一下開始播放");
        playBtn.type = "button";
        playBtn.addEventListener("click", () => {
          autoplayBlocked = false;
          deps.playPrimaryPlayer?.();
          render();
        });
        navActions.appendChild(playBtn);
      }
      topRow.appendChild(navActions);
      barEl.appendChild(topRow);

      // 2. Dynamic banner (Countdown / Paused / Overdue / Error / Finished / Toast)
      if (countdownRemaining > 0 && countdownTargetIndex >= 0) {
        const targetMeta = getLegMeta(countdownTargetIndex);
        const banner = el("div", "viewer-relay-alert is-countdown");
        banner.setAttribute("role", "status");
        banner.setAttribute("aria-live", "polite");
        banner.appendChild(
          el(
            "span",
            "viewer-relay-alert-text",
            `下一棒 ${targetMeta.channelName} 已開始，${countdownRemaining} 秒後自動切換`
          )
        );
        const btns = el("div", "viewer-relay-alert-actions");
        const goNowBtn = el("button", "viewer-relay-btn is-primary", "立即前往");
        goNowBtn.type = "button";
        goNowBtn.addEventListener("click", () => switchToLeg(countdownTargetIndex, { autoplay: true }));

        const stayBtn = el("button", "viewer-relay-btn", "暫停切換（留在本台聽安可）");
        stayBtn.type = "button";
        stayBtn.addEventListener("click", pauseCountdown);

        btns.append(goNowBtn, stayBtn);
        banner.appendChild(btns);
        barEl.appendChild(banner);
      } else if (pausedAutoSwitchForLeg && next) {
        const banner = el("div", "viewer-relay-alert is-paused");
        banner.appendChild(el("span", "viewer-relay-alert-text", "已暫停自動切換"));
        const goNextBtn = el("button", "viewer-relay-btn is-primary", `前往下一棒（${next.channelName}）`);
        goNextBtn.type = "button";
        goNextBtn.addEventListener("click", () => switchToLeg(currentIndex + 1, { autoplay: true }));
        banner.appendChild(goNextBtn);
        barEl.appendChild(banner);
      } else if (errorPrompt) {
        const banner = el("div", "viewer-relay-alert is-error");
        banner.appendChild(el("span", "viewer-relay-alert-text", errorPrompt.message));
        if (errorPrompt.targetIndex >= 0) {
          const skipMeta = getLegMeta(errorPrompt.targetIndex);
          const skipBtn = el(
            "button",
            "viewer-relay-btn is-primary",
            `跳到第 ${errorPrompt.targetIndex + 1} 棒（${skipMeta.channelName}）`
          );
          skipBtn.type = "button";
          skipBtn.addEventListener("click", () => switchToLeg(errorPrompt.targetIndex, { autoplay: true }));
          banner.appendChild(skipBtn);
        }
        barEl.appendChild(banner);
      } else if (overduePromptIndex >= 0 && overduePromptIndex < relayIds.length) {
        const overMeta = getLegMeta(overduePromptIndex);
        const banner = el("div", "viewer-relay-alert is-paused");
        banner.appendChild(
          el("span", "viewer-relay-alert-text", `下一棒（${overMeta.channelName}）尚未開播`)
        );
        const jumpBtn = el("button", "viewer-relay-btn", "跳到下一棒");
        jumpBtn.type = "button";
        jumpBtn.addEventListener("click", () => switchToLeg(overduePromptIndex, { autoplay: true }));
        banner.appendChild(jumpBtn);
        barEl.appendChild(banner);
      } else if (finished) {
        const banner = el("div", "viewer-relay-alert is-finished");
        banner.appendChild(el("span", "viewer-relay-alert-text", "接力已結束"));
        if (relayIds.length > 1) {
          const replayBtn = el("button", "viewer-relay-btn", "從第一棒重新補檔");
          replayBtn.type = "button";
          replayBtn.addEventListener("click", () => switchToLeg(0, { autoplay: true }));
          banner.appendChild(replayBtn);
        }
        barEl.appendChild(banner);
      } else if (toastMessage) {
        const banner = el("div", "viewer-relay-alert is-toast");
        banner.setAttribute("role", "status");
        banner.appendChild(el("span", "viewer-relay-alert-text", toastMessage));
        barEl.appendChild(banner);
      }

      // 3. Horizontal scrollable strip of all legs
      const strip = el("div", "viewer-relay-strip");
      strip.setAttribute("role", "list");
      relayIds.forEach((_, idx) => {
        const leg = getLegMeta(idx);
        const itemBtn = el(
          "button",
          "viewer-relay-leg" +
            (idx === currentIndex ? " is-current" : "") +
            (leg.lifecycle === "live" ? " is-live" : "") +
            (leg.lifecycle === "ended" ? " is-ended" : "")
        );
        itemBtn.type = "button";
        itemBtn.setAttribute("role", "listitem");
        itemBtn.setAttribute("aria-current", idx === currentIndex ? "step" : "false");
        if (/^#[0-9a-fA-F]{6}$/.test(leg.accent)) {
          itemBtn.style.setProperty("--relay-leg-accent", leg.accent);
        }

        const avWrap = el("span", "viewer-relay-leg-avatar");
        if (leg.avatarUrl) {
          const img = document.createElement("img");
          img.src = leg.avatarUrl;
          img.alt = "";
          img.loading = "lazy";
          img.addEventListener("error", () => {
            avWrap.replaceChildren(el("span", "", [...String(leg.channelName || "H")][0] || "H"));
          });
          avWrap.appendChild(img);
        } else {
          avWrap.appendChild(el("span", "", [...String(leg.channelName || "H")][0] || "H"));
        }

        const textWrap = el("span", "viewer-relay-leg-copy");
        textWrap.appendChild(el("strong", "", `${idx + 1}. ${leg.channelName}`));
        let subText = "";
        if (idx === currentIndex) subText = "目前播放";
        else if (leg.lifecycle === "live") subText = "直播中";
        else if (leg.lifecycle === "upcoming") subText = leg.startTime ? `${leg.startTime} 預定` : "即將開始";
        else if (leg.lifecycle === "ended") subText = "已結束";
        else if (leg.startTime) subText = leg.startTime;
        if (leg.unembeddable) subText = subText ? `${subText} · 限` : "可能受限";
        if (subText) textWrap.appendChild(el("small", "", subText));

        itemBtn.title = `第 ${idx + 1} 棒：${leg.channelName} — ${leg.title}${leg.unembeddable ? "（可能無法嵌入播放）" : ""}`;
        itemBtn.append(avWrap, textWrap);
        itemBtn.addEventListener("click", () => {
          if (idx === currentIndex) return;
          switchToLeg(idx, { autoplay: true });
        });
        strip.appendChild(itemBtn);
      });
      barEl.appendChild(strip);
    }

    function startPolling() {
      if (!active || pollTimer) return;
      pollTimer = global.setInterval(async () => {
        if (document.hidden) return;
        if (!vodMode && typeof deps.refreshCatalog === "function") {
          try {
            await deps.refreshCatalog();
          } catch {
            // ignore network hiccup
          }
        }
        checkAutoSwitch({ playerEnded: false });
      }, 30000);
    }

    function destroy() {
      clearCountdown();
      if (pollTimer) {
        global.clearInterval(pollTimer);
        pollTimer = null;
      }
      if (toastTimer) global.clearTimeout(toastTimer);
      if (autoplayCheckTimer) global.clearTimeout(autoplayCheckTimer);
    }

    if (active) {
      refreshLifecycleObservation();
      render();
      startPolling();
    }

    return {
      isActive: () => active,
      getRelayIds: () => relayIds.slice(),
      getInitialVideoId: () => (active ? relayIds[currentIndex] : ""),
      getCurrentIndex: () => currentIndex,
      isVodMode: () => vodMode,
      switchToLeg,
      handleCatalogUpdated,
      handlePlayerStateChange,
      handlePlayerError,
      render,
      destroy,
    };
  }

  global.HoloViewerRelayUI = {
    createController,
  };
})(window);
