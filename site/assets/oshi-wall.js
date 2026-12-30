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

  const TALENT_ZONE_ROUTES = {
    "01_tokino_sora": "/sora/",
    "02_roboco_san": "/robocosan/",
    "02_roboco": "/robocosan/",
    "03_azki": "/azki/",
    "04_sakura_miko": "/miko/",
    "05_hoshimachi_suisei": "/suisei/",
    "06_aki_rosenthal": "/aki/",
    "07_akai_haato": "/haato/",
    "10_nakiri_ayame": "/ayame/",
    "12_oozora_subaru": "/subaru/",
    "16_usada_pekora": "/pekora/",
  };

  async function loadTalentZoneRoutes() {
    try {
      const res = await fetch("/data/talent-zones.json");
      if (!res.ok) return;
      const data = await res.json();
      const routes = data && typeof data.routes === "object" ? data.routes : data;
      for (const [k, v] of Object.entries(routes || {})) {
        if (typeof k === "string" && typeof v === "string" && v.startsWith("/")) {
          TALENT_ZONE_ROUTES[k] = v;
        }
      }
    } catch (_) {}
  }

  let activeBranch = "all";
  let searchQuery = "";
  let avatarByChannel = new Map();
  const cardsByMember = new WeakMap();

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
    const themeBtn = $("oshiThemeToggleBtn");

    statusEl.replaceChildren();
    if (st.primaryOshi && st.primaryOshi !== "none") {
      const m = engine.getMember(st.primaryOshi);
      if (m) {
        statusEl.appendChild(engine.createIconElement(st.primaryOshi, { size: 26, usePixelAsset: true }));
        statusEl.appendChild(
          el("span", "", `主推：${m.signature_emote || ""} ${m.name_jp}`)
        );
      } else {
        statusEl.appendChild(el("span", "", `目前主推：${st.primaryOshi}`));
      }
    } else {
      statusEl.appendChild(el("span", "", "尚未設定主推"));
    }

    if (themeBtn) {
      themeBtn.textContent = getCurrentThemeMode() === "dark" ? "☀ 切淺色預覽" : "☾ 切深色預覽";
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
    const ordered = [];

    const q = searchQuery.trim().toLowerCase();
    const filtered = members.filter((m) => {
      if (activeBranch !== "all" && m.branch !== activeBranch) return false;
      if (!q) return true;
      const hay = `${m.no} ${m.name_jp} ${m.name_zh || ""} ${m.nickname_zh || ""} ${m.name_en || ""} ${m.fan_name || ""} ${m.unit || ""}`.toLowerCase();
      return hay.includes(q);
    });

    if (filtered.length === 0) {
      grid.replaceChildren(el("p", "", "找不到符合條件的成員，請換個關鍵字試試。"));
      return;
    }

    const mode = getCurrentThemeMode();
    for (const m of filtered) {
      const zoneHref = TALENT_ZONE_ROUTES[m.member_key] || "";
      const activeVar = "default";
      const vObj = (m.variants && m.variants.default) || {};
      const palette = (mode === "dark" ? vObj.dark : vObj.light) || vObj.light || {};

      const isPrimary = st.primaryOshi === m.member_key;
      const inTray = st.selectedOshis.includes(m.member_key);

      const activeMascot = typeof engine.getMascotVariant === "function"
        ? engine.getMascotVariant(m.member_key)
        : null;
      const avUrl = avatarByChannel.get(m.channel_id);
      const key = JSON.stringify([mode, isPrimary, inTray, activeMascot?.id, avUrl, zoneHref]);
      const cached = cardsByMember.get(m);
      if (cached?.key === key) {
        // The global spotlight pass may have removed the preview scope.
        if (cached.card.getAttribute("data-oshi-scope") !== m.member_key) {
          cached.card.setAttribute("data-oshi-scope", m.member_key);
        }
        ordered.push(cached.card);
        continue;
      }
      const card = el("article", "oshi-skin-card");
      card.setAttribute("data-oshi-slot", "frame");
      card.setAttribute("data-oshi-scope", m.member_key);
      card.setAttribute("data-oshi-variant", activeVar);
      card.setAttribute("data-channel-id", m.channel_id || "");
      if (isPrimary || inTray) card.setAttribute("data-oshi-spotlight", "true");

      const head = el("div", "oshi-skin-head");
      const avWrap = el("div", "oshi-skin-avatar-wrap");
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
      if (zoneHref) {
        const h3 = el("h3", "oshi-skin-title");
        const titleA = el("a", "oshi-skin-title-link", m.name_jp);
        titleA.href = zoneHref;
        titleA.title = `前往 ${m.name_zh || m.name_jp} 推し專區`;
        h3.appendChild(titleA);
        names.appendChild(h3);
      } else {
        names.appendChild(el("h3", "oshi-skin-title", m.name_jp));
      }
      names.appendChild(el("span", "oshi-skin-sub", `${m.name_zh || ""}${m.nickname_zh && m.nickname_zh !== m.name_zh ? " · " + m.nickname_zh : ""}`));
      head.appendChild(names);

      const mascotBox = el("div", "oshi-skin-mascot");
      if (m.icon_slot?.placeholder_crest_svg) {
        const crestEl = engine.createIconElement(m.member_key, { size: 30, usePixelAsset: false });
        crestEl.title = `個人紋章：${m.icon_slot.crest_title_zh || "原創紋章"}`;
        mascotBox.appendChild(crestEl);
        mascotBox.appendChild(el("span", "oshi-skin-mascot-sep"));
      }
      const pixEl = engine.createIconElement(m.member_key, { size: 30, usePixelAsset: true });
      pixEl.title = `2D 像素吉祥物：${activeMascot?.label_zh || m.icon_slot?.pixel_mascot_available?.mascot_name || m.icon_slot?.pixel_mascot_available?.svg_file || ""}`;
      mascotBox.appendChild(pixEl);
      head.appendChild(mascotBox);
      card.appendChild(head);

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

      const selectableMascots = Array.isArray(m.icon_slot?.selectable_mascots)
        ? m.icon_slot.selectable_mascots
        : [];
      if (selectableMascots.length > 1 && typeof engine.setMascotVariant === "function") {
        const picker = el("div", "oshi-mascot-picker");
        picker.setAttribute("role", "group");
        picker.setAttribute("aria-label", `${m.name_jp} 吉祥物選擇`);
        const currentId = activeMascot?.id || selectableMascots[0].id;
        for (const opt of selectableMascots) {
          const optBtn = el("button", "oshi-mascot-pill");
          optBtn.type = "button";
          const isSelected = currentId === opt.id;
          optBtn.setAttribute("aria-pressed", String(isSelected));
          optBtn.title = opt.label_zh || opt.mascot_name_jp || opt.id;
          const preview = engine.createIconElement(m.member_key, {
            size: 18,
            usePixelAsset: true,
            mascotVariantId: opt.id,
          });
          optBtn.appendChild(preview);
          const shortLabel = (opt.label_zh || opt.mascot_name_jp || opt.id)
            .replace(/^Ruffians?（([^）]+)）$/, "$1")
            .replace(/（([^）]+)）$/, "");
          optBtn.appendChild(el("span", "", shortLabel));
          optBtn.addEventListener("click", () => {
            engine.setMascotVariant(m.member_key, opt.id);
          });
          picker.appendChild(optBtn);
        }
        card.appendChild(picker);
      }

      const actions = el("div", "oshi-card-actions");
      const primaryBtn = el("button", isPrimary ? "oshi-btn-primary" : "", isPrimary ? "✓ 目前主推（已套用全站）" : "設為主推並套用全站");
      primaryBtn.type = "button";
      primaryBtn.addEventListener("click", () => {
        const nextVariants = { ...(engine.loadState().variants || {}), [m.member_key]: "default" };
        engine.saveState({
          primaryOshi: m.member_key,
          selectedOshis: [m.member_key],
          variants: nextVariants,
          mode: "single",
        });
        syncPrimaryWithUserSystem(m.member_key);
      });
      actions.appendChild(primaryBtn);
      if (zoneHref) {
        const zoneLink = el("a", "oshi-btn-zone", "進入專區 →");
        zoneLink.href = zoneHref;
        zoneLink.title = `前往 ${m.name_zh || m.name_jp} 推し專區`;
        actions.appendChild(zoneLink);
      }
      card.appendChild(actions);

      cardsByMember.set(m, { key, card });
      ordered.push(card);
    }
    const keep = new Set(ordered);
    for (const child of Array.from(grid.children)) {
      if (!keep.has(child)) child.remove();
    }
    let cursor = grid.firstElementChild;
    for (const card of ordered) {
      if (card === cursor) cursor = cursor.nextElementSibling;
      else grid.insertBefore(card, cursor);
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
      loadTalentZoneRoutes(),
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
      });
    }

    // saveState and setMascotVariant both dispatch this synchronously.
    global.addEventListener("holodocchi:oshi-change", renderAll);
    renderAll();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})(window);
