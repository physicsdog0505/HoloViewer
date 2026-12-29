/* HoloDocchi Oshi Subtle Presence Layer (All 68 Members)
 * - Mounts non-intrusive 68-member delights across shared pages:
 *   1. Adaptive Pixel-Art (Dot-Matrix) Particle Layer in [data-oshi-slot="ambient"]
 *   2. Desktop Left Rail "推" icon -> active Oshi's 2D Pixel Mascot
 *   3. Mobile Bottom Dock "Home" icon -> active Oshi's 2D Pixel Mascot
 *   4. Left Rail Mascot Perch (floating 2D pixel companion + greeting bubble + 2-color switch)
 *   5. Bottom-Right Ambient Mascot Watermark (pointer-events: none)
 * - Safe DOM APIs only, strictly CSP-compliant.
 */
(function (global) {
  "use strict";

  const PIXEL_SPECS = [
    { x: 6,  y: 14, kind: "sparkle", c: "c1", dur: 17, delay: 0,  dx: 6,  dy: -14, op: 0.42 },
    { x: 14, y: 38, kind: "dot",     c: "c2", dur: 21, delay: -4, dx: -5, dy: -18, op: 0.36 },
    { x: 9,  y: 66, kind: "diamond", c: "c3", dur: 19, delay: -8, dx: 8,  dy: -16, op: 0.34 },
    { x: 19, y: 84, kind: "sparkle", c: "c2", dur: 23, delay: -3, dx: 5,  dy: -12, op: 0.32 },
    { x: 32, y: 10, kind: "dot",     c: "c1", dur: 20, delay: -6, dx: -6, dy: -10, op: 0.28 },
    { x: 48, y: 6,  kind: "diamond", c: "c2", dur: 24, delay: -9, dx: 7,  dy: -12, op: 0.26 },
    { x: 66, y: 12, kind: "dot",     c: "c3", dur: 18, delay: -2, dx: -7, dy: -14, op: 0.30 },
    { x: 82, y: 18, kind: "sparkle", c: "c1", dur: 16, delay: -5, dx: -8, dy: -16, op: 0.42 },
    { x: 92, y: 28, kind: "diamond", c: "c2", dur: 22, delay: -1, dx: -6, dy: -18, op: 0.36 },
    { x: 88, y: 48, kind: "dot",     c: "c1", dur: 19, delay: -7, dx: 6,  dy: -14, op: 0.34 },
    { x: 94, y: 64, kind: "sparkle", c: "c3", dur: 21, delay: -4, dx: -5, dy: -16, op: 0.38 },
    { x: 78, y: 78, kind: "dot",     c: "c2", dur: 25, delay: -10, dx: 7, dy: -12, op: 0.28 },
    { x: 62, y: 90, kind: "diamond", c: "c1", dur: 20, delay: -3, dx: -6, dy: -14, op: 0.26 },
    { x: 38, y: 92, kind: "sparkle", c: "c3", dur: 22, delay: -8, dx: 5,  dy: -12, op: 0.28 }
  ];

  // Cache original nav icon children so resetting to "none" restores them losslessly
  const originalMobileHomeNodes = new WeakMap();
  const originalRailOshiText = new WeakMap();
  const originalMusicHomeNodes = new WeakMap();

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function renderPixelParticles(memberKey) {
    const ambient = document.querySelector('[data-oshi-slot="ambient"]');
    if (!ambient) return;
    let layer = ambient.querySelector(".oshi-pixel-particles");
    if (!memberKey || memberKey === "none") {
      if (layer) layer.remove();
      return;
    }
    if (layer) return; // CSS variables automatically recolor all particles on member/variant switch!
    layer = el("div", "oshi-pixel-particles");
    layer.setAttribute("aria-hidden", "true");
    PIXEL_SPECS.forEach((p) => {
      const dot = el("span", `oshi-px oshi-px--${p.kind} oshi-px--${p.c}`);
      dot.style.left = `${p.x}%`;
      dot.style.top = `${p.y}%`;
      dot.style.setProperty("--px-dur", `${p.dur}s`);
      dot.style.setProperty("--px-delay", `${p.delay}s`);
      dot.style.setProperty("--px-dx", `${p.dx}px`);
      dot.style.setProperty("--px-dy", `${p.dy}px`);
      dot.style.setProperty("--px-op", String(p.op));
      layer.appendChild(dot);
    });
    ambient.appendChild(layer);
  }

  function renderAmbientWatermark(engine, memberKey) {
    const ambient = document.querySelector('[data-oshi-slot="ambient"]');
    if (!ambient) return;
    let wm = ambient.querySelector(".oshi-ambient-watermark");
    if (!memberKey || memberKey === "none") {
      if (wm) wm.remove();
      return;
    }
    const m = engine.getMember(memberKey);
    if (!m) {
      if (wm) wm.remove();
      return;
    }
    if (!wm) {
      wm = el("div", "oshi-ambient-watermark");
      wm.setAttribute("aria-hidden", "true");
      ambient.appendChild(wm);
    }
    wm.replaceChildren(engine.createIconElement(memberKey, { size: 48, usePixelAsset: true }));
    const icon = wm.firstElementChild;
    if (icon) {
      icon.removeAttribute("data-icon-size");
      icon.style.width = "100%";
      icon.style.height = "100%";
    }
  }

  function renderDesktopRailOshiIcon(engine, memberKey) {
    const oshiLinks = document.querySelectorAll('.client-rail .rail-nav a[href="/oshi/"] .rail-icon');
    oshiLinks.forEach((iconEl) => {
      if (!originalRailOshiText.has(iconEl)) {
        originalRailOshiText.set(iconEl, iconEl.textContent || "推");
      }
      if (!memberKey || memberKey === "none" || !engine.getMember(memberKey)) {
        iconEl.replaceChildren(document.createTextNode(originalRailOshiText.get(iconEl)));
        return;
      }
      const mascot = engine.createIconElement(memberKey, { size: 28, usePixelAsset: true });
      mascot.classList.add("oshi-nav-mascot");
      iconEl.replaceChildren(mascot);
    });
  }

  function renderMobileDockHomeMascot(engine, memberKey) {
    const homeLinks = document.querySelectorAll('.mobile-bottom-dock a[data-mobile-dock-route="home"]');
    homeLinks.forEach((linkEl) => {
      if (linkEl.classList.contains("is-talent-home")) return;
      if (!originalMobileHomeNodes.has(linkEl)) {
        const snapshot = Array.from(linkEl.childNodes).map((n) => n.cloneNode(true));
        originalMobileHomeNodes.set(linkEl, snapshot);
      }
      if (!memberKey || memberKey === "none" || !engine.getMember(memberKey)) {
        const restored = originalMobileHomeNodes.get(linkEl).map((n) => n.cloneNode(true));
        linkEl.replaceChildren(...restored);
        return;
      }
      const mascot = engine.createIconElement(memberKey, { size: 28, usePixelAsset: true });
      mascot.classList.add("oshi-dock-mascot");
      linkEl.replaceChildren(mascot);
    });
  }

  function renderMusicDockHomeMascot(engine, memberKey) {
    const homeIcons = document.querySelectorAll('.mz-bottom-dock a[data-music-dock-home="1"] .mz-dock-home-icon');
    homeIcons.forEach((iconEl) => {
      if (!originalMusicHomeNodes.has(iconEl)) {
        const snapshot = Array.from(iconEl.childNodes).map((n) => n.cloneNode(true));
        originalMusicHomeNodes.set(iconEl, snapshot);
      }
      if (!memberKey || memberKey === "none" || !engine.getMember(memberKey)) {
        const restored = originalMusicHomeNodes.get(iconEl).map((n) => n.cloneNode(true));
        iconEl.replaceChildren(...restored);
        return;
      }
      const mascot = engine.createIconElement(memberKey, { size: 20, usePixelAsset: true });
      mascot.classList.add("oshi-dock-mascot");
      iconEl.replaceChildren(mascot);
    });
  }

  function refreshPresence() {
    const engine = global.HoloOshiEngine;
    if (!engine || !engine.getRegistry()) return;
    const st = engine.loadState();
    renderPixelParticles(st.primaryOshi);
    renderAmbientWatermark(engine, st.primaryOshi);
    renderDesktopRailOshiIcon(engine, st.primaryOshi);
    renderMobileDockHomeMascot(engine, st.primaryOshi);
    renderMusicDockHomeMascot(engine, st.primaryOshi);
  }

  async function boot() {
    const engine = global.HoloOshiEngine;
    if (!engine) return;
    if (!engine.getRegistry()) {
      await engine.init({ registryUrl: "/assets/oshi/oshi-registry-all-68.json" });
    }
    refreshPresence();
    global.dispatchEvent(new CustomEvent("holodocchi:oshi-ready"));
    global.addEventListener("holodocchi:oshi-change", refreshPresence);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})(window);
