(function (global) {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const VIEWBOX_SIZE = 760;
  const CX = VIEWBOX_SIZE / 2;
  const CY = VIEWBOX_SIZE / 2;
  const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
  let instanceCounter = 0;

  function svgEl(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) {
          node.setAttribute(k, String(v));
        }
      }
    }
    return node;
  }

  function htmlEl(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function toIdSet(input) {
    if (input instanceof Set) return input;
    if (Array.isArray(input)) return new Set(input);
    return new Set();
  }

  function sanitizeHex(color) {
    const raw = String(color || "").trim();
    if (/^#[0-9a-fA-F]{3,8}$/.test(raw)) return raw;
    return "#6faec9";
  }

  function normalizeMember(raw) {
    return {
      ...raw,
      channel_id: String(raw.channel_id || ""),
      name: String(raw.name || raw.channel_name || raw.channel_id || "未知成員"),
      avatar_url: String(raw.avatar_url || raw.avatar || ""),
      accent: sanitizeHex(raw.accent || "#6faec9"),
      unit: String(raw.unit || ""),
      debut_date: String(raw.debut_date || ""),
    };
  }

  function getMetricNumber(stat) {
    if (!stat) return 0;
    const v = Number(stat.metric_value ?? stat.watch_seconds ?? stat.views ?? stat.videos ?? 0);
    return Number.isFinite(v) ? v : 0;
  }

  function defaultFormatValue(stat, formatValue) {
    if (!stat) return "";
    if (typeof formatValue === "function") {
      return String(formatValue(getMetricNumber(stat), stat) || "");
    }
    if (stat.formatted_value) return String(stat.formatted_value);
    const sec = Number(stat.watch_seconds ?? stat.metric_value ?? 0);
    if (!Number.isFinite(sec) || sec <= 0) return "0 分鐘";
    const mins = Math.round(sec / 60);
    if (mins < 60) return `${mins} 分鐘`;
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem > 0 ? `${hrs} 小時 ${rem} 分鐘` : `${hrs} 小時`;
  }

  function formatPercent(stat) {
    const p = Number(stat?.percentage || 0);
    if (!Number.isFinite(p)) return "0%";
    return `${p >= 10 ? p.toFixed(1).replace(/\.0$/, "") : p.toFixed(1)}%`;
  }

  function truncateLabel(name, maxUnits) {
    const clean = String(name || "").replace(/\s*Ch\.?$/i, "").trim();
    let units = 0;
    let out = "";
    for (const ch of clean) {
      const w = ch.charCodeAt(0) > 127 ? 1 : 0.6;
      if (units + w > maxUnits) {
        return out + "…";
      }
      out += ch;
      units += w;
    }
    return out;
  }

  function fourPointStarPath(x, y, outerR, innerR) {
    const pts = [];
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 - Math.PI / 2;
      const r = k % 2 === 0 ? outerR : innerR;
      pts.push(`${(x + Math.cos(a) * r).toFixed(1)},${(y + Math.sin(a) * r).toFixed(1)}`);
    }
    return `M${pts.join(" L")} Z`;
  }

  function debutTierIndex(m) {
    const yr = Number(String(m.debut_date || "").slice(0, 4));
    if (!Number.isFinite(yr) || yr <= 0) return 3;
    if (yr <= 2019) return 0;
    if (yr <= 2021) return 1;
    if (yr <= 2024) return 2;
    return 3;
  }

  function determineCoreCount(watched, statByCh) {
    const pctAt = (idx) => (watched[idx] ? Number(statByCh.get(watched[idx].channel_id)?.percentage || 0) : 0);
    if (watched.length === 0) return 0;
    if (watched.length === 1 || pctAt(0) >= 45) return 1;
    if (watched.length >= 2 && pctAt(0) + pctAt(1) >= 42 && pctAt(1) >= 14) return 2;
    if (watched.length >= 3 && pctAt(0) + pctAt(1) + pctAt(2) >= 52 && pctAt(2) >= 12) return 3;
    if (pctAt(0) >= 22) return 1;
    return 0;
  }

  function systemModeMeta(coreCount, watchedCount) {
    if (watchedCount === 0) return { key: "empty", label: "等待啟航" };
    if (coreCount === 1) return { key: "single", label: "單主推星系" };
    if (coreCount === 2) return { key: "binary", label: "雙主推星系" };
    if (coreCount === 3) return { key: "trinary", label: "三主推星系" };
    return { key: "dd", label: "DD 探索星團" };
  }

  function hashUnit(str, salt) {
    const s = `${str || ""}|${salt || 0}`;
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return ((h >>> 0) % 10000) / 10000;
  }

  function computeWatchedLayout(watched, statByCh, hasUnwatched) {
    const total = watched.length;
    const coreCount = determineCoreCount(watched, statByCh);
    const nodes = [];
    const orbitRadii = [];

    if (total === 0) {
      return { coreCount: 0, nodes, orbitRadii: [], maxWatchedR: 210 };
    }

    const rLimit = hasUnwatched ? 314 : 340;
    const coreScale = total >= 48 ? 0.88 : (total >= 32 ? 0.94 : 1);

    let coreOuterEdge = 0;
    if (coreCount === 1) {
      const r = Math.round(64 * coreScale);
      nodes.push({ m: watched[0], rankIdx: 0, x: CX - 8, y: CY - 6, radius: r, isCore: true, ringIdx: 0 });
      coreOuterEdge = r + 22;
    } else if (coreCount === 2) {
      const v0 = Math.max(1, getMetricNumber(statByCh.get(watched[0].channel_id)));
      const v1 = Math.max(1, getMetricNumber(statByCh.get(watched[1].channel_id)));
      const ratio = Math.min(1, v1 / v0);
      const r0 = Math.round(56 * coreScale);
      const r1 = Math.round((42 + ratio * 10) * coreScale);
      const dist = Math.round(52 * coreScale);
      const baseTilt = -0.42;
      nodes.push({
        m: watched[0],
        rankIdx: 0,
        x: CX + Math.cos(baseTilt) * (dist * 0.9),
        y: CY + Math.sin(baseTilt) * (dist * 0.9) - 3,
        radius: r0,
        isCore: true,
        ringIdx: 0,
      });
      nodes.push({
        m: watched[1],
        rankIdx: 1,
        x: CX + Math.cos(baseTilt + Math.PI) * (dist * 1.02),
        y: CY + Math.sin(baseTilt + Math.PI) * (dist * 1.02) + 4,
        radius: r1,
        isCore: true,
        ringIdx: 0,
      });
      coreOuterEdge = dist + r0 + 12;
    } else if (coreCount === 3) {
      const r = Math.round(45 * coreScale);
      const dist = Math.round(56 * coreScale);
      const angles = [-1.62, 0.35, 2.38];
      for (let i = 0; i < 3; i++) {
        const a = angles[i];
        const d = dist * (i === 0 ? 0.92 : i === 1 ? 1.06 : 1.0);
        nodes.push({
          m: watched[i],
          rankIdx: i,
          x: CX + Math.cos(a) * d,
          y: CY + Math.sin(a) * d,
          radius: Math.round(r * (i === 0 ? 1.08 : i === 1 ? 0.98 : 0.92)),
          isCore: true,
          ringIdx: 0,
        });
      }
      coreOuterEdge = dist + r + 16;
    }

    const rest = watched.slice(coreCount);
    const restCount = rest.length;
    if (restCount === 0) {
      return { coreCount, nodes, orbitRadii: [], maxWatchedR: Math.max(coreOuterEdge, 150) };
    }

    const maxRestMetric = Math.max(1, getMetricNumber(statByCh.get(rest[0].channel_id)));
    const minRestMetric = Math.max(0.01, getMetricNumber(statByCh.get(rest[restCount - 1].channel_id)));
    const logMax = Math.log1p(maxRestMetric);
    const logMin = Math.log1p(minRestMetric);
    const logSpan = Math.max(0.25, logMax - logMin);

    // Organic 3-arm spiral galaxy with dramatic size hierarchy & breathing voids
    const armBases = [-0.55, 1.58, 3.68];
    const minR = coreCount === 0 ? 18 : Math.max(coreOuterEdge + 12, 86);
    const maxR = rLimit - 14;

    rest.forEach((m, idx) => {
      const val = Math.max(0, getMetricNumber(statByCh.get(m.channel_id)));
      const tRank = restCount > 1 ? idx / (restCount - 1) : 0;
      const tMetric = Math.max(0, Math.min(1, (Math.log1p(val) - logMin) / logSpan));
      const weight = tMetric * 0.62 + (1 - tRank) * 0.38;

      // Strong visual contrast: close/high-watch stars ~28-31px, distant/occasional stars ~10.5-15px
      const densityScale = restCount > 45 ? 0.84 : (restCount > 28 ? 0.92 : 1.0);
      const rawRadius = (10.8 + Math.pow(weight, 1.35) * 20.2) * densityScale;
      const radius = Math.max(10.2, Math.min(31.5, rawRadius));

      const h1 = hashUnit(m.channel_id, 11);
      const h2 = hashUnit(m.channel_id, 29);
      const h3 = hashUnit(m.channel_id, 53);

      // Assign to one of 3 asymmetric spiral arms, with occasional stray stars bridging voids
      const armIdx = idx % 3;
      const radialProgress = Math.pow(tRank, 0.78);
      const radialJitter = (h1 - 0.5) * 58;
      const targetR = Math.max(
        minR + radius * 0.6,
        Math.min(maxR - radius, minR + radialProgress * (maxR - minR) + radialJitter)
      );

      // Spiral sweep + organic angular scatter (wider scatter for distant small stars)
      const spiralTwist = radialProgress * 1.45;
      const scatterSpan = 0.52 + radialProgress * 0.68;
      const angle = armBases[armIdx] + spiralTwist + (h2 - 0.5) * scatterSpan + (h3 > 0.82 ? 0.65 : 0);

      // Slight elliptical galaxy squash/stretch so it never feels like a rigid circle
      const ex = Math.cos(angle) * targetR * 1.04;
      const ey = Math.sin(angle) * targetR * 0.94;

      nodes.push({
        m,
        rankIdx: coreCount + idx,
        x: CX + ex,
        y: CY + ey,
        radius,
        isCore: false,
        ringIdx: weight > 0.58 ? 1 : (weight > 0.28 ? 2 : 3),
        targetR,
      });
    });

    const minPairGap = restCount > 45 ? 4.5 : (restCount > 24 ? 6.5 : 8.5);
    const minCoreDist = coreCount === 0 ? 0 : coreOuterEdge;

    for (let iter = 0; iter < 72; iter++) {
      let moved = false;
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          if (a.isCore && b.isCore) continue;
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          let dist = Math.hypot(dx, dy);
          const minDist = a.radius + b.radius + minPairGap;
          if (dist < minDist) {
            if (dist < 0.001) {
              const ang = (i * 1.7 + j * 2.3) % (Math.PI * 2);
              dx = Math.cos(ang);
              dy = Math.sin(ang);
              dist = 1;
            }
            const overlap = (minDist - dist) * 0.55;
            const ux = dx / dist;
            const uy = dy / dist;
            if (a.isCore) {
              b.x += ux * overlap * 2;
              b.y += uy * overlap * 2;
            } else if (b.isCore) {
              a.x -= ux * overlap * 2;
              a.y -= uy * overlap * 2;
            } else {
              a.x -= ux * overlap;
              a.y -= uy * overlap;
              b.x += ux * overlap;
              b.y += uy * overlap;
            }
            moved = true;
          }
        }
      }

      for (const n of nodes) {
        if (n.isCore) continue;
        const dx = n.x - CX;
        const dy = n.y - CY;
        const d = Math.hypot(dx, dy) || 1;
        const lo = minCoreDist + n.radius;
        const hi = rLimit - n.radius;
        if (d < lo) {
          n.x = CX + (dx / d) * lo;
          n.y = CY + (dy / d) * lo;
          moved = true;
        } else if (d > hi) {
          n.x = CX + (dx / d) * hi;
          n.y = CY + (dy / d) * hi;
          moved = true;
        }
      }

      if (!moved) break;
    }

    let maxWatchedR = coreOuterEdge;
    for (const n of nodes) {
      const edge = Math.hypot(n.x - CX, n.y - CY) + n.radius;
      if (edge > maxWatchedR) maxWatchedR = edge;
    }

    return { coreCount, nodes, orbitRadii, maxWatchedR };
  }

  function computeUnwatchedLayout(unwatched, maxWatchedR) {
    const points = [];
    if (unwatched.length === 0) return { points, ringRadii: [] };

    const bandStart = Math.max(252, Math.min(312, maxWatchedR + 20));
    const bandEnd = 354;
    const span = Math.max(18, bandEnd - bandStart);
    const tierCount = span >= 54 ? 4 : (span >= 32 ? 3 : 2);
    const ringRadii = [];
    for (let t = 0; t < tierCount; t++) {
      const frac = tierCount === 1 ? 0.5 : t / (tierCount - 1);
      ringRadii.push(bandStart + frac * span);
    }

    const buckets = ringRadii.map(() => []);
    for (const m of unwatched) {
      const idx = Math.min(tierCount - 1, Math.floor((debutTierIndex(m) / 4) * tierCount));
      buckets[idx].push(m);
    }

    buckets.forEach((members, bIdx) => {
      if (members.length === 0) return;
      members.sort((a, b) => String(a.debut_date || "9999").localeCompare(String(b.debut_date || "9999")));
      const baseR = ringRadii[bIdx];
      const offset = bIdx * 0.62 - Math.PI / 2;
      members.forEach((m, i) => {
        const seed = (bIdx + 1) * 37 + i * 19;
        const aJit = (((seed * 23) % 13) - 6) * 0.011;
        const rJit = (((seed * 41) % 11) - 5) * (span >= 40 ? 0.85 : 0.4);
        const angle = (i / Math.max(1, members.length)) * Math.PI * 2 + offset + aJit;
        const dist = Math.min(358, Math.max(bandStart - 2, baseR + rJit));
        points.push({
          m,
          x: CX + Math.cos(angle) * dist,
          y: CY + Math.sin(angle) * dist,
          ringIdx: bIdx,
          idx: i,
        });
      });
    });

    return { points, ringRadii };
  }

  function chooseLabelPlacement(node, allNodes) {
    const belowY = node.y + node.radius + 14;
    const aboveY = node.y - node.radius - 14;
    const pillHalfW = node.isCore ? 44 : 36;
    const pillHalfH = 10;

    function overlapScore(cy) {
      if (cy < 20 || cy > VIEWBOX_SIZE - 20) return 9999;
      let score = 0;
      for (const other of allNodes) {
        if (other === node) continue;
        const dx = Math.max(0, Math.abs(other.x - node.x) - pillHalfW);
        const dy = Math.max(0, Math.abs(other.y - cy) - pillHalfH);
        const d = Math.hypot(dx, dy);
        if (d < other.radius + 3) {
          score += (other.radius + 3 - d) * 10;
        }
      }
      return score;
    }

    const scoreBelow = overlapScore(belowY);
    const scoreAbove = overlapScore(aboveY);
    return scoreAbove + 1 < scoreBelow ? aboveY : belowY;
  }

  function render(container, options) {
    if (!container) return { destroy() {}, updateSelection() {} };
    const opts = options || {};
    const prefix = `mc-${++instanceCounter}`;
    const allMembersRaw = Array.isArray(opts.allMembers) ? opts.allMembers : [];
    const channels = Array.isArray(opts.channels) ? opts.channels : [];
    const favorites = toIdSet(opts.favorites);
    let selectedIds = toIdSet(opts.selectedChannelIds);
    const onSelectMember = typeof opts.onSelectMember === "function" ? opts.onSelectMember : null;
    const formatValue = opts.formatValue;
    const showSystemBadge = opts.showSystemBadge !== false;

    const statByCh = new Map();
    for (const c of channels) {
      if (c && c.channel_id) statByCh.set(String(c.channel_id), c);
    }

    const rosterMap = new Map();
    for (const m of allMembersRaw) {
      if (!m || !m.channel_id) continue;
      const norm = normalizeMember(m);
      rosterMap.set(norm.channel_id, norm);
    }
    for (const c of channels) {
      if (!c || !c.channel_id) continue;
      const cid = String(c.channel_id);
      if (!rosterMap.has(cid)) {
        rosterMap.set(cid, normalizeMember({
          channel_id: cid,
          name: c.channel_name || cid,
          avatar_url: c.avatar_url || c.avatar || "",
          accent: c.accent || "#6faec9",
        }));
      }
    }

    const roster = Array.from(rosterMap.values());
    const watched = roster
      .filter((m) => statByCh.has(m.channel_id))
      .sort((a, b) => getMetricNumber(statByCh.get(b.channel_id)) - getMetricNumber(statByCh.get(a.channel_id)));
    const unwatched = roster.filter((m) => !statByCh.has(m.channel_id));

    const { coreCount, nodes, orbitRadii, maxWatchedR } = computeWatchedLayout(watched, statByCh, unwatched.length > 0);
    const { points: unwatchedPoints, ringRadii: outerRingRadii } = computeUnwatchedLayout(unwatched, maxWatchedR);
    const mode = systemModeMeta(coreCount, watched.length);

    container.replaceChildren();
    const root = htmlEl("div", "mc-root");
    const stage = htmlEl("div", "mc-stage");
    root.appendChild(stage);

    const svg = svgEl("svg", {
      class: "mc-svg",
      viewBox: `0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`,
      role: "img",
      "aria-label": opts.ariaLabel || `Hololive 成員探索星圖，已探索 ${watched.length} 位成員`,
    });

    const defs = svgEl("defs");

    const nebulaA = svgEl("radialGradient", { id: `${prefix}-nebula-a`, cx: "50%", cy: "50%", r: "50%" });
    nebulaA.appendChild(svgEl("stop", { offset: "0%", "stop-color": "var(--mc-nebula-a)", "stop-opacity": "0.95" }));
    nebulaA.appendChild(svgEl("stop", { offset: "48%", "stop-color": "var(--mc-nebula-a)", "stop-opacity": "0.38" }));
    nebulaA.appendChild(svgEl("stop", { offset: "100%", "stop-color": "var(--mc-nebula-a)", "stop-opacity": "0" }));
    defs.appendChild(nebulaA);

    const nebulaB = svgEl("radialGradient", { id: `${prefix}-nebula-b`, cx: "50%", cy: "50%", r: "50%" });
    nebulaB.appendChild(svgEl("stop", { offset: "0%", "stop-color": "var(--mc-nebula-b)", "stop-opacity": "0.9" }));
    nebulaB.appendChild(svgEl("stop", { offset: "52%", "stop-color": "var(--mc-nebula-b)", "stop-opacity": "0.32" }));
    nebulaB.appendChild(svgEl("stop", { offset: "100%", "stop-color": "var(--mc-nebula-b)", "stop-opacity": "0" }));
    defs.appendChild(nebulaB);

    const nebulaC = svgEl("radialGradient", { id: `${prefix}-nebula-c`, cx: "50%", cy: "50%", r: "50%" });
    nebulaC.appendChild(svgEl("stop", { offset: "0%", "stop-color": "var(--mc-nebula-c, var(--mc-nebula-a))", "stop-opacity": "0.85" }));
    nebulaC.appendChild(svgEl("stop", { offset: "55%", "stop-color": "var(--mc-nebula-c, var(--mc-nebula-a))", "stop-opacity": "0.25" }));
    nebulaC.appendChild(svgEl("stop", { offset: "100%", "stop-color": "var(--mc-nebula-c, var(--mc-nebula-a))", "stop-opacity": "0" }));
    defs.appendChild(nebulaC);

    const pinGrad = svgEl("radialGradient", { id: `${prefix}-pin-glow` });
    pinGrad.appendChild(svgEl("stop", { offset: "0%", "stop-color": "var(--mc-star-ink)", "stop-opacity": "0.85" }));
    pinGrad.appendChild(svgEl("stop", { offset: "45%", "stop-color": "var(--mc-star-ink)", "stop-opacity": "0.24" }));
    pinGrad.appendChild(svgEl("stop", { offset: "100%", "stop-color": "var(--mc-star-ink)", "stop-opacity": "0" }));
    defs.appendChild(pinGrad);

    svg.appendChild(defs);

    const backdropG = svgEl("g", { class: "mc-backdrop", "aria-hidden": "true" });
    // Unbounded, organically overlapping feathered nebula clouds (zero circular/box edge)
    backdropG.appendChild(svgEl("ellipse", {
      cx: CX - 86, cy: CY - 58, rx: 320, ry: 220,
      transform: `rotate(-24 ${CX - 86} ${CY - 58})`,
      fill: `url(#${prefix}-nebula-a)`,
    }));
    backdropG.appendChild(svgEl("ellipse", {
      cx: CX + 94, cy: CY + 64, rx: 310, ry: 210,
      transform: `rotate(18 ${CX + 94} ${CY + 64})`,
      fill: `url(#${prefix}-nebula-b)`,
    }));
    backdropG.appendChild(svgEl("ellipse", {
      cx: CX + 18, cy: CY - 14, rx: 240, ry: 170,
      transform: `rotate(-8 ${CX + 18} ${CY - 14})`,
      fill: `url(#${prefix}-nebula-c)`,
    }));

    const bgStarsG = svgEl("g", { class: "mc-bg-stars", "aria-hidden": "true" });
    for (let s = 0; s < 86; s++) {
      const angle = s * GOLDEN_ANGLE + (s % 5) * 0.13;
      const dist = 36 + Math.sqrt((s + 1) / 86) * 334;
      const sx = CX + Math.cos(angle) * dist;
      const sy = CY + Math.sin(angle) * dist;
      const sr = s % 13 === 0 ? 1.8 : (s % 4 === 0 ? 1.1 : 0.65);
      bgStarsG.appendChild(svgEl("circle", {
        cx: sx.toFixed(1),
        cy: sy.toFixed(1),
        r: sr.toFixed(2),
        fill: "var(--mc-star-ink)",
        "fill-opacity": (0.12 + (s % 5) * 0.09).toFixed(2),
        class: s % 5 === 0 ? "mc-twinkle" : "",
      }));
    }
    backdropG.appendChild(bgStarsG);

    svg.appendChild(backdropG);

    const linesG = svgEl("g", { class: "mc-filaments", "aria-hidden": "true" });
    const filamentByChannel = new Map();
    const animatedFilaments = [];
    const animatedCoreBonds = [];
    const coreNodes = nodes.filter((n) => n.isCore);
    const outerNodes = nodes.filter((n) => !n.isCore);

    if (coreNodes.length >= 2) {
      for (let i = 0; i < coreNodes.length; i++) {
        const a = coreNodes[i];
        const b = coreNodes[(i + 1) % coreNodes.length];
        const bondLine = svgEl("line", {
          class: "mc-core-bond",
          x1: a.x.toFixed(1),
          y1: a.y.toFixed(1),
          x2: b.x.toFixed(1),
          y2: b.y.toFixed(1),
          stroke: "var(--mc-ring-ink)",
          "stroke-opacity": "0.3",
          "stroke-width": "1.1",
          "stroke-dasharray": "4 4",
        });
        linesG.appendChild(bondLine);
        animatedCoreBonds.push({ line: bondLine, a, b });
      }
    }

    for (const n of outerNodes) {
      let anchorNode = null;
      let anchorX = CX;
      let anchorY = CY;
      if (coreNodes.length > 0) {
        let best = coreNodes[0];
        let bestD = Infinity;
        for (const c of coreNodes) {
          const d = Math.hypot(n.x - c.x, n.y - c.y);
          if (d < bestD) {
            bestD = d;
            best = c;
          }
        }
        anchorNode = best;
        anchorX = best.x;
        anchorY = best.y;
      }
      const line = svgEl("line", {
        class: "mc-filament",
        "data-channel-id": n.m.channel_id,
        x1: anchorX.toFixed(1),
        y1: anchorY.toFixed(1),
        x2: n.x.toFixed(1),
        y2: n.y.toFixed(1),
        stroke: n.m.accent,
        "stroke-opacity": n.ringIdx === 1 ? "0.2" : "0.09",
        "stroke-width": n.ringIdx === 1 ? "0.9" : "0.65",
      });
      linesG.appendChild(line);
      filamentByChannel.set(n.m.channel_id, line);
      animatedFilaments.push({ line, node: n, anchor: anchorNode });
    }

    svg.appendChild(linesG);

    const tooltip = htmlEl("div", "mc-tooltip");
    tooltip.setAttribute("role", "tooltip");
    tooltip.hidden = true;
    stage.appendChild(tooltip);

    let activeHoverId = null;
    const nodeElByChannel = new Map();

    function setHighlightedChannel(cid) {
      if (activeHoverId && filamentByChannel.has(activeHoverId)) {
        const prevLine = filamentByChannel.get(activeHoverId);
        prevLine.classList.remove("is-active");
      }
      activeHoverId = cid || null;
      if (activeHoverId && filamentByChannel.has(activeHoverId)) {
        const nextLine = filamentByChannel.get(activeHoverId);
        nextLine.classList.add("is-active");
      }
    }

    function showTooltip(member, stat, svgX, svgY) {
      const isFav = favorites.has(member.channel_id);
      tooltip.replaceChildren();
      tooltip.style.setProperty("--mc-tip-accent", member.accent);

      const head = htmlEl("div", "mc-tip-head");
      if (member.avatar_url) {
        const img = htmlEl("img", "mc-tip-avatar");
        img.src = member.avatar_url;
        img.alt = "";
        img.decoding = "async";
        head.appendChild(img);
      } else {
        const fb = htmlEl("span", "mc-tip-avatar-fb", member.name.slice(0, 2));
        fb.style.background = member.accent;
        head.appendChild(fb);
      }

      const titleWrap = htmlEl("div", "mc-tip-titles");
      const nameRow = htmlEl("div", "mc-tip-name-row");
      nameRow.appendChild(htmlEl("strong", "mc-tip-name", member.name));
      if (isFav) {
        nameRow.appendChild(htmlEl("span", "mc-tip-fav", "★ 已關注"));
      }
      titleWrap.appendChild(nameRow);
      if (member.unit) {
        titleWrap.appendChild(htmlEl("div", "mc-tip-unit", member.unit));
      }
      head.appendChild(titleWrap);
      tooltip.appendChild(head);

      const metricRow = htmlEl("div", "mc-tip-metric");
      if (stat) {
        metricRow.appendChild(htmlEl("span", "mc-tip-pct", formatPercent(stat)));
        metricRow.appendChild(htmlEl("span", "mc-tip-val", defaultFormatValue(stat, formatValue)));
      } else {
        metricRow.appendChild(htmlEl("span", "mc-tip-unexplored", "尚未探索 · 點擊查看或關注"));
      }
      tooltip.appendChild(metricRow);

      tooltip.hidden = false;

      const stageRect = stage.getBoundingClientRect();
      const tipW = tooltip.offsetWidth || 210;
      const tipH = tooltip.offsetHeight || 74;
      const px = (svgX / VIEWBOX_SIZE) * stageRect.width;
      const py = (svgY / VIEWBOX_SIZE) * stageRect.height;

      let left = px - tipW / 2;
      left = Math.max(10, Math.min(stageRect.width - tipW - 10, left));
      let top = py - tipH - 18;
      if (top < 10) {
        top = Math.min(stageRect.height - tipH - 10, py + 22);
      }
      tooltip.style.left = `${Math.round(left)}px`;
      tooltip.style.top = `${Math.round(top)}px`;
    }

    function hideTooltip() {
      tooltip.hidden = true;
      setHighlightedChannel(null);
    }

    const unwatchedG = svgEl("g", { class: "mc-unwatched-layer" });
    for (const pt of unwatchedPoints) {
      const m = pt.m;
      const isFav = favorites.has(m.channel_id);
      const isSel = selectedIds.has(m.channel_id);
      const g = svgEl("g", {
        class: `bubble-node mc-unwatched-star${isFav ? " is-fav" : ""}${isSel ? " is-selected" : ""}`,
        tabindex: "0",
        role: "button",
        "data-channel-id": m.channel_id,
        "aria-pressed": String(isSel),
        "aria-label": `${m.name}${m.unit ? `（${m.unit}）` : ""}，尚未探索${isFav ? "，已關注" : ""}`,
      });

      g.appendChild(svgEl("circle", {
        cx: pt.x.toFixed(1),
        cy: pt.y.toFixed(1),
        r: "11",
        fill: "transparent",
      }));

      g.appendChild(svgEl("circle", {
        cx: pt.x.toFixed(1),
        cy: pt.y.toFixed(1),
        r: isFav ? "6.6" : (pt.idx % 3 === 0 ? "5.2" : "4.2"),
        fill: isFav ? m.accent : `url(#${prefix}-pin-glow)`,
        "fill-opacity": isFav ? "0.34" : "0.85",
      }));

      if (isFav || pt.idx % 3 === 0) {
        const fl = isFav ? 5.6 : 4.0;
        g.appendChild(svgEl("line", {
          x1: (pt.x - fl).toFixed(1),
          y1: pt.y.toFixed(1),
          x2: (pt.x + fl).toFixed(1),
          y2: pt.y.toFixed(1),
          stroke: isFav ? "#f5d076" : "var(--mc-star-ink)",
          "stroke-opacity": isFav ? "0.88" : "0.36",
          "stroke-width": "0.65",
        }));
        g.appendChild(svgEl("line", {
          x1: pt.x.toFixed(1),
          y1: (pt.y - fl).toFixed(1),
          x2: pt.x.toFixed(1),
          y2: (pt.y + fl).toFixed(1),
          stroke: isFav ? "#f5d076" : "var(--mc-star-ink)",
          "stroke-opacity": isFav ? "0.88" : "0.36",
          "stroke-width": "0.65",
        }));
      }

      g.appendChild(svgEl("circle", {
        cx: pt.x.toFixed(1),
        cy: pt.y.toFixed(1),
        r: isFav ? "2.4" : (pt.idx % 2 === 0 ? "1.8" : "1.4"),
        fill: isFav ? "#f5d076" : "var(--mc-star-ink)",
        "fill-opacity": isFav ? "0.98" : "0.78",
      }));

      const titleEl = svgEl("title");
      titleEl.textContent = `${m.name}${m.unit ? ` · ${m.unit}` : ""}（尚未探索）`;
      g.appendChild(titleEl);

      const activate = () => {
        if (onSelectMember) onSelectMember(m, null);
      };
      g.addEventListener("click", activate);
      g.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          activate();
        }
      });
      g.addEventListener("pointerenter", (e) => {
        if (e.pointerType !== "touch") {
          showTooltip(m, null, pt.x, pt.y);
        }
      });
      g.addEventListener("pointerleave", hideTooltip);
      g.addEventListener("focus", () => showTooltip(m, null, pt.x, pt.y));
      g.addEventListener("blur", hideTooltip);

      nodeElByChannel.set(m.channel_id, g);
      unwatchedG.appendChild(g);
    }
    svg.appendChild(unwatchedG);

    const watchedG = svgEl("g", { class: "mc-watched-layer" });
    const labelsG = svgEl("g", { class: "mc-labels-layer", "aria-hidden": "true" });
    const permanentLabelCutoff = watched.length <= 7 ? watched.length : Math.max(coreCount, 6);
    const animatedNodes = [];

    const drawOrder = [...outerNodes, ...coreNodes];
    for (const n of drawOrder) {
      const m = n.m;
      const st = statByCh.get(m.channel_id);
      const isFav = favorites.has(m.channel_id);
      const isSel = selectedIds.has(m.channel_id);
      const r = n.radius;

      const g = svgEl("g", {
        class: `bubble-node mc-watched-star${n.isCore ? " is-core" : ""}${isFav ? " is-fav" : ""}${isSel ? " is-selected" : ""}`,
        tabindex: "0",
        role: "button",
        "data-channel-id": m.channel_id,
        "aria-pressed": String(isSel),
        "aria-label": `${m.name}，佔比 ${formatPercent(st)}，${defaultFormatValue(st, formatValue)}${isFav ? "，已關注" : ""}`,
      });
      g.style.setProperty("--mc-accent", m.accent);
      g.style.transformOrigin = `${n.x.toFixed(1)}px ${n.y.toFixed(1)}px`;

      const haloId = `${prefix}-halo-${n.rankIdx}`;
      const haloGrad = svgEl("radialGradient", { id: haloId });
      haloGrad.appendChild(svgEl("stop", { offset: "0%", "stop-color": m.accent, "stop-opacity": n.isCore ? "0.34" : "0.2" }));
      haloGrad.appendChild(svgEl("stop", { offset: "62%", "stop-color": m.accent, "stop-opacity": n.isCore ? "0.1" : "0.04" }));
      haloGrad.appendChild(svgEl("stop", { offset: "100%", "stop-color": m.accent, "stop-opacity": "0" }));
      defs.appendChild(haloGrad);

      g.appendChild(svgEl("circle", {
        class: n.isCore ? "mc-core-aura" : "mc-node-aura",
        cx: n.x.toFixed(1),
        cy: n.y.toFixed(1),
        r: (r + (n.isCore ? 18 : 7)).toFixed(1),
        fill: `url(#${haloId})`,
      }));

      if (n.isCore) {
        g.appendChild(svgEl("circle", {
          cx: n.x.toFixed(1),
          cy: n.y.toFixed(1),
          r: (r + 5.5).toFixed(1),
          fill: "none",
          stroke: m.accent,
          "stroke-opacity": "0.45",
          "stroke-width": "1",
          "stroke-dasharray": "3 3",
        }));
        const gx = n.x + Math.cos(-Math.PI / 4) * (r + 6);
        const gy = n.y + Math.sin(-Math.PI / 4) * (r + 6);
        g.appendChild(svgEl("path", {
          d: fourPointStarPath(gx, gy, 5.4, 1.3),
          fill: "#ffffff",
          "fill-opacity": "0.95",
          class: "mc-twinkle",
        }));
      }

      g.appendChild(svgEl("circle", {
        class: "mc-select-ring",
        cx: n.x.toFixed(1),
        cy: n.y.toFixed(1),
        r: (r + 4.5).toFixed(1),
        fill: "none",
        stroke: m.accent,
        "stroke-width": "2.4",
      }));

      g.appendChild(svgEl("circle", {
        cx: n.x.toFixed(1),
        cy: n.y.toFixed(1),
        r: r.toFixed(1),
        fill: m.accent,
        "fill-opacity": m.avatar_url ? "0.24" : "0.85",
      }));

      if (m.avatar_url) {
        const clipId = `${prefix}-clip-${n.rankIdx}`;
        const clip = svgEl("clipPath", { id: clipId });
        clip.appendChild(svgEl("circle", { cx: n.x.toFixed(1), cy: n.y.toFixed(1), r: r.toFixed(1) }));
        defs.appendChild(clip);

        g.appendChild(svgEl("image", {
          href: m.avatar_url,
          x: (n.x - r).toFixed(1),
          y: (n.y - r).toFixed(1),
          width: (r * 2).toFixed(1),
          height: (r * 2).toFixed(1),
          preserveAspectRatio: "xMidYMid slice",
          "clip-path": `url(#${clipId})`,
        }));
      } else {
        const initTxt = svgEl("text", {
          x: n.x.toFixed(1),
          y: (n.y + 4).toFixed(1),
          "text-anchor": "middle",
          fill: "#ffffff",
          "font-size": Math.max(9, Math.round(r * 0.44)).toString(),
          "font-weight": "700",
        });
        initTxt.textContent = m.name.slice(0, 2);
        g.appendChild(initTxt);
      }

      g.appendChild(svgEl("circle", {
        cx: n.x.toFixed(1),
        cy: n.y.toFixed(1),
        r: r.toFixed(1),
        fill: "none",
        stroke: isFav ? "#f5d076" : m.accent,
        "stroke-opacity": isFav ? "0.96" : "0.86",
        "stroke-width": isFav ? (n.isCore ? "2.6" : "2.1") : (n.isCore ? "2.0" : "1.4"),
      }));

      if (isFav) {
        const bx = n.x + Math.cos(-Math.PI * 0.24) * r;
        const by = n.y + Math.sin(-Math.PI * 0.24) * r;
        g.appendChild(svgEl("circle", {
          cx: bx.toFixed(1),
          cy: by.toFixed(1),
          r: n.isCore ? "7" : "5.2",
          fill: "#f5d076",
          stroke: "var(--mc-bg-deep)",
          "stroke-width": "1.2",
        }));
        g.appendChild(svgEl("path", {
          d: fourPointStarPath(bx, by, n.isCore ? 4.3 : 3.2, n.isCore ? 1.4 : 1.1),
          fill: "#2c1e05",
        }));
      }

      const titleEl = svgEl("title");
      titleEl.textContent = `${m.name}：${formatPercent(st)}（${defaultFormatValue(st, formatValue)}）— 點擊篩選趨勢`;
      g.appendChild(titleEl);

      const activate = () => {
        if (onSelectMember) onSelectMember(m, st);
      };
      g.addEventListener("click", activate);
      g.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          activate();
        }
      });
      g.addEventListener("pointerenter", (e) => {
        setHighlightedChannel(m.channel_id);
        if (e.pointerType !== "touch") {
          showTooltip(m, st, n._curX ?? n.x, n._curY ?? n.y);
        }
      });
      g.addEventListener("pointerleave", hideTooltip);
      g.addEventListener("focus", () => {
        setHighlightedChannel(m.channel_id);
        showTooltip(m, st, n._curX ?? n.x, n._curY ?? n.y);
      });
      g.addEventListener("blur", hideTooltip);

      const driftWrap = svgEl("g", { class: "mc-drift-wrap" });
      driftWrap.appendChild(g);
      nodeElByChannel.set(m.channel_id, g);
      watchedG.appendChild(driftWrap);

      let labelWrap = null;
      if (n.rankIdx < permanentLabelCutoff) {
        const labelText = truncateLabel(m.name, n.isCore ? 7 : 5.5);
        const labelY = chooseLabelPlacement(n, nodes);
        const fontSize = n.isCore ? 12.5 : 11;
        const approxW = Math.max(44, labelText.length * (fontSize * 0.92) + 16);
        const pillH = n.isCore ? 21 : 18.5;
        const pillG = svgEl("g", { class: `mc-label-pill${n.isCore ? " is-core" : ""}` });
        pillG.appendChild(svgEl("rect", {
          x: (n.x - approxW / 2).toFixed(1),
          y: (labelY - pillH / 2).toFixed(1),
          width: approxW.toFixed(1),
          height: pillH.toFixed(1),
          rx: (pillH / 2).toFixed(1),
        }));
        const txt = svgEl("text", {
          x: n.x.toFixed(1),
          y: (labelY + (n.isCore ? 4.2 : 3.8)).toFixed(1),
          "text-anchor": "middle",
          "font-size": String(fontSize),
          "font-weight": n.isCore ? "700" : "600",
        });
        txt.textContent = labelText;
        pillG.appendChild(txt);
        labelsG.appendChild(pillG);
        labelWrap = pillG;
      }

      const rx = n.x - CX;
      const ry = n.y - CY;
      const dist = Math.hypot(rx, ry);
      const baseAngle = Math.atan2(ry, rx);
      // Keplerian-inspired differential angular speed (rad/s): inner orbits gently faster, outer slower
      const normDist = Math.min(1, dist / 330);
      const omega = n.isCore
        ? 0.032
        : 0.028 - normDist * 0.018;
      n._dx = 0;
      n._dy = 0;
      n._curX = n.x;
      n._curY = n.y;
      animatedNodes.push({
        node: n,
        wrap: driftWrap,
        labelWrap,
        baseAngle,
        dist,
        omega,
        sepX: 0,
        sepY: 0,
      });
    }

    if (watched.length === 0) {
      const emptyG = svgEl("g", { class: "mc-empty-center", "aria-hidden": "true" });
      emptyG.appendChild(svgEl("path", {
        d: fourPointStarPath(CX, CY - 14, 14, 3.5),
        fill: "var(--mc-ring-ink)",
        "fill-opacity": "0.4",
      }));
      const emptyTxt = svgEl("text", {
        x: CX,
        y: CY + 20,
        "text-anchor": "middle",
        fill: "var(--mc-text-muted)",
        "font-size": "14",
        "font-weight": "600",
      });
      emptyTxt.textContent = "點開任意直播，點亮你的第一顆星";
      emptyG.appendChild(emptyTxt);
      watchedG.appendChild(emptyG);
    }

    svg.appendChild(watchedG);
    svg.appendChild(labelsG);
    stage.appendChild(svg);

    if (watched.length > permanentLabelCutoff) {
      const hint = htmlEl("div", "mc-stage-hint", "滑鼠移至或點選任意頭像查看詳細數據與疊加趨勢");
      root.appendChild(hint);
    }

    container.appendChild(root);

    // Smooth Keplerian differential orbital rotation (inner faster, outer slower, faces stay upright, zero random wobble)
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let destroyed = false;
    let lastNow = performance.now();
    let elapsedSec = 0;
    let isHoveringStage = false;

    function onStagePointerEnter() { isHoveringStage = true; }
    function onStagePointerLeave() { isHoveringStage = false; }
    stage.addEventListener("pointerenter", onStagePointerEnter, { passive: true });
    stage.addEventListener("pointerleave", onStagePointerLeave, { passive: true });

    function tick(now) {
      if (destroyed) return;
      const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;
      if (document.hidden) {
        rafId = requestAnimationFrame(tick);
        return;
      }
      // Gently slow rotation when pointer is inspecting a star so clicking is effortless
      const timeScale = isHoveringStage ? 0.28 : 1.0;
      elapsedSec += dt * timeScale;

      // Subtle background starfield drift (even slower than outer watched stars)
      const bgDeg = (elapsedSec * 0.0042 * 180) / Math.PI;
      const unwatchedDeg = (elapsedSec * 0.0068 * 180) / Math.PI;
      bgStarsG.setAttribute("transform", `rotate(${bgDeg.toFixed(3)} ${CX} ${CY})`);
      unwatchedG.setAttribute("transform", `rotate(${unwatchedDeg.toFixed(3)} ${CX} ${CY})`);

      // 1. 3D tilted orbital plane (gentle perspective squash on Y + true Z-depth scale/opacity)
      const Y_TILT = 0.84;
      for (let i = 0; i < animatedNodes.length; i++) {
        const item = animatedNodes[i];
        const a = item.baseAngle + elapsedSec * item.omega;
        const sinA = Math.sin(a);
        const cosA = Math.cos(a);
        item.depthZ = item.node.isCore ? sinA * 0.25 : sinA;
        item.tx = CX + cosA * item.dist;
        item.ty = CY + sinA * item.dist * Y_TILT;
        item.sepX *= 0.88;
        item.sepY *= 0.88;
      }

      // 2. Soft collision-avoidance glide so faster inner stars never clip slower outer stars
      const pad = 5;
      for (let i = 0; i < animatedNodes.length; i++) {
        const A = animatedNodes[i];
        const ax = A.tx + A.sepX;
        const ay = A.ty + A.sepY;
        for (let j = i + 1; j < animatedNodes.length; j++) {
          const B = animatedNodes[j];
          if (A.node.isCore && B.node.isCore) continue;
          const bx = B.tx + B.sepX;
          const by = B.ty + B.sepY;
          const dx = bx - ax;
          const dy = by - ay;
          const d = Math.hypot(dx, dy);
          const minD = A.node.radius + B.node.radius + pad;
          if (d < minD && d > 0.001) {
            const push = (minD - d) * 0.35;
            const ux = dx / d;
            const uy = dy / d;
            if (A.node.isCore) {
              B.sepX += ux * push;
              B.sepY += uy * push;
            } else if (B.node.isCore) {
              A.sepX -= ux * push;
              A.sepY -= uy * push;
            } else {
              A.sepX -= ux * push * 0.5;
              A.sepY -= uy * push * 0.5;
              B.sepX += ux * push * 0.5;
              B.sepY += uy * push * 0.5;
            }
          }
        }
      }

      // 3. Apply upright 3D-depth translations + perspective scale & atmospheric opacity
      for (let i = 0; i < animatedNodes.length; i++) {
        const item = animatedNodes[i];
        const cx = item.tx + item.sepX;
        const cy = item.ty + item.sepY;
        const z = item.depthZ || 0;
        const depthScale = item.node.isCore
          ? 1 + z * 0.04
          : 1 + z * 0.13;
        const depthOpacity = item.node.isCore
          ? 1
          : Math.max(0.72, Math.min(1, 0.88 + z * 0.14));
        const dx = cx - item.node.x;
        const dy = cy - item.node.y;
        item.node._dx = dx;
        item.node._dy = dy;
        item.node._curX = cx;
        item.node._curY = cy;
        const tf = `translate(${cx.toFixed(2)},${cy.toFixed(2)}) scale(${depthScale.toFixed(3)}) translate(${(-item.node.x).toFixed(2)},${(-item.node.y).toFixed(2)})`;
        item.wrap.setAttribute("transform", tf);
        item.wrap.setAttribute("opacity", depthOpacity.toFixed(3));
        if (item.labelWrap) {
          const ltf = `translate(${dx.toFixed(2)},${dy.toFixed(2)})`;
          item.labelWrap.setAttribute("transform", ltf);
          item.labelWrap.setAttribute("opacity", Math.max(0.78, depthOpacity).toFixed(3));
        }
      }

      for (let i = 0; i < animatedCoreBonds.length; i++) {
        const b = animatedCoreBonds[i];
        b.line.setAttribute("x1", (b.a._curX ?? b.a.x).toFixed(1));
        b.line.setAttribute("y1", (b.a._curY ?? b.a.y).toFixed(1));
        b.line.setAttribute("x2", (b.b._curX ?? b.b.x).toFixed(1));
        b.line.setAttribute("y2", (b.b._curY ?? b.b.y).toFixed(1));
      }

      for (let i = 0; i < animatedFilaments.length; i++) {
        const f = animatedFilaments[i];
        const ax = f.anchor ? (f.anchor._curX ?? f.anchor.x) : CX;
        const ay = f.anchor ? (f.anchor._curY ?? f.anchor.y) : CY;
        f.line.setAttribute("x1", ax.toFixed(1));
        f.line.setAttribute("y1", ay.toFixed(1));
        f.line.setAttribute("x2", (f.node._curX ?? f.node.x).toFixed(1));
        f.line.setAttribute("y2", (f.node._curY ?? f.node.y).toFixed(1));
      }

      rafId = requestAnimationFrame(tick);
    }

    if (!prefersReduced && animatedNodes.length > 0) {
      rafId = requestAnimationFrame(tick);
    }

    function updateSelection(nextIds) {
      selectedIds = toIdSet(nextIds);
      for (const [cid, el] of nodeElByChannel.entries()) {
        const on = selectedIds.has(cid);
        el.classList.toggle("is-selected", on);
        el.setAttribute("aria-pressed", String(on));
      }
    }

    function destroy() {
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      stage.removeEventListener("pointerenter", onStagePointerEnter);
      stage.removeEventListener("pointerleave", onStagePointerLeave);
      hideTooltip();
      container.replaceChildren();
    }

    return { destroy, updateSelection };
  }

  global.HoloMeConstellation = {
    render,
    _computeWatchedLayout: computeWatchedLayout,
    _determineCoreCount: determineCoreCount,
  };
})(typeof window !== "undefined" ? window : globalThis);
