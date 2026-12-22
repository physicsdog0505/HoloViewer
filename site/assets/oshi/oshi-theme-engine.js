/**
 * HoloDocchi Oshi UI Kit v2.0 — Plug-and-Play Runtime Engine
 * Zero-dependency ES/Global module for single-oshi, multi-variant, and multi-oshi
 * (layered | blend | live-auto) across all HoloDocchi shared pages.
 */
(function (global) {
  "use strict";

  const STORAGE_KEY = "holodocchi.oshi.v2";
  const DEFAULT_STATE = {
    mode: "layered",          // "single" | "layered" | "blend" | "live-auto"
    primaryOshi: "none",      // e.g. "02_roboco" or "none"
    selectedOshis: [],        // Array of member_keys (up to 5), e.g. ["02_roboco", "10_nakiri_ayame"]
    variants: {},             // Map of { [member_key]: "default" | "<alt_variant_id>" }
    preferPixelMascot: true   // If /assets/oshi/mascots/mascot_XX_*.svg is deployed, render pixel mascot; else crest fallback
  };

  let registry = null;
  let membersByKey = {};
  let channelToKey = {};
  let loadedFonts = new Set();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_STATE };
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_STATE,
        ...parsed,
        selectedOshis: Array.isArray(parsed.selectedOshis) ? parsed.selectedOshis : [],
        variants: parsed.variants && typeof parsed.variants === "object" ? parsed.variants : {}
      };
    } catch (_) {
      return { ...DEFAULT_STATE };
    }
  }

  function saveState(nextState) {
    const merged = { ...loadState(), ...nextState };
    if (merged.primaryOshi !== "none" && !merged.selectedOshis.includes(merged.primaryOshi)) {
      merged.selectedOshis = [merged.primaryOshi, ...merged.selectedOshis].slice(0, 5);
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    } catch (_) {}
    applyToDocument(merged);
    global.dispatchEvent(new CustomEvent("holodocchi:oshi-change", { detail: merged }));
    return merged;
  }

  function ensureGoogleFont(fontFamily) {
    if (!fontFamily || loadedFonts.has(fontFamily)) return;
    if (["Inter", "Noto Sans TC", "PingFang TC", "system-ui", "sans-serif", "serif", "monospace"].includes(fontFamily)) return;
    loadedFonts.add(fontFamily);
    const id = "oshi-gfont-" + fontFamily.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=" + encodeURIComponent(fontFamily).replace(/%20/g, "+") + ":wght@500;700;800&display=swap";
    document.head.appendChild(link);
  }

  function applyToDocument(state, liveChannelIds) {
    const st = state || loadState();
    const root = document.documentElement;
    let activeKey = st.primaryOshi || "none";

    // Mode C: live-auto dynamically promotes the first currently-LIVE selected Oshi
    if (st.mode === "live-auto" && Array.isArray(liveChannelIds) && liveChannelIds.length > 0 && registry) {
      const liveKeys = liveChannelIds.map((cid) => channelToKey[cid]).filter(Boolean);
      const match = st.selectedOshis.find((k) => liveKeys.includes(k));
      if (match) activeKey = match;
    }

    root.setAttribute("data-oshi", activeKey);
    root.setAttribute("data-oshi-mode", st.mode || "layered");

    const variantId = (st.variants && st.variants[activeKey]) || "default";
    root.setAttribute("data-oshi-variant", variantId);

    if (registry && activeKey !== "none" && membersByKey[activeKey]) {
      const m1 = membersByKey[activeKey];
      const v1 = (m1.variants && m1.variants[variantId]) || m1.variants.default;
      if (v1 && v1.fonts) {
        ensureGoogleFont(v1.fonts.heading);
        ensureGoogleFont(v1.fonts.mono);
      }

      const secondKey = st.selectedOshis.find((k) => k !== activeKey && membersByKey[k]);
      const m2 = secondKey ? membersByKey[secondKey] : null;
      const b1 = (m1.multi_oshi && m1.multi_oshi.blend_primary) || (v1 && v1.light.primary);
      const b2 = m2
        ? ((m2.multi_oshi && m2.multi_oshi.blend_primary) || m2.variants.default.light.primary)
        : ((m1.multi_oshi && m1.multi_oshi.blend_secondary) || (v1 && v1.light.secondary));

      if (b1) root.style.setProperty("--oshi-blend-1", b1);
      if (b2) root.style.setProperty("--oshi-blend-2", b2);
    } else {
      root.style.removeProperty("--oshi-blend-1");
      root.style.removeProperty("--oshi-blend-2");
    }
  }

  async function init(options) {
    const opts = options || {};
    const registryUrl = opts.registryUrl || "/assets/oshi/oshi-registry-all-68.json";
    applyToDocument(loadState());

    if (!registry) {
      const res = await fetch(registryUrl);
      registry = await res.json();
      membersByKey = {};
      registry.members.forEach((m) => {
        membersByKey[m.member_key] = m;
      });
      channelToKey = registry.channel_id_map || {};
    }
    applyToDocument(loadState(), opts.liveChannelIds || []);
    return registry;
  }

  function parseSafeSvg(svgStr) {
    try {
      const doc = new DOMParser().parseFromString(String(svgStr || ""), "image/svg+xml");
      const svg = doc.querySelector("svg");
      if (svg && !doc.querySelector("parsererror")) {
        return document.importNode(svg, true);
      }
    } catch (_) {}
    const NS = "http://www.w3.org/2000/svg";
    const fallback = document.createElementNS(NS, "svg");
    fallback.setAttribute("viewBox", "0 0 20 20");
    fallback.setAttribute("shape-rendering", "crispEdges");
    const rect = document.createElementNS(NS, "rect");
    rect.setAttribute("x", "4");
    rect.setAttribute("y", "4");
    rect.setAttribute("width", "12");
    rect.setAttribute("height", "12");
    rect.setAttribute("rx", "3");
    rect.setAttribute("fill", "currentColor");
    rect.setAttribute("fill-opacity", "0.35");
    fallback.appendChild(rect);
    return fallback;
  }

  function createIconElement(memberKey, options) {
    const opts = options || {};
    const size = String(opts.size || 24);
    const m = membersByKey[memberKey];
    const span = document.createElement("span");
    span.setAttribute("data-oshi-slot", "icon");
    span.setAttribute("data-icon-size", size);
    if (!m) return span;

    const slot = m.icon_slot || {};
    const pInfo = slot.pixel_mascot_available;
    const crestSvgStr = slot.placeholder_crest_svg || "";

    function mountCrest() {
      span.setAttribute("data-icon-kind", "crest");
      span.replaceChildren(parseSafeSvg(crestSvgStr));
    }

    if (opts.usePixelAsset && pInfo && pInfo.svg_file) {
      span.setAttribute("data-icon-kind", "pixel");
      const img = document.createElement("img");
      img.src = (opts.assetBase || "/assets/oshi/mascots/") + pInfo.svg_file;
      img.alt = `${m.name_jp || memberKey} mascot`;
      img.loading = "lazy";
      img.addEventListener("error", mountCrest, { once: true });
      span.appendChild(img);
      return span;
    }

    if (crestSvgStr) {
      mountCrest();
      return span;
    }

    if (pInfo && pInfo.svg_file) {
      span.setAttribute("data-icon-kind", "pixel");
      const img = document.createElement("img");
      img.src = (opts.assetBase || "/assets/oshi/mascots/") + pInfo.svg_file;
      img.alt = `${m.name_jp || memberKey} mascot`;
      img.loading = "lazy";
      img.addEventListener("error", mountCrest, { once: true });
      span.appendChild(img);
      return span;
    }

    mountCrest();
    return span;
  }

  function renderIconHTML(memberKey, options) {
    const opts = options || {};
    const size = opts.size || 24;
    const m = membersByKey[memberKey];
    if (!m) return "";
    const slot = m.icon_slot || {};
    const pInfo = slot.pixel_mascot_available;

    const fallbackSvg = (slot.placeholder_crest_svg || '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" shape-rendering="crispEdges"><rect x="3" y="4" width="14" height="12" fill="currentColor" fill-opacity="0.2"/><rect x="5" y="2" width="10" height="2" fill="currentColor"/><rect x="5" y="16" width="10" height="2" fill="currentColor"/><rect x="3" y="4" width="2" height="12" fill="currentColor"/><rect x="15" y="4" width="2" height="12" fill="currentColor"/><rect x="7" y="8" width="2" height="3" fill="currentColor"/><rect x="11" y="8" width="2" height="3" fill="currentColor"/></svg>').replace(/"/g, "'");
    if (opts.usePixelAsset && pInfo && pInfo.local_asset_path) {
      const src = (opts.assetBase || "/assets/oshi/mascots/") + pInfo.svg_file;
      return `<span data-oshi-slot="icon" data-icon-kind="pixel" data-icon-size="${size}"><img src="${src}" alt="${m.name_jp} mascot" loading="lazy" onerror="this.parentNode.innerHTML=&quot;${fallbackSvg}&quot;"></span>`;
    }
    if (slot.placeholder_crest_svg) {
      return `<span data-oshi-slot="icon" data-icon-kind="crest" data-icon-size="${size}">${slot.placeholder_crest_svg}</span>`;
    }
    if (pInfo) {
      const src = (opts.assetBase || "/assets/oshi/mascots/") + pInfo.svg_file;
      return `<span data-oshi-slot="icon" data-icon-kind="pixel" data-icon-size="${size}"><img src="${src}" alt="${m.name_jp} mascot" loading="lazy" onerror="this.parentNode.innerHTML=&quot;${fallbackSvg}&quot;"></span>`;
    }
    return "";
  }

  function highlightCardsByChannel(rootEl) {
    const container = rootEl || document;
    const st = loadState();
    const oshiSet = new Set(st.selectedOshis);
    if (st.primaryOshi && st.primaryOshi !== "none") oshiSet.add(st.primaryOshi);

    container.querySelectorAll("[data-channel-id]").forEach((card) => {
      const cid = card.getAttribute("data-channel-id");
      const mKey = channelToKey[cid];
      card.setAttribute("data-oshi-slot", "frame");
      if (mKey && oshiSet.has(mKey)) {
        card.setAttribute("data-oshi-spotlight", "true");
        if (st.mode === "layered") {
          card.setAttribute("data-oshi-scope", mKey);
          const vId = (st.variants && st.variants[mKey]) || "default";
          card.setAttribute("data-oshi-variant", vId);
        } else {
          card.removeAttribute("data-oshi-scope");
        }
      } else {
        card.removeAttribute("data-oshi-spotlight");
        card.removeAttribute("data-oshi-scope");
      }
    });
  }

  applyToDocument(loadState());

  global.HoloOshiEngine = {
    STORAGE_KEY,
    init,
    loadState,
    saveState,
    applyToDocument,
    createIconElement,
    renderIconHTML,
    highlightCardsByChannel,
    getRegistry: () => registry,
    getMember: (key) => membersByKey[key] || null,
    getMemberByChannel: (cid) => membersByKey[channelToKey[cid]] || null
  };
})(window);
