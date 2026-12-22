/* HoloDocchi /oshi/ 68-Member Live Theme Try-On Wall
 * - Safe DOM APIs only, strictly CSP-compliant.
 * - Integrates HoloOshiEngine (136 variants, Layered / Blend / Live-Auto, multi-tray).
 */
(function (global) {
  "use strict";

  const BRANCH_LABELS = [
    { id: "all", label: "全部" },
    { id: "hololive_jp", label: "JP" },
    { id: "hololive_id", label: "ID" },
    { id: "hololive_en", label: "EN" },
    { id: "hololive_devis", label: "DEV_IS" },
    { id: "hololive_asobi_mawari_tai", label: "アソビ★まわり隊！" },
  ];

  const MODE_LABELS = [
    { id: "layered", label: "Layered 分層" },
    { id: "blend", label: "Blend 雙推混色" },
    { id: "live-auto", label: "Live-Auto 開播接管" },
  ];

  let activeBranch = "all";
  let searchQuery = "";
  let avatarByChannel = new Map();
  let cardPreviewVariants = {}; // member_key -> variantId

  const $ = (id) => document.getElementById(id);

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  async function loadAvatars() {
    try {
      const res = await fetch("/data/channels/profiles.v1.json");
      if (!res.ok) return;
      const data = await res.json();
      const rows = Array.isArray(data) ? data : data.channels || data.profiles || Object.values(data.by_channel || {});
      for (const r of rows || []) {
        if (r?.channel_id && r?.avatar_url) {
          avatarByChannel.set(String(r.channel_id), String(r.avatar_url));
        }
      }
    } catch (_) {}
  }

  function getCurrentThemeMode() {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  function toggleDarkMode() {
    const next = getCurrentThemeMode() === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      global.localStorage.setItem("holodocchi-theme", next);
      global.localStorage.setItem("hv_theme", next);
    } catch (_) {}
    renderTryOnBar();
  }

  function syncPrimaryWithUserSystem(memberKey) {
    if (!global.HoloUser || typeof global.HoloUser.setPrimaryOshi !== "function") return;
    const m = memberKey && memberKey !== "none" ? global.HoloOshiEngine.getMember(memberKey) : null;
    global.HoloUser.setPrimaryOshi(m ? m.channel_id : null);
  }

  function renderTryOnBar() {
    const engine = global.HoloOshiEngine;
    if (!engine) return;
    const st = engine.loadState();
    const statusEl = $("oshiTryOnStatus");
    const modeBox = $("oshiModeButtons");
    const trayBox = $("oshiMultiTray");
    const themeBtn = $("oshiThemeToggleBtn");

    statusEl.replaceChildren();
    if (st.primaryOshi && st.primaryOshi !== "none") {
      const m = engine.getMember(st.primaryOshi);
      const vId = (st.variants && st.variants[st.primaryOshi]) || "default";
      const vObj = m && m.variants && m.variants[vId];
      if (m) {
        statusEl.appendChild(engine.createIconElement(st.primaryOshi, { size: 24, usePixelAsset: true }));
        statusEl.appendChild(
          el("span", "", `目前試穿：#${m.no} ${m.name_jp}（${vObj?.label_zh || vId}）`)
        );
      } else {
        statusEl.appendChild(el("span", "", `目前試穿：${st.primaryOshi}`));
      }
    } else {
      statusEl.appendChild(el("span", "", "目前為 HoloDocchi 預設主題（點下方任意成員即可即時試穿全站皮膚）"));
    }

    if (themeBtn) {
      themeBtn.textContent = getCurrentThemeMode() === "dark" ? "☀ 切淺色預覽" : "☾ 切深色預覽";
    }

    modeBox.replaceChildren();
    for (const mode of MODE_LABELS) {
      const btn = el("button", "oshi-ctrl-btn", mode.label);
      btn.type = "button";
      btn.setAttribute("aria-pressed", String((st.mode || "layered") === mode.id));
      btn.addEventListener("click", () => {
        engine.saveState({ mode: mode.id });
        renderAll();
      });
      modeBox.appendChild(btn);
    }

    trayBox.replaceChildren();
    trayBox.appendChild(el("span", "oshi-tray-label", `多推托盤（${st.selectedOshis.length}/5）：`));
    if (st.selectedOshis.length === 0) {
      trayBox.appendChild(el("span", "oshi-tray-label", "尚未加入多推，點卡片「＋多推托盤」即可並存 2～5 位主推"));
    } else {
      for (const key of st.selectedOshis) {
        const m = engine.getMember(key);
        if (!m) continue;
        const isPrimary = st.primaryOshi === key;
        const pill = el("span", isPrimary ? "oshi-tray-pill is-primary" : "oshi-tray-pill");
        pill.setAttribute("data-oshi-scope", key);
        pill.setAttribute("data-oshi-variant", (st.variants && st.variants[key]) || "default");
        pill.title = "點擊切換為目前主推視角";
        pill.appendChild(engine.createIconElement(key, { size: 16, usePixelAsset: true }));
        pill.appendChild(el("span", "", m.name_zh || m.name_jp));
        pill.addEventListener("click", (e) => {
          if (e.target.closest(".oshi-tray-remove")) return;
          engine.saveState({ primaryOshi: key });
          syncPrimaryWithUserSystem(key);
          renderAll();
        });
        const rm = el("button", "oshi-tray-remove", "×");
        rm.type = "button";
        rm.title = "移出托盤";
        rm.addEventListener("click", (e) => {
          e.stopPropagation();
          const nextSelected = st.selectedOshis.filter((k) => k !== key);
          const nextPrimary = st.primaryOshi === key ? (nextSelected[0] || "none") : st.primaryOshi;
          engine.saveState({ selectedOshis: nextSelected, primaryOshi: nextPrimary });
          syncPrimaryWithUserSystem(nextPrimary);
          renderAll();
        });
        pill.appendChild(rm);
        trayBox.appendChild(pill);
      }
    }
  }

  function renderBranchTabs(members) {
    const box = $("oshiBranchTabs");
    box.replaceChildren();
    const counts = { all: members.length };
    for (const m of members) counts[m.branch] = (counts[m.branch] || 0) + 1;

    for (const b of BRANCH_LABELS) {
      const cnt = counts[b.id] || 0;
      if (b.id !== "all" && cnt === 0) continue;
      const btn = el("button", "oshi-ctrl-btn", `${b.label} (${cnt})`);
      btn.type = "button";
      btn.setAttribute("aria-pressed", String(activeBranch === b.id));
      btn.addEventListener("click", () => {
        activeBranch = b.id;
        renderBranchTabs(members);
        renderGrid(members);
      });
      box.appendChild(btn);
    }
  }

  function renderGrid(members) {
    const engine = global.HoloOshiEngine;
    const st = engine.loadState();
    const grid = $("oshiWallGrid");
    grid.replaceChildren();

    const q = searchQuery.trim().toLowerCase();
    const filtered = members.filter((m) => {
      if (activeBranch !== "all" && m.branch !== activeBranch) return false;
      if (!q) return true;
      const hay = `${m.no} ${m.name_jp} ${m.name_zh || ""} ${m.nickname_zh || ""} ${m.name_en || ""} ${m.fan_name || ""} ${m.unit || ""}`.toLowerCase();
      return hay.includes(q);
    });

    if (filtered.length === 0) {
      grid.appendChild(el("p", "", "找不到符合條件的成員，請換個關鍵字試試。"));
      return;
    }

    const mode = getCurrentThemeMode();
    for (const m of filtered) {
      const variantKeys = Object.keys(m.variants || { default: {} });
      const activeVar = cardPreviewVariants[m.member_key] || (st.variants && st.variants[m.member_key]) || variantKeys[0] || "default";
      const vObj = (m.variants && m.variants[activeVar]) || m.variants.default || {};
      const palette = (mode === "dark" ? vObj.dark : vObj.light) || vObj.light || {};

      const isPrimary = st.primaryOshi === m.member_key;
      const inTray = st.selectedOshis.includes(m.member_key);

      const card = el("article", "oshi-skin-card");
      card.setAttribute("data-oshi-slot", "frame");
      card.setAttribute("data-oshi-scope", m.member_key);
      card.setAttribute("data-oshi-variant", activeVar);
      card.setAttribute("data-channel-id", m.channel_id || "");
      if (isPrimary || inTray) card.setAttribute("data-oshi-spotlight", "true");

      // Header row
      const head = el("div", "oshi-skin-head");
      const avWrap = el("div", "oshi-skin-avatar-wrap");
      const avUrl = avatarByChannel.get(m.channel_id);
      if (avUrl) {
        const img = document.createElement("img");
        img.src = avUrl;
        img.alt = "";
        img.loading = "lazy";
        avWrap.appendChild(img);
      } else {
        avWrap.appendChild(engine.createIconElement(m.member_key, { size: 28, usePixelAsset: true }));
      }
      head.appendChild(avWrap);

      const names = el("div", "oshi-skin-names");
      names.appendChild(el("span", "oshi-skin-no", `#${m.no} · ${m.unit || m.branch}`));
      names.appendChild(el("h3", "oshi-skin-title", m.name_jp));
      names.appendChild(el("span", "oshi-skin-sub", `${m.name_zh || ""}${m.nickname_zh && m.nickname_zh !== m.name_zh ? " · " + m.nickname_zh : ""}`));
      head.appendChild(names);

      const mascotBox = el("div", "oshi-skin-mascot");
      mascotBox.title = m.icon_slot?.pixel_mascot_available?.svg_file || "原創幾何紋章";
      mascotBox.appendChild(engine.createIconElement(m.member_key, { size: 28, usePixelAsset: true }));
      head.appendChild(mascotBox);
      card.appendChild(head);

      // Meta + swatches
      const meta = el("div", "oshi-skin-meta");
      meta.appendChild(el("span", "", `${m.signature_emote || "✨"} ${m.fan_name || "粉絲"}`));
      const swatches = el("span", "oshi-swatch-row");
      for (const hex of [palette.primary, palette.secondary, palette.accent].filter(Boolean)) {
        const sw = el("span", "oshi-swatch");
        sw.style.background = hex;
        sw.title = hex;
        swatches.appendChild(sw);
      }
      meta.appendChild(swatches);
      card.appendChild(meta);

      if (m.greeting) {
        card.appendChild(el("p", "oshi-greeting", m.greeting));
      }

      // 2-Costume Variant switcher
      const varRow = el("div", "oshi-variant-row");
      for (const vk of variantKeys) {
        const vo = m.variants[vk];
        const vBtn = el("button", "oshi-variant-btn", vo?.label_zh || vk);
        vBtn.type = "button";
        vBtn.setAttribute("aria-pressed", String(activeVar === vk));
        vBtn.addEventListener("click", () => {
          cardPreviewVariants[m.member_key] = vk;
          const nextVariants = { ...(engine.loadState().variants || {}), [m.member_key]: vk };
          engine.saveState({ variants: nextVariants });
          renderAll();
        });
        varRow.appendChild(vBtn);
      }
      card.appendChild(varRow);

      // Actions: Try-On / Set Primary + Add to Multi-Tray
      const actions = el("div", "oshi-card-actions");
      const primaryBtn = el("button", isPrimary ? "oshi-btn-primary" : "", isPrimary ? "✓ 目前主推" : "試穿／設為主推");
      primaryBtn.type = "button";
      primaryBtn.addEventListener("click", () => {
        const nextVariants = { ...(engine.loadState().variants || {}), [m.member_key]: activeVar };
        engine.saveState({ primaryOshi: m.member_key, variants: nextVariants });
        syncPrimaryWithUserSystem(m.member_key);
        renderAll();
      });
      actions.appendChild(primaryBtn);

      const trayBtn = el("button", "", inTray ? "✓ 已在托盤" : "＋多推托盤");
      trayBtn.type = "button";
      trayBtn.addEventListener("click", () => {
        const cur = engine.loadState();
        let nextSelected;
        if (cur.selectedOshis.includes(m.member_key)) {
          nextSelected = cur.selectedOshis.filter((k) => k !== m.member_key);
        } else {
          nextSelected = [...cur.selectedOshis, m.member_key].slice(0, 5);
        }
        const nextPrimary = cur.primaryOshi === "none" && nextSelected.length > 0 ? nextSelected[0] : cur.primaryOshi;
        engine.saveState({ selectedOshis: nextSelected, primaryOshi: nextPrimary });
        renderAll();
      });
      actions.appendChild(trayBtn);
      card.appendChild(actions);

      grid.appendChild(card);
    }
  }

  function renderAll() {
    const reg = global.HoloOshiEngine?.getRegistry();
    if (!reg) return;
    renderTryOnBar();
    renderBranchTabs(reg.members || []);
    renderGrid(reg.members || []);
  }

  async function boot() {
    if (!global.HoloOshiEngine) return;
    await Promise.all([
      global.HoloOshiEngine.init({ registryUrl: "/assets/oshi/oshi-registry-all-68.json" }),
      loadAvatars(),
    ]);

    const searchInput = $("oshiWallSearch");
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        searchQuery = e.target.value || "";
        const reg = global.HoloOshiEngine.getRegistry();
        if (reg) renderGrid(reg.members || []);
      });
    }

    const themeBtn = $("oshiThemeToggleBtn");
    if (themeBtn) themeBtn.addEventListener("click", toggleDarkMode);

    const resetBtn = $("oshiResetThemeBtn");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        global.HoloOshiEngine.saveState({ primaryOshi: "none", selectedOshis: [] });
        syncPrimaryWithUserSystem("none");
        renderAll();
      });
    }

    global.addEventListener("holodocchi:oshi-change", renderAll);
    renderAll();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})(window);
