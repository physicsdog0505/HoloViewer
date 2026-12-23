/* HoloDocchi Home — Header ON AIR Badge & Live Sync Radio Section
 * Queries the 15s edge-cached /api/radio/rooms endpoint on load.
 * Shows the header ON AIR pill and home radio cards only when at least one room is live.
 */
(function () {
  "use strict";

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function renderHomeRadio(rooms) {
    const badge = document.getElementById("homeRadioOnAirBadge");
    const section = document.getElementById("home-radio-section");
    const grid = document.getElementById("home-radio");

    if (!Array.isArray(rooms) || rooms.length === 0) {
      if (badge) badge.hidden = true;
      if (section) section.hidden = true;
      return;
    }

    // 1. Header ON AIR badge
    if (badge) {
      const first = rooms[0];
      badge.href = rooms.length === 1 && first.id
        ? `/m/radio/${encodeURIComponent(first.id)}`
        : "/m/?tab=radio";
      const txtEl = badge.querySelector(".top-on-air-text");
      if (txtEl) {
        txtEl.textContent = rooms.length > 1 ? `ON AIR · ${rooms.length}` : "ON AIR";
      }
      const nowSong = first.now_playing && first.now_playing.title ? ` · ♪ ${first.now_playing.title}` : "";
      badge.title = `${first.title || "同步電台"}${nowSong}`;
      badge.hidden = false;
    }

    // 2. Home Live Radio Section below "現在直播中"
    if (section && grid) {
      grid.replaceChildren();
      for (const room of rooms.slice(0, 8)) {
        const card = el("a", "home-radio-card");
        card.href = `/m/radio/${encodeURIComponent(room.id)}`;

        const thumbWrap = el("div", "home-radio-thumb");
        const coverVid =
          (room.now_playing && room.now_playing.video_id) || room.cover_video_id || "";
        if (coverVid) {
          const img = el("img", "home-radio-img");
          img.src = `https://i.ytimg.com/vi/${encodeURIComponent(coverVid)}/mqdefault.jpg`;
          img.alt = room.title || "";
          img.loading = "lazy";
          thumbWrap.appendChild(img);
        }
        const isDj = room.mode === "dj_live";
        const modePill = el("span", "home-radio-pill" + (isDj ? " is-dj" : ""));
        modePill.appendChild(el("span", "top-on-air-dot"));
        modePill.appendChild(el("span", "", isDj ? "DJ 控場" : "24H 連播"));
        thumbWrap.appendChild(modePill);

        const listeners = Math.max(0, Number(room.listener_count || 0));
        if (listeners > 0) {
          thumbWrap.appendChild(el("span", "home-radio-count", `${listeners} 人收聽`));
        }

        const body = el("div", "home-radio-body");
        body.appendChild(el("div", "home-radio-title", room.title || "同步電台"));
        const npTitle = room.now_playing && room.now_playing.title
          ? `♪ ${room.now_playing.title}`
          : `${room.item_count || 0} 首純聽歌連播`;
        body.appendChild(el("div", "home-radio-sub", npTitle));

        card.append(thumbWrap, body);
        grid.appendChild(card);
      }
      section.hidden = false;
    }
  }

  async function initHomeRadio() {
    if (!document.getElementById("homeRadioOnAirBadge") && !document.getElementById("home-radio-section")) {
      return;
    }
    try {
      const res = await fetch("/api/radio/rooms", { credentials: "same-origin" });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.ok && Array.isArray(data.rooms)) {
        renderHomeRadio(data.rooms);
      }
    } catch {
      // Silently stay hidden on offline / error
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initHomeRadio);
  } else {
    initHomeRadio();
  }
})();
