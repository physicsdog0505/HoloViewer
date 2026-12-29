(() => {
  "use strict";
  const story = window.AyameChronicleStory;
  if (!story || document.getElementById("ayIntroOverlay")) return;
  const {RAW_BEATS,MEDIA,OPENING_WIND,WIND_LEAF_SPECS,HERO_TILE_MAP,UI_I18N,
    CREDITS_ERAS_I18N,parseDay,formatDay,ORIGIN_DAY,TOTAL_DAYS,clamp,lerp,hash01,smoothstep,chronoAccelEase} = story;
  const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const preview = document.body.hasAttribute("data-chronicle-preview");
  const params = new URLSearchParams(location.search);
  const base = new URL("chronicle/", document.currentScript.src || document.baseURI);
  const state = {t:0, phase:"gate", hold:false, muted:false, active:false, typing:REDUCED_MOTION?"instant":"typewriter"};
  let lang = "zh";
  try { lang = localStorage.getItem("holodocchi.talent.lang") || "zh"; } catch {}
  if (!["zh","ja","en"].includes(lang)) lang="zh";
  const tr = (zh,ja,en) => ({zh,ja,en})[lang];
  const ui = key => UI_I18N[lang][key];
  const oneShot = {one:148.60,two:148.96,drop:149.30}; // Visual edit, not a measured audio sync.
  let duration=0;
  const BEATS = RAW_BEATS.concat({id:"b17",act:5,runDur:0,dwell:20,mode:"ariake",clip:null}).map(b=>{
    const tStart=duration, tLock=tStart+b.runDur;
    duration=+(tLock+b.dwell).toFixed(3);
    return {...b,tStart,tLock,tEnd:duration};
  });
  const END=BEATS[16].tStart;
  const wrap=document.createElement("section");
  wrap.id="ayIntroOverlay";
  wrap.className="av8";
  wrap.setAttribute("role","dialog");
  wrap.setAttribute("aria-modal","true");
  wrap.setAttribute("aria-label","百鬼あやめ · 2018 — 2026");
  wrap.hidden=true;
  wrap.innerHTML=`
    <canvas id="ayStageCanvas" aria-hidden="true"></canvas>
    <div class="ay-cinema-letterbox" aria-hidden="true"></div>
    <div class="ay-live-stage-box" hidden><div id="avPlayer"></div></div>
    <div class="ay-live-subtitle-bar" aria-live="polite" hidden></div>
    <div class="av-top">
      <span class="av-logo">NAKIRI AYAME ♢ 08</span>
      <button data-action="lang">繁中</button><button data-action="voice"></button>
      <button data-action="typing"></button><button data-action="sound"></button><button data-action="exit"></button>
    </div>
    <div class="av-gate">
      <div class="av-actions"><button data-action="play" class="av-primary"></button>
      <button data-action="last"></button></div><div class="av-shortcuts"></div>
    </div>
    <footer class="av-tools" hidden>
      <button data-action="pause"></button><time></time>
      <input type="range" min="0" step="0.01" max="${duration}" aria-label="Timeline">
      <select aria-label="Chapters"></select>
      <button data-action="last"></button>
    </footer>
    <div class="av-credits" hidden tabindex="0"></div>`;
  document.body.appendChild(wrap);
  const el=s=>wrap.querySelector(s), all=s=>[...wrap.querySelectorAll(s)];
  const canvas=el("canvas"),ctx=canvas.getContext("2d"),bctx=ctx;
  const live=el(".ay-live-stage-box"), sub=el(".ay-live-subtitle-bar");
  const select=el("select"),range=el("input"),credits=el(".av-credits");
  const heroImgs=MEDIA.heroes.map(()=>new Image()),wallImg=new Image();
  let W,H,DPR,portrait,started=false,raf=0,prev=0,gateTime=0,creditsTime=0;
  const PI=Math.PI, TAU=PI*2, gold="#ebc78d",ivory="#fff5e1",ink="#39262b",red="#a12b3b";
  const serif='"Noto Serif JP","Noto Serif CJK JP","Yu Mincho","Songti TC",serif';
  const sans='"PingFang TC","Noto Sans CJK TC",sans-serif',mono='ui-monospace,monospace';
  const ease=(v,a,b)=>smoothstep((v-a)/(b-a));
  const unit=v=>clamp(v,0,1);
  const clock=t=>String(Math.floor(t/60)).padStart(2,"0")+":"+String(Math.floor(t%60)).padStart(2,"0");
  const pad=n=>String(n).padStart(2,"0");
    const typingCache = new Map();
  function buildCueTypingSchedule(str, lang, startOffset, maxDuration) {
    const maxKey = maxDuration ? maxDuration.toFixed(2) : "0";
    const key = lang + "|" + startOffset.toFixed(2) + "|" + maxKey + "|" + str;
    if (typingCache.has(key)) return typingCache.get(key);
    const items = [];
    let rel = 0;
    if (!str) {
      const emptyRes = { items, endAt: startOffset };
      typingCache.set(key, emptyRes);
      return emptyRes;
    }
    if (lang === "en") {
      const words = str.match(/\S+\s*/g) || [str];
      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        items.push({ rel, text: w });
        let step = 0.082 + Math.min(0.05, w.trim().length * 0.006);
        if (/[,.;:!?—”"]\s*$/.test(w)) step += 0.12;
        rel += step;
      }
    } else if (lang === "ja") {
      const chars = Array.from(str);
      for (let i = 0; i < chars.length; i++) {
        const ch = chars[i];
        items.push({ rel, text: ch });
        let step = 0.046;
        if (/[ー〜～]/.test(ch)) step = 0.028;
        else if (/[\u4e00-\u9faf]/.test(ch)) step = 0.068;
        else if (/[、。！？…」』\s]/.test(ch)) step = 0.13;
        rel += step;
      }
    } else {
      const chars = Array.from(str);
      for (let i = 0; i < chars.length; i++) {
        const ch = chars[i];
        items.push({ rel, text: ch });
        let step = 0.054 + hash01(i * 3.7) * 0.015;
        if (/[，、。！？～—…」』\s]/.test(ch)) step = 0.135;
        rel += step;
      }
    }
    const scale = (maxDuration && rel > maxDuration && rel > 0.05) ? (maxDuration / rel) : 1;
    const scaledItems = items.map((it) => ({ at: startOffset + it.rel * scale, text: it.text }));
    const res = { items: scaledItems, endAt: startOffset + rel * scale };
    typingCache.set(key, res);
    return res;
  }

  function evaluateSyncedDiaryCues(cues, elapsedSec, totalDur, lang, isInstant) {
    if (!cues || !cues.length) {
      return { rows: [], allDone: true };
    }
    const rows = [];
    let allDone = true;
    for (let i = 0; i < cues.length; i++) {
      const startAt = cues[i][0];
      const fullText = cues[i][1] || "";
      const nextAt = i + 1 < cues.length ? cues[i + 1][0] : Math.max(startAt + 1.8, totalDur - 0.35);
      const budget = Math.max(0.7, (nextAt - startAt) * 0.88);
      if (elapsedSec < startAt) {
        allDone = false;
        continue;
      }
      if (isInstant || REDUCED_MOTION) {
        const isCur = i === cues.length - 1 || elapsedSec < nextAt;
        rows.push({ text: fullText, showCursor: false, isCurrent: isCur });
        if (i === cues.length - 1 && elapsedSec < startAt + 0.6) allDone = false;
      } else {
        const sched = buildCueTypingSchedule(fullText, lang, startAt, budget);
        let out = "";
        for (let k = 0; k < sched.items.length; k++) {
          if (elapsedSec >= sched.items[k].at) out += sched.items[k].text;
          else break;
        }
        const cueDone = elapsedSec >= sched.endAt + 0.05;
        if (!cueDone) allDone = false;
        const isCur = !cueDone || i === cues.length - 1 || elapsedSec < nextAt;
        rows.push({ text: out, showCursor: !cueDone, isCurrent: isCur });
      }
    }
    if (rows.length < cues.length) allDone = false;
    return { rows, allDone };
  }

  const grainCanvas = document.createElement("canvas");
  grainCanvas.width = 128;
  grainCanvas.height = 128;
  (() => {
    const gctx = grainCanvas.getContext("2d");
    const img = gctx.createImageData(128, 128);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = (((Math.sin(i * 12.9898) * 43758.5453) % 1) + 1) % 1 * 255;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 9;
    }
    gctx.putImageData(img, 0, 0);
  })();
  let grainPattern = null;

  const ambientSakuraPetals = Array.from({ length: 48 }, (_, i) => ({
    x: hash01(i * 3.1 + 0.13),
    y: hash01(i * 7.3 + 0.29),
    r: (i % 8 === 0 ? 8.2 : 3.9) + hash01(i * 5.9) * 4.5,
    vy: 0.018 + hash01(i * 11.1) * 0.022,
    vx: -0.023 - hash01(i * 13.7) * 0.019,
    swayAmp: 0.008 + hash01(i * 15.1) * 0.008,
    swayFreq: 0.46 + hash01(i * 9.3) * 0.40,
    phase: hash01(i * 17.3) * Math.PI * 2,
    spinSpeed: 0.70 + hash01(i * 19.1) * 1.12,
    warmGold: i % 5 === 0,
    softBokeh: i % 8 === 0
  }));

  const PAGE_TEX_W = 480;
  const PAGE_TEX_H = 516;
  const CURVE_STRIPS = 56;
  const pageTexCache = new Map();
  let backPageTexCanvas = null;
  let audioCtx = null;
  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  }

  function playOpticalTick(strength) {
    if (state.muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(1120 + strength * 360, now);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.022);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.016 * strength, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.026);
    osc.connect(g);
    g.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  function playWindPageFlutter(strength) {
    if (state.muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const dur = 0.08 + (1 - strength) * 0.13;
    const len = Math.max(64, Math.floor(audioCtx.sampleRate * dur));
    const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    const amp = 0.015 + strength * 0.028;
    for (let i = 0; i < len; i++) {
      const env = Math.sin((i / len) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env * amp;
    }
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    const filter = audioCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(920 + strength * 720, now);
    filter.Q.setValueAtTime(0.8, now);
    src.connect(filter);
    filter.connect(audioCtx.destination);
    src.start(now);
  }

  function playPaperSettleRest() {
    if (state.muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(148, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.09);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.026, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(g);
    g.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  function playPaperTurnSound() {
    playWindPageFlutter(0.58);
  }

  function playSubImpact(heavy) {
    if (state.muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(heavy ? 110 : 86, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + (heavy ? 0.40 : 0.22));
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(heavy ? 0.14 : 0.055, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (heavy ? 0.44 : 0.25));
    osc.connect(g);
    g.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.46);
  }
  function findBeat(t) {
    for (let i = BEATS.length - 1; i >= 0; i--) {
      if (t >= BEATS[i].tStart) return BEATS[i];
    }
    return BEATS[0];
  }

  const WIND_MILESTONE_POINTS = WIND_LEAF_SPECS.map((sp, idx) => ({
    tMark: idx === 0 ? OPENING_WIND.windStart : (idx === WIND_LEAF_SPECS.length - 1 ? OPENING_WIND.settleAt : (sp.t0 + sp.dur * 0.62)),
    day: parseDay(sp.date),
    subs: sp.subs,
    views: sp.views,
    vod: sp.vod,
    hero: sp.hero
  }));

  function smootherstep01(x) {
    const c = clamp(x, 0, 1);
    return c * c * c * (c * (c * 6 - 15) + 10);
  }

  function evaluateLeafProgress(spec, t) {
    if (t <= spec.t0) return { started: false, done: false, p: 0 };
    const u = clamp((t - spec.t0) / spec.dur, 0, 1);
    if (u >= 1) return { started: true, done: true, p: 1 };
    const warped = Math.pow(u, spec.gamma || 0.80);
    return { started: true, done: false, p: smootherstep01(warped) };
  }

  function evaluateContinuousWindMetrics(t) {
    const first = WIND_MILESTONE_POINTS[0];
    const last = WIND_MILESTONE_POINTS[WIND_MILESTONE_POINTS.length - 1];
    if (t <= first.tMark) {
      return { dayVal: first.day, subs: first.subs, views: first.views, vod: first.vod, hero: first.hero, settled: false };
    }
    if (t >= last.tMark) {
      return { dayVal: last.day, subs: last.subs, views: last.views, vod: last.vod, hero: last.hero, settled: true };
    }
    for (let i = 0; i < WIND_MILESTONE_POINTS.length - 1; i++) {
      const a = WIND_MILESTONE_POINTS[i];
      const b = WIND_MILESTONE_POINTS[i + 1];
      if (t >= a.tMark && t <= b.tMark) {
        const k = clamp((t - a.tMark) / Math.max(0.01, b.tMark - a.tMark), 0, 1);
        return {
          dayVal: lerp(a.day, b.day, k),
          subs: Math.round(lerp(a.subs, b.subs, k)),
          views: Math.round(lerp(a.views, b.views, k)),
          vod: Math.round(lerp(a.vod, b.vod, k)),
          hero: k < 0.5 ? a.hero : b.hero,
          settled: false
        };
      }
    }
    return { dayVal: last.day, subs: last.subs, views: last.views, vod: last.vod, hero: last.hero, settled: true };
  }

  function drawUncropped16x9To(targetCtx, img, dx, dy, dw, dh) {
    if (!targetCtx || !img || !img.naturalWidth || dw <= 0 || dh <= 0) return;
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const cleanH = Math.min(ih, iw / (16 / 9));
    const cleanY = (ih - cleanH) * 0.5;
    const target = dw / dh;
    let sw = iw;
    let sh = iw / target;
    if (sh > cleanH) {
      sh = cleanH;
      sw = sh * target;
    }
    const sx = (iw - sw) * 0.5;
    const sy = cleanY + (cleanH - sh) * 0.44;
    targetCtx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  }

  function drawUncropped16x9(img, dx, dy, dw, dh) {
    drawUncropped16x9To(ctx, img, dx, dy, dw, dh);
  }

  function drawWallTile(tileId, dx, dy, dw, dh) {
    const heroOverride = HERO_TILE_MAP[tileId];
    if (heroOverride !== undefined && heroImgs[heroOverride] && heroImgs[heroOverride].naturalWidth) {
      drawUncropped16x9(heroImgs[heroOverride], dx, dy, dw, dh);
      return;
    }
    if (wallImg && wallImg.naturalWidth) {
      const col = tileId % MEDIA.cols;
      const row = Math.floor(tileId / MEDIA.cols);
      ctx.drawImage(wallImg, col * MEDIA.tile_w, row * MEDIA.tile_h, MEDIA.tile_w, MEDIA.tile_h, dx, dy, dw, dh);
    } else {
      ctx.fillStyle = "#140910";
      ctx.fillRect(dx, dy, dw, dh);
    }
  }

  function traceNotchedSakuraPetal(c, r) {
    c.beginPath();
    c.moveTo(0, r * 0.96);
    c.bezierCurveTo(-r * 0.60, r * 0.62, -r * 0.88, -r * 0.20, -r * 0.34, -r * 0.88);
    c.quadraticCurveTo(-r * 0.12, -r * 1.04, 0, -r * 0.72);
    c.quadraticCurveTo(r * 0.12, -r * 1.04, r * 0.34, -r * 0.88);
    c.bezierCurveTo(r * 0.88, -r * 0.20, r * 0.60, r * 0.62, 0, r * 0.96);
    c.closePath();
  }

  function drawLuminousSakuraPetal(c, x, y, r, rot, spin, warmGold, glowBoost, baseAlpha) {
    if (baseAlpha <= 0.01) return;
    const flipX = clamp(Math.cos(spin), -1, 1);
    const absFlip = Math.max(0.22, Math.abs(flipX));
    const glint = Math.pow(Math.max(0, Math.cos(spin * 1.0)), 4);

    c.save();
    c.translate(x, y);

    const glowR = r * (2.2 + glint * 0.85);
    const haloAlpha = baseAlpha * (0.16 + glowBoost * 0.22 + glint * 0.18);
    if (haloAlpha > 0.015) {
      const halo = c.createRadialGradient(0, 0, r * 0.15, 0, 0, glowR);
      if (warmGold) {
        halo.addColorStop(0, "rgba(255, 240, 206, " + haloAlpha.toFixed(3) + ")");
        halo.addColorStop(0.55, "rgba(246, 206, 148, " + (haloAlpha * 0.34).toFixed(3) + ")");
        halo.addColorStop(1, "rgba(246, 206, 148, 0)");
      } else {
        halo.addColorStop(0, "rgba(255, 224, 235, " + haloAlpha.toFixed(3) + ")");
        halo.addColorStop(0.55, "rgba(244, 166, 190, " + (haloAlpha * 0.34).toFixed(3) + ")");
        halo.addColorStop(1, "rgba(244, 166, 190, 0)");
      }
      c.fillStyle = halo;
      c.beginPath();
      c.arc(0, 0, glowR, 0, Math.PI * 2);
      c.fill();
    }

    c.rotate(rot);
    c.scale(flipX >= 0 ? absFlip : -absFlip, 0.78 + 0.22 * Math.sin(spin * 0.7));
    c.globalAlpha = clamp(baseAlpha * (0.86 + glint * 0.18), 0, 1);

    const grad = c.createLinearGradient(0, r * 0.9, 0, -r * 0.95);
    if (warmGold) {
      grad.addColorStop(0, "#fffdf6");
      grad.addColorStop(0.48, "#fce6c4");
      grad.addColorStop(1, "#e8be86");
    } else {
      grad.addColorStop(0, "#fff7fa");
      grad.addColorStop(0.52, "#fad0dd");
      grad.addColorStop(1, "#eb9ab2");
    }
    traceNotchedSakuraPetal(c, r);
    c.fillStyle = grad;
    c.fill();

    if (glint > 0.08) {
      c.strokeStyle = "rgba(255, 249, 234, " + (0.68 * glint).toFixed(3) + ")";
      c.lineWidth = 0.85;
      c.stroke();
    }

    c.restore();
  }

  function renderFloatingPetals(clockSec, alphaScale) {
    if (alphaScale <= 0.008) return;
    for (let i = 0; i < ambientSakuraPetals.length; i++) {
      const p = ambientSakuraPetals[i];
      const rawX = p.x + clockSec * p.vx + Math.sin(clockSec * p.swayFreq + p.phase) * p.swayAmp;
      const rawY = p.y + clockSec * p.vy + Math.cos(clockSec * (p.swayFreq * 0.82) + p.phase) * (p.swayAmp * 0.65);
      const px = (((rawX % 1.16) + 1.16) % 1.16 - 0.08) * W;
      const py = (((rawY % 1.16) + 1.16) % 1.16 - 0.08) * H;
      const rot = clockSec * 0.76 + p.phase;
      const spin = clockSec * p.spinSpeed + p.phase;
      const baseA = p.softBokeh ? 0.28 : (p.warmGold ? 0.54 : 0.48);
      drawLuminousSakuraPetal(ctx, px, py, p.r, rot, spin, p.warmGold, 0.46, baseA * alphaScale);
    }
  }

  function getBackPageTexture() {
    if (backPageTexCanvas) return backPageTexCanvas;
    const c = document.createElement("canvas");
    c.width = PAGE_TEX_W;
    c.height = PAGE_TEX_H;
    const g = c.getContext("2d");

    const bg = g.createLinearGradient(0, 0, PAGE_TEX_W, 0);
    bg.addColorStop(0, "#eee4cf");
    bg.addColorStop(0.20, "#f7f0e2");
    bg.addColorStop(0.80, "#faf4e7");
    bg.addColorStop(0.95, "#ebe1cd");
    bg.addColorStop(1, "#d5c7ae");
    g.fillStyle = bg;
    g.fillRect(0, 0, PAGE_TEX_W, PAGE_TEX_H);

    g.fillStyle = "rgba(88, 102, 86, 0.13)";
    for (let y = 14; y < PAGE_TEX_H - 12; y += 18) {
      for (let x = 16; x < PAGE_TEX_W - 16; x += 18) {
        g.fillRect(x, y, 1.1, 1.1);
      }
    }

    g.strokeStyle = "rgba(74, 96, 80, 0.10)";
    g.lineWidth = 1;
    for (let y = 62; y < PAGE_TEX_H - 28; y += 28) {
      g.beginPath();
      g.moveTo(24, y);
      g.lineTo(PAGE_TEX_W - 28, y);
      g.stroke();
    }

    g.fillStyle = "rgba(104, 86, 68, 0.12)";
    g.fillRect(36, 78, 190, 4);
    g.fillRect(36, 106, 250, 4);
    g.fillRect(36, 134, 150, 4);
    g.fillRect(36, 190, 220, 4);
    g.fillRect(36, 218, 180, 4);

    g.strokeStyle = "rgba(102, 82, 60, 0.28)";
    g.lineWidth = 1.2;
    g.strokeRect(0.6, 0.6, PAGE_TEX_W - 1.2, PAGE_TEX_H - 1.2);

    backPageTexCanvas = c;
    return c;
  }

  function getFrontPageTexture(spec) {
    const wantPhoto = Boolean(spec.hasPhoto || spec.isDebutCard);
    const hIdx = typeof spec.hero === "number" ? spec.hero : 0;
    const img = heroImgs[hIdx];
    const hasHero = Boolean(wantPhoto && img && img.naturalWidth > 40);
    const cacheKey = (spec.key || spec.dateJp || "p") + "|" + (spec.isDebutCard ? "debut" : (wantPhoto ? "photo" : "note"));
    const existing = pageTexCache.get(cacheKey);
    if (existing && (!wantPhoto || existing.hasHero || !hasHero)) {
      return existing.canvas;
    }

    const c = existing ? existing.canvas : document.createElement("canvas");
    c.width = PAGE_TEX_W;
    c.height = PAGE_TEX_H;
    const g = c.getContext("2d");

    const bg = g.createLinearGradient(0, 0, PAGE_TEX_W, 0);
    bg.addColorStop(0, "#d6c9b0");
    bg.addColorStop(0.05, "#ece2ce");
    bg.addColorStop(0.16, "#faf5e8");
    bg.addColorStop(0.74, "#f8f1e2");
    bg.addColorStop(1, "#efe5cf");
    g.fillStyle = bg;
    g.fillRect(0, 0, PAGE_TEX_W, PAGE_TEX_H);

    g.fillStyle = "rgba(88, 102, 86, 0.14)";
    for (let y = 14; y < PAGE_TEX_H - 12; y += 18) {
      for (let x = 20; x < PAGE_TEX_W - 16; x += 18) {
        g.fillRect(x, y, 1.1, 1.1);
      }
    }

    g.strokeStyle = "rgba(74, 96, 80, 0.36)";
    g.lineWidth = 1.3;
    g.beginPath();
    g.moveTo(26, 44);
    g.lineTo(PAGE_TEX_W - 22, 44);
    g.stroke();

    g.fillStyle = "#4a5f50";
    g.font = '600 11.5px "Klee One", "Yu Mincho", "Noto Serif TC", serif';
    g.fillText("なつやすみ絵日記帳", 28, 31);

    g.fillStyle = "#742127";
    g.font = '700 13px "Klee One", "Yu Mincho", "Noto Serif TC", serif';
    g.textAlign = "right";
    g.fillText(spec.dateJp || "", PAGE_TEX_W - 48, 31);
    g.textAlign = "left";

    g.fillStyle = "#b5332a";
    g.font = "700 12px sans-serif";
    g.fillText("☀", PAGE_TEX_W - 38, 31);
    g.strokeStyle = "rgba(196, 48, 40, 0.74)";
    g.lineWidth = 1.4;
    g.beginPath();
    g.arc(PAGE_TEX_W - 32, 26.5, 8.8, 0, Math.PI * 2);
    g.stroke();

    if (!wantPhoto) {
      g.strokeStyle = "rgba(74, 96, 80, 0.20)";
      g.lineWidth = 1;
      for (let ly = 80; ly < PAGE_TEX_H - 34; ly += 28) {
        g.beginPath();
        g.moveTo(30, ly);
        g.lineTo(PAGE_TEX_W - 26, ly);
        g.stroke();
      }
      g.fillStyle = "rgba(184, 72, 66, 0.34)";
      g.fillRect(30, 58, 2.2, PAGE_TEX_H - 92);

      const seedBase = (spec.subs || 17) % 97;
      g.fillStyle = "rgba(74, 52, 42, 0.22)";
      for (let row = 0; row < 10; row++) {
        if (row === 4) continue;
        const wFrac = 0.38 + hash01(seedBase + row * 4.1) * 0.44;
        g.fillRect(44, 66 + row * 28, (PAGE_TEX_W - 84) * wFrac, 4.2);
      }
    } else {
      const fx = 28;
      const fy = 58;
      const fw = PAGE_TEX_W - 50;
      const fh = Math.round(fw * (9 / 16));
      g.fillStyle = "#fffdf7";
      g.fillRect(fx, fy, fw, fh);
      g.strokeStyle = "rgba(118, 102, 82, 0.38)";
      g.lineWidth = 1.2;
      g.strokeRect(fx, fy, fw, fh);

      const ix = fx + 5;
      const iy = fy + 5;
      const iw = fw - 10;
      const ih = fh - 10;

      if (spec.isDebutCard) {
        const cg = g.createLinearGradient(0, iy, 0, iy + ih);
        cg.addColorStop(0, "#fffdf8");
        cg.addColorStop(1, "#f7efe0");
        g.fillStyle = cg;
        g.fillRect(ix, iy, iw, ih);

        const tx = ix + 18;
        const ty = iy + 18;
        const tw = iw - 36;
        const th = ih - 36;
        g.fillStyle = "#ffffff";
        g.fillRect(tx, ty, tw, th);
        g.strokeStyle = "rgba(112, 92, 72, 0.26)";
        g.lineWidth = 1;
        g.strokeRect(tx, ty, tw, th);

        if (hasHero) {
          g.save();
          g.beginPath();
          g.arc(tx + 28, ty + 28, 14, 0, Math.PI * 2);
          g.clip();
          drawUncropped16x9To(g, img, tx + 14, ty + 14, 28, 28);
          g.restore();
        }
        g.fillStyle = "#1d1916";
        g.font = '700 12px "Noto Sans JP", "PingFang TC", sans-serif';
        g.fillText("百鬼あやめ 😈 ホロライブ2期生", tx + 50, ty + 25);
        g.fillStyle = "#6e6259";
        g.font = "10px monospace";
        g.fillText("@nakiriayame", tx + 50, ty + 39);

        g.fillStyle = "#241e1a";
        g.font = '11.5px "Noto Sans JP", "Noto Sans TC", sans-serif';
        g.fillText("人間様たちこんなきりー！やほ～～！😈✨", tx + 16, ty + 68);
        g.fillText("バーチャル鬼神の百鬼あやめというぞ！", tx + 16, ty + 88);
        g.fillText("式神と共に幽世からやってきた！", tx + 16, ty + 108);
      } else if (hasHero) {
        g.fillStyle = "#181210";
        g.fillRect(ix, iy, iw, ih);
        drawUncropped16x9To(g, img, ix, iy, iw, ih);
      } else {
        g.fillStyle = "#24191c";
        g.fillRect(ix, iy, iw, ih);
      }

      g.save();
      g.fillStyle = "rgba(224, 196, 150, 0.58)";
      g.translate(fx + 24, fy + 1);
      g.rotate(-0.08);
      g.fillRect(-18, -5, 36, 10);
      g.restore();

      g.save();
      g.fillStyle = "rgba(224, 196, 150, 0.58)";
      g.translate(fx + fw - 24, fy + 1);
      g.rotate(0.07);
      g.fillRect(-18, -5, 36, 10);
      g.restore();

      const cyBox = fy + fh + 14;
      const chBox = PAGE_TEX_H - cyBox - 18;
      g.fillStyle = "rgba(253, 249, 239, 0.62)";
      g.fillRect(fx, cyBox, fw, chBox);
      g.fillStyle = "rgba(184, 72, 66, 0.40)";
      g.fillRect(fx, cyBox, 2.5, chBox);

      g.strokeStyle = "rgba(74, 96, 80, 0.22)";
      for (let ly = cyBox + 28; ly < cyBox + chBox - 6; ly += 28) {
        g.beginPath();
        g.moveTo(fx + 4, ly);
        g.lineTo(fx + fw - 4, ly);
        g.stroke();
      }
      if (!spec.isDebutCard) {
        g.fillStyle = "rgba(74, 52, 44, 0.22)";
        g.fillRect(fx + 14, cyBox + 14, fw * 0.66, 4.5);
        g.fillRect(fx + 14, cyBox + 42, fw * 0.48, 4.5);
      }
    }

    g.strokeStyle = "rgba(102, 82, 60, 0.34)";
    g.lineWidth = 1.2;
    g.strokeRect(0.6, 0.6, PAGE_TEX_W - 1.2, PAGE_TEX_H - 1.2);

    pageTexCache.set(cacheKey, { canvas: c, hasHero });
    return c;
  }

  function computeCurvedEdge3D(pe, flex, isForward, Wp) {
    const sinP = Math.sin(Math.PI * pe);
    const pSpine = smoothstep(clamp((pe - 0.03) / 0.85, 0, 1));
    const curlWave = flex * sinP * (0.38 * Math.pow(1 - pe, 2.35) - 0.54 * Math.pow(pe, 0.92));
    const archAmp = 0.16 * flex * sinP;
    const ds = 1 / CURVE_STRIPS;
    const xs = new Float32Array(CURVE_STRIPS + 1);
    const zs = new Float32Array(CURVE_STRIPS + 1);
    const ths = new Float32Array(CURVE_STRIPS + 1);
    let x = 0;
    let z = 0;
    const signX = isForward ? -1 : 1;

    for (let k = 0; k < CURVE_STRIPS; k++) {
      const sm = (k + 0.5) / CURVE_STRIPS;
      let q = pSpine + curlWave * Math.pow(sm, 1.32) + archAmp * Math.sin(Math.PI * sm);
      q = clamp(q, 0, 1);
      const theta = Math.PI * (1 - q);
      if (k === 0) ths[0] = theta;
      x += ds * Wp * Math.cos(theta) * signX;
      z += ds * Wp * Math.sin(theta);
      xs[k + 1] = x;
      zs[k + 1] = z;
      ths[k + 1] = theta;
    }
    return { xs, zs, ths };
  }

  function drawPageCastShadow(cx, cy, Wp, Hp, minX, maxX, peakZ, alphaScale, allowLeftWing) {
    if (!bctx || peakZ <= 1.2 || alphaScale <= 0.01) return;
    const liftNorm = clamp(peakZ / Math.max(80, Wp * 0.95), 0, 1);
    const shadowAlpha = clamp(Math.sin(liftNorm * Math.PI) * 0.28 * alphaScale, 0, 0.28);
    if (shadowAlpha <= 0.008) return;

    const topY = cy - Hp * 0.5;
    if (maxX > 2) {
      const reachR = clamp(maxX + peakZ * 0.22, 8, Wp);
      const gr = bctx.createLinearGradient(cx, 0, cx + reachR, 0);
      gr.addColorStop(0, "rgba(20, 12, 7, " + shadowAlpha.toFixed(3) + ")");
      gr.addColorStop(0.58, "rgba(20, 12, 7, " + (shadowAlpha * 0.42).toFixed(3) + ")");
      gr.addColorStop(1, "rgba(20, 12, 7, 0)");
      bctx.fillStyle = gr;
      bctx.fillRect(cx, topY, reachR, Hp);
    }
    if (allowLeftWing && minX < -2) {
      const reachL = clamp(-minX + peakZ * 0.20, 8, Wp);
      const gl = bctx.createLinearGradient(cx, 0, cx - reachL, 0);
      gl.addColorStop(0, "rgba(20, 12, 7, " + (shadowAlpha * 0.95).toFixed(3) + ")");
      gl.addColorStop(0.58, "rgba(20, 12, 7, " + (shadowAlpha * 0.40).toFixed(3) + ")");
      gl.addColorStop(1, "rgba(20, 12, 7, 0)");
      bctx.fillStyle = gl;
      bctx.fillRect(cx - reachL, topY, reachL, Hp);
    }
  }

  function drawCurvedDiarySheet(frontTex, backTex, cx, cy, Wp, Hp, p, flex, isForward, sheetAlpha, allowLeftWing) {
    if (!bctx || sheetAlpha <= 0.008) return;
    const twist = 0.064 * Math.sin(Math.PI * p) * Math.min(1.15, flex);
    const pTop = clamp(p - twist, 0, 1);
    const pBot = clamp(p + twist, 0, 1);

    const top3D = computeCurvedEdge3D(pTop, flex, isForward, Wp);
    const bot3D = computeCurvedEdge3D(pBot, flex, isForward, Wp);

    const focal = Math.max(1150, Wp * 3.6);
    const topX = new Float32Array(CURVE_STRIPS + 1);
    const topY = new Float32Array(CURVE_STRIPS + 1);
    const botX = new Float32Array(CURVE_STRIPS + 1);
    const botY = new Float32Array(CURVE_STRIPS + 1);
    const midZ = new Float32Array(CURVE_STRIPS);

    let minX3 = 0;
    let maxX3 = 0;
    let peakZ = 0;

    for (let i = 0; i <= CURVE_STRIPS; i++) {
      const xt = top3D.xs[i];
      const zt = top3D.zs[i];
      const xb = bot3D.xs[i];
      const zb = bot3D.zs[i];

      if (xt < minX3) minX3 = xt;
      if (xb < minX3) minX3 = xb;
      if (xt > maxX3) maxX3 = xt;
      if (xb > maxX3) maxX3 = xb;
      if (zt > peakZ) peakZ = zt;
      if (zb > peakZ) peakZ = zb;

      const pt = focal / Math.max(240, focal - zt * 0.72);
      const pb = focal / Math.max(240, focal - zb * 0.72);

      topX[i] = cx + xt * pt;
      topY[i] = cy - Hp * 0.5 * pt - zt * 0.22;
      botX[i] = cx + xb * pb;
      botY[i] = cy + Hp * 0.5 * pb - zb * 0.17;
    }

    drawPageCastShadow(cx, cy, Wp, Hp, minX3, maxX3, peakZ, sheetAlpha, allowLeftWing);

    const order = new Array(CURVE_STRIPS);
    for (let k = 0; k < CURVE_STRIPS; k++) {
      midZ[k] = 0.25 * (top3D.zs[k] + top3D.zs[k + 1] + bot3D.zs[k] + bot3D.zs[k + 1]);
      order[k] = k;
    }
    order.sort((a, b) => midZ[a] - midZ[b]);

    const sw = PAGE_TEX_W / CURVE_STRIPS;
    const nominalStripW = Wp / CURVE_STRIPS;

    for (let idx = 0; idx < CURVE_STRIPS; idx++) {
      const k = order[idx];
      const x0t = topX[k];
      const y0t = topY[k];
      const x1t = topX[k + 1];
      const y1t = topY[k + 1];
      const x0b = botX[k];
      const y0b = botY[k];
      const x1b = botX[k + 1];
      const y1b = botY[k + 1];

      const dxTop = x1t - x0t;
      const dyTop = y1t - y0t;
      const dxBot = x1b - x0b;
      const dyBot = y1b - y0b;
      const dxMid = 0.5 * (dxTop + dxBot);
      const dyMid = 0.5 * (dyTop + dyBot);
      const segLen = Math.hypot(dxMid, dyMid);

      if (Math.abs(dxMid) < 0.26 || segLen < 0.14) {
        bctx.save();
        bctx.globalAlpha = sheetAlpha * 0.90;
        bctx.strokeStyle = "#f9f2e4";
        bctx.lineWidth = 1.3;
        bctx.beginPath();
        bctx.moveTo(0.5 * (x0t + x1t), 0.5 * (y0t + y1t));
        bctx.lineTo(0.5 * (x0b + x1b), 0.5 * (y0b + y1b));
        bctx.stroke();
        bctx.restore();
        continue;
      }

      const pad = 0.58 / Math.max(0.35, segLen);
      const thAvg = 0.5 * (top3D.ths[k + 1] + bot3D.ths[k + 1]);
      const foreshorten = clamp(Math.abs(dxMid) / Math.max(0.5, nominalStripW), 0, 1);
      const gutterProximity = 1 - clamp(k / 8, 0, 1);
      const shadeAlpha = clamp((1 - foreshorten) * 0.26 + gutterProximity * 0.15 * Math.sin(Math.PI * p), 0, 0.40);
      const lightBell = Math.exp(-Math.pow((thAvg - 1.10) / 0.44, 2)) + 0.72 * Math.exp(-Math.pow((thAvg - 2.04) / 0.40, 2));
      const sheenAlpha = clamp(lightBell * 0.25 * Math.sin(Math.PI * p), 0, 0.28);

      const vxAvg = 0.5 * ((x0b - x0t) + (x1b - x1t));
      const vyAvg = 0.5 * ((y0b - y0t) + (y1b - y1t));

      bctx.save();
      bctx.globalAlpha = sheetAlpha;

      if (dxMid > 0) {
        const ux = dxMid * (1 + pad);
        const uy = dyMid * (1 + pad);
        const sx = k * sw;
        bctx.transform(ux / sw, uy / sw, vxAvg / PAGE_TEX_H, vyAvg / PAGE_TEX_H, x0t - dxMid * pad * 0.35, y0t - dyMid * pad * 0.35);
        bctx.drawImage(frontTex, sx, 0, sw, PAGE_TEX_H, 0, 0, sw, PAGE_TEX_H);
      } else {
        const ux = -dxMid * (1 + pad);
        const uy = -dyMid * (1 + pad);
        const sx = (CURVE_STRIPS - 1 - k) * sw;
        bctx.transform(ux / sw, uy / sw, vxAvg / PAGE_TEX_H, vyAvg / PAGE_TEX_H, x1t + dxMid * pad * 0.35, y1t + dyMid * pad * 0.35);
        bctx.drawImage(backTex, sx, 0, sw, PAGE_TEX_H, 0, 0, sw, PAGE_TEX_H);
      }

      if (shadeAlpha > 0.01) {
        bctx.fillStyle = "rgba(28, 17, 11, " + shadeAlpha.toFixed(3) + ")";
        bctx.fillRect(0, 0, sw, PAGE_TEX_H);
      }
      if (sheenAlpha > 0.01) {
        bctx.fillStyle = "rgba(255, 251, 242, " + sheenAlpha.toFixed(3) + ")";
        bctx.fillRect(0, 0, sw, PAGE_TEX_H);
      }

      bctx.restore();
    }

    bctx.save();
    bctx.globalAlpha = sheetAlpha * 0.72;
    bctx.strokeStyle = "rgba(218, 204, 180, 0.85)";
    bctx.lineWidth = 1.05;
    bctx.beginPath();
    bctx.moveTo(topX[0], topY[0]);
    for (let i = 1; i <= CURVE_STRIPS; i++) bctx.lineTo(topX[i], topY[i]);
    bctx.lineTo(botX[CURVE_STRIPS], botY[CURVE_STRIPS]);
    for (let i = CURVE_STRIPS - 1; i >= 0; i--) bctx.lineTo(botX[i], botY[i]);
    bctx.stroke();
    bctx.restore();
  }



  function loadArt(){
    if(started) return;
    started=true;
    const load=(img,name)=>{
      img.onload=()=>{if(state.active && (state.hold||state.phase==="gate")) paint();};
      img.src=new URL(name,base).href;
    };
    load(wallImg,"wall.webp");
    MEDIA.heroes.forEach((item,i)=>load(heroImgs[i],item[3].split("/").pop()));
  }
  function resize(){
    W=innerWidth;H=innerHeight;DPR=Math.min(2,devicePixelRatio||1,Math.sqrt(3300000/(W*H)));
    portrait=W/H<.91;
    canvas.width=Math.round(W*DPR);canvas.height=Math.round(H*DPR);
    ctx.setTransform(DPR,0,0,DPR,0,0);
    grainPattern=ctx.createPattern(grainCanvas,"repeat");
    if(state.active)paint();
  }
  function layer(x,y,scale,angle,opacity,fn){
    if(opacity<=0 || scale<=0)return;
    ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);ctx.rotate(angle);ctx.globalAlpha*=unit(opacity);fn();ctx.restore();
  }
  function box(x,y,w,h,c,r=0){
    ctx.fillStyle=c;
    if(!r){ctx.fillRect(x,y,w,h);return;}
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();
  }
  function line(x,y,u,v,c,w=1){
    ctx.strokeStyle=c;ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
  }
  function disc(x,y,r,c){
    ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();
  }
  function glow(x,y,r,c){
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,c);g.addColorStop(1,"transparent");box(x-r,y-r,2*r,2*r,g);
  }
  function label(s,x,y,size,c=ivory,font=serif,max=W,weight=500,align="center",spacing=0){
    ctx.save();ctx.textBaseline="middle";ctx.textAlign=align;
    ctx.font=weight+" "+size+"px "+font;ctx.fillStyle=c;
    if("letterSpacing" in ctx)ctx.letterSpacing=spacing+"px";
    ctx.fillText(s,x,y,Math.max(1,max));ctx.restore();
  }
  function picture(id,x,y,w,h,alpha=1){
    ctx.save();ctx.globalAlpha*=unit(alpha);
    if(heroImgs[id]?.naturalWidth)ctx.drawImage(heroImgs[id],x,y,w,h);
    else box(x,y,w,h,"#291424");
    ctx.restore();
  }
  function texture(){ctx.save();ctx.fillStyle=grainPattern;ctx.fillRect(0,0,W,H);ctx.restore();}
  function night(t,alpha=1){
    box(0,0,W,H,"#03050c");
    layer(0,0,1,0,alpha,()=>{
      const k=unit(t/95);
      glow(W*.44,H*.36,Math.max(W,H)*.68,"rgba(51,112,182,"+(.4+.46*k)+")");
      glow(W*.79,H*.72,H*.77,"#59446b80");
      if(!REDUCED_MOTION)renderFloatingPetals(t+ambientLag,.88);
      texture();
    });
  }
  function flower(x,y,r,color,turn=0){
    layer(x,y,r,turn,1,()=>{
      ctx.fillStyle=color;
      for(let i=0;i<5;i++){ctx.rotate(TAU/5);ctx.save();ctx.translate(0,-.57);traceNotchedSakuraPetal(ctx,.52);ctx.fill();ctx.restore();}
      disc(0,0,.105,"#e7ad64");
    });
  }
  function sun(x,y,r,moon=false,c=red){
    ctx.save();ctx.translate(x,y);
    if(moon){
      ctx.beginPath();ctx.arc(0,0,r,-1.57,.53,true);ctx.bezierCurveTo(-.37*r,.58*r,-.52*r,-.63*r,0,-r);
      ctx.fillStyle=c;ctx.fill();
    }else{
      disc(0,0,r*.62,c);
      for(let i=0;i<16;i++){ctx.rotate(PI/8);line(0,r*.75,0,r,c,r*.055);}
    }
    ctx.restore();
  }
  function cover(){
    const a=Math.min(W/1200,H/690);
    night(23+gateTime);
    const radius=Math.min(W*.46,H*.42);
    const x=portrait?W*.5:W*.74,y=portrait?H*.238:H*.49;
    const r=portrait?Math.min(W*.32,H*.164):radius*.93;
    layer(x,y,1,0,1,()=>{
      for(let i=0;i<3;i++){
        ctx.beginPath();ctx.arc(0,0,r+10+i*6,0,TAU);ctx.strokeStyle=i===0?"#e5c596b8":"#efd6b441";ctx.stroke();
      }
      ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.clip();
      picture(0,-1.84*r,-1.01*r,3.58*r,2.02*r);
    });
    const cx=W*(portrait?.5:.295),cy=H*(portrait?.509:.397),sz=portrait?Math.min(W*.107,H*.058):72*a;
    label("2018.09.03    —    2026.12.13",cx,cy-sz*.95,Math.max(10,14*a),gold,mono,W*.84,500,"center",2);
    label(ui("coverTitle"),cx,cy,sz,ivory,serif,W*(portrait?.94:.54),600,"center",2);
    label(tr("百鬼あやめ  八年編年史","百鬼あやめ  八年の軌跡","NAKIRI AYAME   /   EIGHT YEARS"),cx,cy+sz*.98,Math.max(14,20*a),ivory,serif,W*.82,400,"center",3);
    for(let i=0;i<6;i++){
      const angle=2+i*.27;
      flower(x+Math.cos(angle)*r*1.055,y+Math.sin(angle)*r*1.055,r*(.023+.035*hash01(i)),i%2?gold:"#ffdce6",angle+gateTime*.08);
    }
  }

  // A spread is authored in paper coordinates. The camera and player use the
  // same projection, including while the viewport changes orientation.
  function photo(id,x,y,w,angle,tape="#d7ad69ac"){
    layer(x,y,1,angle,1,()=>{
      const h=w*9/16;
      ctx.shadowColor="#30160855";ctx.shadowBlur=6;ctx.shadowOffsetY=4;
      box(-6,-6,w+12,h+23,"#fffdf7",1);ctx.shadowColor="transparent";
      picture(id,0,0,w,h);
      layer(w*.45,-5,1,-angle*.4-.06,1,()=>box(-31,-8,62,16,tape));
    });
  }
  function stageSketch(x,y,k){
    layer(x,y,k,0,1,()=>{
      const c="#6e5864";
      line(-144,50,145,50,c,2);line(-105,38,105,38,c);
      line(-144,50,-105,38,c);line(144,50,105,38,c);
      for(let i=-1;i<=1;i+=2){
        line(i*128,45,i*128,-91,c,2);line(i*132,47,i*132,-91,c);
        line(i*128,-91,0,-91,c);
        for(let j=0;j<4;j++)line(i*132,-80+j*30,i*125,-55+j*30,c);
      }
      line(-24,36,23,36,c,2);line(0,36,0,-39,c,3);
      line(-9,-46,12,-35,c,5);disc(-10,-46,6,c);
      for(let j=0;j<3;j++)for(let i=-6;i<=6;i++){
        ctx.beginPath();ctx.arc(i*22+j*4,77+j*15,6,PI,TAU);ctx.strokeStyle="#80645e91";ctx.stroke();
      }
    });
  }
  function ticket(day,x,y,k,angle,fill=0){
    const c=day===1?"#953629":"#244572";
    layer(x,y,k,angle,1,()=>{
      ctx.shadowColor="#1c0e1a60";ctx.shadowBlur=12;ctx.shadowOffsetY=7;
      box(-202,-92,404,184,"#fff2d9",5);ctx.shadowColor="transparent";
      box(-195,-85,390,170,c,3);box(-193,-83,386,166,"#fff4df",2);
      box(-192,-82,48,164,c);line(118,-81,118,81,c);
      layer(-167,0,1,-PI/2,1,()=>label("LIVE   TICKET",0,0,13,ivory,mono,150,600,"center",2));
      sun(155,-43,24,day===2,c);
      for(let i=0;i<27;i++)box(132+i*1.8,4,hash01(i)*1.58+.25,52,c);
      label("DAY 0"+day,155,67,10,c,mono,56);
      layer(0,0,1,0,ease(fill,.01,.26),()=>label("AYAFUBUMI   /   1ST LIVE",-13,-60,12,c,mono,220,600,"center",1.5));
      line(-128,-40,103,-40,c);
      label("DATE",-109,-10,10,c,mono,36);
      label("HALL",-109,32,10,c,mono,36);
      line(-80,8,100,8,c);line(-80,50,100,50,c);
      const date=day===1?"2027.02.13":"2027.02.14";
      const venue="有明アリーナ";
      label(date.slice(0,Math.floor(fill*13)),10,-11,26,c,mono,175,700);
      label(venue.slice(0,Math.floor(Math.max(0,fill-.62)*17)),10,30,20,c,serif,172,700);
      if(fill>.99)label(day===1?"陽花の宴":"月華の宴",-17,67,15,c,serif,208,700,"center",5);
    });
  }
  function leftPage(p,t,hideTicket){
    const note=(s,x,y,ang=.02,size=20,c=red)=>layer(x,y,1,ang,1,()=>label(s,0,0,size,c,serif,355,600));
    label("N°  "+pad(p),54,33,13,red,mono,80);
    label("なつやすみ絵日記",347,33,14,"#6b6255",serif,185,500,"center",2);
    line(23,55,450,55,"#7d685a5c");
    switch(p){
      case 0:
        photo(0,68,98,306,-.07);note("はじまり。",225,340,-.05,32);
        sun(178,425,18);sun(260,425,17,true);break;
      case 1:
        photo(33,48,100,176,-.12);photo(0,267,78,147,.11,"#f5998a99");
        photo(36,120,223,271,.065);note("3D !!",76,277,-.24,32);
        for(let j=0;j<4;j++)note("☆",78+94*j,425+12*Math.sin(j),j,28,"#ae8035");
        break;
      case 2:
        photo(37,41,112,354,-.065,"#8ba79e98");
        note("01   /   CHAMPION",223,370,-.06,26);
        ctx.beginPath();ctx.ellipse(211,371,153,39,-.09,0,TAU);ctx.strokeStyle=red;ctx.lineWidth=2;ctx.stroke();
        for(let j=0;j<39;j++)line(74+j*8,446+Math.sin(j*2)*6,82+j*8,446+Math.sin((j+1)*2)*6,red,1.4);
        break;
      case 3:
        photo(3,15,103,289,-.12,"#e5899dbc");photo(3,189,285,248,.105,"#ecbc66ad");
        note("わははっ！",365,213,.22,25);note("STAGE  1",100,393,-.13);
        for(let j=0;j<9;j++)line(65+j*15,306,44+j*18,339,ink);
        break;
      case 4:
        sun(94,135,40,true,"#b3905c");note("じる と 余",235,134,-.078,26);
        photo(38,176,318,232,-.075,"#a1b0ba91");
        for(let j=0;j<5;j++)layer(78+j*57,327-j*27+(j%2)*28,1,-.88,unit((t-j*1.18)/.45),()=>{
          disc(0,0,7,"#7b5748");for(let a=-1;a<2;a++)disc(8*a,-10+Math.abs(a)*3,3,"#7b5748");
        });break;
      case 5:
        photo(34,81,126,237,-.037,"#bcb9ab93");
        note("もっと、強く。",262,401,-.04,23,ink);
        disc(350,305,16,"#7d8da417");disc(365,338,9,"#7d8da41f");
        for(let j=0;j<8;j++)line(91,341+j*.8,215,337+hash01(j)*13,"#67554545");
        break;
      case 6:
        stageSketch(225,188,.96);
        if(!hideTicket)ticket(1,232,391,.84,-.074);
        break;
      case 7:
        photo(6,69,134,325,-.073);note("500,000",202,370,.053,38);
        note("ありがとう。",320,449,-.105,24);
        for(let i=0;i<12;i++)flower(35+hash01(i+9)*389,i%2?91+hash01(i)*20:407+hash01(i)*62,6+hash01(i)*10,i%3?"#cc7b76":"#d7a242",i);
    }
  }
  function camera(p,u){
    if(REDUCED_MOTION)return 0;
    const cuts=[
      [9.8,12.1,12.2,13,.15],[7.6,11.6,15.8,17.2,.59],
      [10.6,11.5,16,16,1],[0,0,6.58,8.2,1],
      [3,8,10,14,.075],[6.65,16.74,19.15,20.55,1],
      [12.14,17.8,19.7,21.6,.93],[4.84,15.1,20.45,22.7,1]
    ];
    const [a,b,c,d,k]=cuts[p];
    return k*(a===b?1:ease(u,a,b))*(c===d?1:1-ease(u,c,d));
  }
  function paper(x,y,w,h){
    const g=ctx.createLinearGradient(x,0,x+w,0);
    g.addColorStop(0,"#e2d1b9");g.addColorStop(.055,"#fff6e4");g.addColorStop(.85,"#fff5e6");g.addColorStop(1,"#e1cfb5");
    box(x,y,w,h,g,4);
    for(let i=16;i<w-7;i+=18)for(let j=13;j<h-8;j+=18)box(x+i,y+j,1.2,1.2,"#7c593f3d");
  }
  function wrapLines(s,x,y,w,size,rows){
    ctx.save();ctx.font="500 "+size+"px "+serif;
    const words=lang==="en"?s.split(/(?<=\s)/):[...s];let lineText="",lines=[];
    for(const word of words){
      if(ctx.measureText(lineText+word).width>w){lines.push(lineText);lineText="";}
      lineText+=word;
    }
    lines.push(lineText);ctx.restore();
    lines.slice(0,rows).forEach((l,i)=>label(l,x,y+i*(size+9),size,ink,serif,w,500,"left"));
  }
  function cueText(b,u,instant=false){
    const cues=(b.diarySpec?.cues||b.clip?.lines)?.[lang]||[];
    const rows=evaluateSyncedDiaryCues(cues,u,b.dwell,lang,instant||state.typing==="instant").rows;
    return rows.at(-1)?.text||"";
  }
  function head(info){
    const x=W*.5,y=Math.max(69,H*.114);
    const date=info.date||formatDay(info.dayVal);
    label(date,x,y,clamp(H*.034,19,31),ivory,mono,W*.59,500,"center",2.6);
    if(H<530)return;
    const stats=[["SUBS",info.subs],["VIEWS",info.views],["DAY",Math.round(info.dayVal-ORIGIN_DAY)],["VOD",info.vod]];
    label(stats.map(([k,n])=>k+" "+Math.round(n).toLocaleString("en-US")).join("    /    "),x,y+28,clamp(W*.011,10,13),gold,mono,W*.92);
  }
  function artRect(w,x,y){return {x:x-w/2,y:y-w*9/32,w,h:w*9/16};}
  function wide(frac=1){
    const wh=Math.max(120,H-(portrait?185:188));
    return artRect(Math.min(W*frac,wh*16/9),W/2,H*.475);
  }
  function mixRect(a,b,k){return Object.fromEntries(Object.keys(a).map(p=>[p,lerp(a[p],b[p],k)]));}
  let frame=null;
  function archive(b,r,u,k){
    frame={...r,b,u,k};
    ctx.save();ctx.beginPath();ctx.rect(r.x,r.y,r.w,r.h);ctx.clip();
    const f=REDUCED_MOTION?1:1+.052*(1-Math.cos(u*.39));
    const a=r.w*f;
    picture(b.hero,r.x+(r.w-a)*.5,r.y+(r.h-a*9/16)*.5,a,a*9/16);
    const sweep=ctx.createLinearGradient(0,r.y,0,r.y+r.h);
    sweep.addColorStop(0,"#10062615");sweep.addColorStop(.8,"transparent");sweep.addColorStop(1,"#19072255");
    box(r.x,r.y,r.w,r.h,sweep);ctx.restore();
  }
  function book(b,t){
    const p=b.diaryPage,u=t-b.tStart;
    const winding=p===0&&t<8.6;
    const meta=winding?evaluateContinuousWindMetrics(t):{
      date:b.lockDate,dayVal:parseDay(b.lockDate),subs:b.lockSubs,views:b.lockViews,vod:b.lockVod
    };
    const k=camera(p,u),fade=1-ease(t,145.6,147.7);
    if(p && u<b.runDur){
      const q=chronoAccelEase(u/b.runDur);
      meta.dayVal=lerp(parseDay(b.fromDate),meta.dayVal,q);meta.date=formatDay(meta.dayVal);
      meta.subs=lerp(b.fromSubs,b.lockSubs,q);meta.views=lerp(b.fromViews,b.lockViews,q);meta.vod=lerp(b.fromVod,b.lockVod,q);
    }
    night(t,ease(t,1.18,4.2));
    if(t<2.28){
      if(t>.8&&!REDUCED_MOTION)drawLuminousSakuraPetal(ctx,W*(1-(t-.8)*.43),H*(.12+t*.19),25,-t,t,false,.4,ease(t,.8,1.25));
      return;
    }
    const small=portrait&&!winding;
    const scale=Math.min((W-28)/(small?488:1000),Math.max(112,H-(H<530?150:217))/(small?660:550),1.42);
    const cy=H*.542+(H<530?10:20);
    const zoom=REDUCED_MOTION?1:1+k*.22+(1-ease(t,2.28,2.8))*.22;
    const s=scale*zoom;
    const ox=W/2-(small?240:125*k)*s;
    const oy=cy-(small?180:258)*s;
    layer(0,0,1,0,fade*(1-ease(k,.45,.98))*ease(t,2.02,2.6),()=>head(meta));
    layer(ox,oy,s,0,fade*(1-ease(k,.6,1))*ease(t,2.28,2.66),()=>{
      const left=small?0:-480;
      ctx.shadowColor="#030616a6";ctx.shadowBlur=26;ctx.shadowOffsetY=14;
      box(left-15,-12,510-left,548,"#501827",11);ctx.shadowColor="transparent";
      box(left-9,-6,498-left,533,"#c8af86",6);
      box(0,500,17,57,"#b82240");
      if(!small){
        paper(-480,0,480,516);
        layer(-480,0,1,0,1,()=>leftPage(p,u,false));
      }else{
        layer(240,-81,.263,-.045,1,()=>{
          paper(-240,-258,480,516);
          layer(-240,-258,1,0,1,()=>leftPage(p,u,false));
        });
        label("PAGE   "+pad(p),73,-51,16,gold,mono,125);
        sun(406,-49,20,p===4||p===6,gold);
      }
      paper(0,0,480,516);
      line(0,0,0,516,"#674f3a96",2);
      label(p?"絵日記  /  "+pad(p):"DEBUT",32,33,15,red,mono,140,600,"left",1.5);
      label(winding?formatDay(meta.dayVal):b.lockDate,306,33,17,ink,mono,178,600);
      sun(426,33,13,b.diarySpec.weather==="moon",red);
      box(23,57,434,248,"#fff");
      if(!p&&!winding){
        label("@nakiriayame",54,100,18,red,mono,215,700,"left");
        label(ui("debutTweetBadge"),371,100,14,red,serif,103,600);
        wrapLines(ui("debutTweetText").replaceAll("\n"," "),54,143,364,16,6);
      }
      if(winding&&meta.hero!==undefined&&t>5)picture(meta.hero,29,62,422,237);
      for(let i=0;i<5;i++)line(32,355+i*32,447,355+i*32,"#77614542");
      const text=p?cueText(b,u):cueText(b,t-8.6);
      wrapLines(text,40,337,387,21,4);
      if(!winding)label(p?b.diarySpec.archiveMeta.split(" · ").at(-1):"2018.09.03",36,487,13,"#826e5a",sans,361,500,"left");
      if(u>b.dwell-3.2&&!winding){
        layer(428,471,1,-.21,ease(u,b.dwell-3.2,b.dwell-2.9),()=>{
          ctx.beginPath();ctx.arc(0,0,21,0,TAU);ctx.strokeStyle=red;ctx.lineWidth=2;ctx.stroke();label("余",0,0,20,red);
        });
      }
    });
    if(p&&fade>.002){
      const r=artRect(422*s,ox+240*s,oy+181*s);
      const rect=mixRect(r,wide(),k);
      layer(0,0,1,0,fade,()=>archive(b,rect,u,k));
    }
    if(REDUCED_MOTION)return;
    if(winding){
      for(const sp of WIND_LEAF_SPECS){
        const v=evaluateLeafProgress(sp,t);
        if(v.started&&!v.done)drawCurvedDiarySheet(getFrontPageTexture(sp),getBackPageTexture(),ox,oy+258*s,480*s,516*s,v.p,sp.flex,false,1,true);
      }
    }else if(p&&p!==3&&u<.4){
      const last=BEATS[p-1].diarySpec;
      const v=smoothstep(u/.4);
      drawCurvedDiarySheet(getFrontPageTexture({...last,key:"old"+p,hasPhoto:true}),getBackPageTexture(),ox,oy+258*s,480*s,516*s,v,1,true,1-ease(v,.45,1),!small);
    }
  }

  // The vortex is projected in depth. Only the nearest cards use the larger stills.
  function wall(t,opacity=1){
    const n=portrait?22:46;
    layer(W*.5,H*.5,1,REDUCED_MOTION?0:Math.sin(t*.45)*.056,opacity,()=>{
      for(let j=0;j<n;j++){
        const time=REDUCED_MOTION?0:t*.24, i=(j-Math.floor(time*n)%n+n)%n;
        const z=(j+(time*n%1))/n;
        const a=i*2.39996,rad=.1+.89*z*z;
        const w=Math.min(W,H*1.8)*(.025+.24*z*z);
        const x=Math.cos(a)*rad*W*.77,y=Math.sin(a)*rad*H*.8;
        const id=(i*17+Math.floor(time-j/n)*9+MEDIA.total_tiles)%MEDIA.total_tiles;
        layer(x,y,1,Math.sin(a)*.11,Math.sin(z*PI)**.6,()=>{
          if(z<.53)drawWallTile(id,-w/2,-w*.28125,w,w*.5625);
          else picture([36,37,3,38,6,8,9,11,12,13,14,17,20,23][i%14],-w/2,-w*.28125,w,w*.5625);
        });
      }
    });
  }
  function shutBook(x,y,sz,angle,opacity){
    layer(x,y,sz,angle,opacity,()=>{
      ctx.shadowColor="#010310bf";ctx.shadowBlur=22;ctx.shadowOffsetY=11;
      box(-169,-195,341,392,"#492835",10);ctx.shadowColor="transparent";
      box(-165,-193,330,386,"#e6cfaa",8);
      box(-175,-204,337,391,"#631e32",9);box(-150,-203,4,390,"#371627");
      ctx.strokeStyle="#efc79888";ctx.lineWidth=1;ctx.strokeRect(-135,-187,280,354);
      box(66,187,14,44,"#ae1435");
      flower(4,-77,25,gold,.4);
      label("なつやすみ",4,-5,21,gold,serif,255,500,"center",5);
      label("絵日記",4,38,30,ivory,serif,225,600,"center",6);
      label("NAKIRI  AYAME",4,129,11,gold,mono,229,500,"center",3);
    });
  }
  function transition(t){
    const {one,two,drop}=oneShot;
    const k=ease(t,145.75,147.81),out=ease(t,two,two+.33);
    if(t>=148.6)box(0,0,W,H,"#070611");
    box(0,0,W,H,"rgba(4,4,11,"+k*.86+")");
    const r=Math.min(W/640,H/590);
    shutBook(W/2,H/2,r*(1.15-.33*k),-.08*(1-k),ease(t,146.1,147.55)*(1-out));
    if(!REDUCED_MOTION)for(let i=0;i<64;i++){
      const a=i*2.4+t*.32,d=(.17+hash01(i)*.61)*(1-k)+out*(.25+hash01(i)*.85);
      layer(W/2+Math.cos(a)*W*d,H/2+Math.sin(a)*H*d,r*(.18+d),a,k,()=>{
        if(t>=two)picture([36,37,3,38,34,35,6][i%7],-77,-43,154,86);
        else flower(0,0,18,"#ffbecb",a);
      });
    }
    if(t>=one){
      const num=t<two?1:2;
      glow(W/2,H/2,H*.45,"#ff875788");
      label(num===1?"ONE":"TWO!",W/2,H/2,Math.min(H*.26,W*.3),ivory,mono,W*.94,900,"center",5);
    }
    if(!REDUCED_MOTION&&t>=drop)box(0,0,W,H,"rgba(255,240,206,"+(1-ease(t,drop,drop+.23))+")");
  }
  function montage(b,t){
    const u=t-b.tStart,v=t-b.tLock,idx=Number(b.id.slice(1));
    const a=Math.min(W/1150,H/678);
    if(idx===9){
      const d=t-oneShot.drop;
      box(0,0,W,H,"#170819");wall(d*1.71);
      const z=ease(d,1,2.8),r=wide(.69);
      layer(W/2,H*.43,REDUCED_MOTION?1:.3+.7*z-.10*ease(d,5,11),REDUCED_MOTION?0:(-.14+.16*z)*(1-ease(d,4,6)),z,()=>{
        box(-r.w*.55,-r.h*.57,r.w*1.1,r.h*1.14,"#ffdc88");
        picture(8,-r.w/2,-r.h/2,r.w,r.h);
      });
      layer(W/2,H*(portrait?.734:.775),1,0,ease(d,2,3),()=>{
        box(-W*.5,-a*63,W,a*144,"#180a15e8");
        label("グッバイ宣言",0,0,Math.min(68*a+(REDUCED_MOTION?0:4*Math.sin(d*3)),W*.127),"#ffe5a2",serif,W*.9,900,"center",5);
        label("2021.05.22     /     COVER",0,54*a,Math.max(11,15*a),ivory,mono,W*.9,600,"center",2);
      });
      return;
    }
    if(idx===15){dance(v);return;}
    const hush=idx===14;
    box(0,0,W,H,"#0c0811");
    glow(W*.5,H*.46,H*.87,idx===13?"#b31936":"#633654");
    if(!hush)wall(u,v<0?.92:.3);
    if(idx===11){
      const k=ease(u,2,5), r=wide(.7), h=r.h*.85;
      layer(W/2,H*.49,a,0,1-k,()=>stageSketch(0,0,1.6));
      [12,14].forEach((id,i)=>{
        const side=i*2-1;
        const angle=REDUCED_MOTION?0:Math.sin(u*.62);
        layer(W/2+side*r.w*.235,H*.46+side*h*.18,1+side*angle*.09,side*.09,k,()=>{
          picture(id,-r.w*.32,-r.w*.18,r.w*.64,r.w*.36);
        });
      });
      label("宵の余、良い！  ×  夢花火",W/2,H*.785,Math.max(18,39*a),gold,serif,W*.9,600);
      if(!REDUCED_MOTION)burst(u,W*.27,H*.3,2.8,.7);
    }else if(idx===13){
      for(let i=0;i<12;i++){
        const x=W*(i%2?.96:.04)+Math.sin(i*4)*W*.061;
        const y=H*((hash01(i)+u*.09)%1);
        glow(x,y,55,"#f65a2bad");disc(x,y,12,"#fdac69");
      }
      const r=wide(.74),k=.8+.22*ease(u,0,6);
      layer(W/2,H*.46,k,0,ease(u,0,1.4),()=>picture(22,-r.w/2,-r.h/2,r.w,r.h));
      const curtain=W*.51*(1-ease(u,.3,2.8));
      box(0,0,curtain,H,"#551124");box(W-curtain,0,curtain,H,"#551124");
      label("2025.05.04   /   VISUAL UPDATE",W/2,H*.814,Math.max(12,18*a),gold,mono,W*.95,500,"center",2);
    }else{
      const k=idx===16?ease(v,3.3,4.2)*(1-ease(v,11,14)):ease(u,0,b.runDur);
      const r=mixRect(wide(.55),wide(idx===16?1:.76),k);
      if(idx===10&&v<0)label("1,000,000",W/2,H*.45,Math.max(52,140*a),gold,mono,W*.95,800);
      else archive(b,r,v,1);
      const names={10:"1,000,000  /  2021.07.08",12:"5TH ANNIVERSARY  /  2023.09.03",14:"REPLAY  /  2025.01.19",16:"8TH ANNIVERSARY  /  2026.09.03"};
      if(r.y>85)label(names[idx],W/2,r.y-23,Math.max(11,17*a),gold,mono,W*.9,500,"center",2);
      if(hush)box(0,0,W,H,"rgba(3,3,9,"+ease(v,8.7,9.62)+")");
      if(idx===16&&v>13){
        const q=ease(v,13,15.4);
        box(0,0,W,H,"rgba(3,3,9,"+q+")");
        layer(W/2,H/2,1,0,q,()=>{
          label("3,023 DAYS",0,-15,Math.max(35,61*a),ivory,serif,W*.86,500,"center",5);
          label("2018.09.03    —    2026.12.13",0,39,Math.max(11,15*a),gold,mono,W*.92);
        });
      }
    }
    texture();
  }
  // Perspective tiers, light sticks and trusses, independent of the paper camera.
  function beam(x,y,tx,ty,width,color,power){
    if(power<=0)return;
    ctx.save();ctx.globalCompositeOperation="lighter";ctx.globalAlpha*=unit(power);
    const g=ctx.createLinearGradient(x,y,tx,ty);
    g.addColorStop(0,color+"ce");g.addColorStop(.58,color+"4a");g.addColorStop(1,color+"09");
    ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(x-2,y);ctx.lineTo(x+2,y);ctx.lineTo(tx+width,ty);ctx.lineTo(tx-width,ty);ctx.fill();
    glow(x,y,width*.5,color+"c2");glow(tx,ty,width,color+"a2");disc(x,y,3,ivory);ctx.restore();
  }
  function arena(t,drive,intensity,lit){
    const cx=W/2,cy=H*.64,R=Math.max(W,H*.95);
    const horizon=H*.68,colors=["#ffb66c","#ff527a","#9fc8ff"];
    box(0,0,W,H,"#070619");
    glow(cx,cy,R*.6,"#511633ac");
    const move=REDUCED_MOTION?0:t;
    // Elliptical balcony edge and roof structure.
    for(let row=0;row<6;row++){
      const k=row+.7;
      ctx.beginPath();ctx.ellipse(cx,-H*.31,W*(.54+k*.044),H*(.39+k*.043),0,0,PI);
      ctx.strokeStyle=row%2?"#734a6561":"#9ec7ff38";ctx.lineWidth=1;ctx.stroke();
      for(let j=0;j<46;j++){
        const a=PI*(j/45);
        const x=cx+Math.cos(a)*W*(.54+k*.044),y=-H*.31+Math.sin(a)*H*(.39+k*.043);
        if(row===3&&j%3===0)beam(x,y,cx+Math.sin(move*.45+j)*W*.49,cy,R*.052,colors[j%3],intensity*.32);
        disc(x,y,1.3,row===3?gold:"#96819485");
      }
    }
    for(let side of [-1,1]){
      for(let tier=0;tier<3;tier++){
        for(let i=0;i<65;i++){
          const z=i/64,d=z*z;
          const x=cx+side*W*(.095+d*.43),y=horizon-H*(.064+tier*.052+d*(.14+tier*.074));
          if(i){
            const last=(i-1)**2/4096;
            line(x,y,cx+side*W*(.095+last*.43),horizon-H*(.064+tier*.052+last*(.14+tier*.074)),tier%2?"#c28a4e":"#aa6994",.65+1.5*d);
          }
          for(let r=0;r<6;r++){
            const seed=i*14+r+tier*124+side*15;
            const h=hash01(seed);
            if(h<.21)continue;
            const py=y+(r+h)*H*(.006+.009*d);
            box(x,py,1+d*1.6,1+d*1.6,["#ea7393","#7c6284","#ffc397","#8281b4"][Math.floor(h*4)]);
          }
        }
      }
    }
    box(cx-W*.27,horizon-H*.027,W*.54,H*.032,"#211229");
    line(cx-W*.27,horizon-H*.026,cx+W*.27,horizon-H*.026,"#ffb889",1.5);
    for(let i=0;i<7;i++){
      const y=horizon+i*H*.009;
      line(cx-W*(.078+i*.009),y,cx+W*(.078+i*.009),y,"#ca856f8a");
    }
    for(let i=0;i<3;i++){
      const x=cx+(i-1)*W*.225;
      beam(x,H*.17,cx+(i-1)*W*.18*(1-intensity),cy,W*.075,colors[i],lit[i]);
    }
    // Perspective floor. Near light sticks grow and sweep faster than distant ones.
    for(let j=0;j<26;j++){
      const d=(j/25)**1.9,y=horizon+(H-horizon)*d;
      const n=portrait?49:97;
      for(let i=0;i<n;i++){
        const s=i+123*j,v=hash01(s),x=(i+v)/n*W;
        if(Math.abs(x-cx)<W*(.05+d*.07)&&d<.35)continue;
        const yy=y+H*(hash01(s+394)-.5)*(.011+d*.069);
        const h=H*(.004+d*(.009+.025*v)),dx=h*.46*Math.sin(move*3+v*6+3*d);
        const c=colors[Math.floor(hash01(s+99)*3)];
        line(x,yy,x+dx,yy-h,c+(v>.27?"da":"65"),.9+d*2.4);
        if(v>.948)glow(x+dx,yy-h,h*1.6,c+"6e");
      }
    }
    if(drive<1){
      const k=REDUCED_MOTION?1:ease(drive,0,1);
      const x=W*(.47-.47*k),y=H*(.43-.43*k);
      for(let side of [-1,1]){
        const l=side<0?0:W-x;
        box(l,0,x,H,"#070612");
        for(let j=0;j<5;j++){
          const edge=side<0?x:W-x;
          line(edge,cy,edge+side*x,cy+(j-2)*H*.32,"#a6606040",2);
        }
      }
      box(0,0,W,y,"#05040d");box(0,H-y,W,y,"#05040d");
      glow(cx,cy,Math.min(W,H)*.46,"rgba(255,222,170,"+(1-k)*.86+")");
    }
  }
  function burst(seconds,x,y,delay,scale){
    if(seconds<delay||REDUCED_MOTION)return;
    const t=seconds-delay,r=Math.min(W,H)*scale;
    const cnt=portrait?144:248;
    for(let j=0;j<cnt;j++){
      const v=hash01(j+49),u=Math.max(0,t-v*.45);
      const angle=j*2.399;
      const dist=(.23+.76*hash01(j*5))*(1-Math.exp(-u*1.1));
      const px=x+Math.cos(angle)*dist*r*1.32,py=y+Math.sin(angle)*dist*r*.87+r*(u*u*.032-.11*u);
      const s=(3+9*v)*scale;
      layer(px,py,1,0,ease(u,0,.22)*(1-ease(u,3.3,5.5)),()=>{
        if(j%4===0)flower(0,0,s,j%3?"#fba2af":"#ffdfaa",angle+u*.74);
        else{
          ctx.rotate(angle+u*2);ctx.scale(.3+.7*Math.abs(Math.sin(j+u*2)),1);
          traceNotchedSakuraPetal(ctx,s);ctx.fillStyle=j%3?"#ffb2c5":"#ffe1a6";ctx.fill();
        }
      });
    }
  }
  function dance(t){
    // A visual archive of the seven years, for a preview without a music stream.
    const reels=[
      [0,36,3,5,6,7,8,9],[10,11,12,13,14,15,16,17],
      [18,19,20,21,22,23,24,23]
    ];
    const segment=t<31.6?0:t<57.4?1:2;
    const u=unit((t-[0,31.6,57.4][segment])/[31.6,25.8,31][segment]);
    arena(t,unit(t/3),.38+segment*.18,[.72,.85,.7]);
    if(t<4){
      layer(W/2,H*.46,Math.min(W/490,H/440),0,1-ease(t,2,4),()=>{
        paper(-190,-140,380,280);stageSketch(0,0,1);
      });
    }
    const d=u*8,i=Math.min(7,Math.floor(d)),local=d-i,id=reels[segment][i];
    const w=Math.min(W*.79,H*1.06);
    layer(W/2,H*.456,REDUCED_MOTION?1:.94+.06*local,0,ease(t,2,4)*(1-ease(t,84.6,88.4)),()=>{
      const prevId=i?reels[segment][i-1]:segment?reels[segment-1][7]:0;
      picture(prevId,-w/2,-w*9/32,w,w*9/16);
      picture(id,-w/2,-w*9/32,w,w*9/16,ease(local,0,.18));
      label(MEDIA.heroes[id][1].replaceAll("-","."),0,-w*.28125-20,14,ivory,mono,w,600,"center",3);
    });
    label("7TH ANNIVERSARY    /    2025.09.03",W/2,H*.797,clamp(W*.013,11,17),gold,mono,W*.86,600,"center",2);
    label("天女繚華",W/2,H*.858,clamp(W*.035,23,47),ivory,serif,W*.93,700,"center",8);
    if(t>57)burst(t,W*.45,H*.54,57.4,1);
    box(0,0,W,H,"rgba(2,2,7,"+Math.max(1-ease(t,-.45,.5),ease(t,86,88.4))+")");
  }
  function ariake(t){
    const r=Math.min(W/640,H/680),cx=W/2,cy=H/2;
    const split=ease(t,5.15,6.8),drive=ease(t,9.3,11.7);
    const climax=ease(t,14.35,15.12),final=ease(t,17.7,18.6);
    if(t<9.8){
      night(75+t,ease(t,0,1.1));
      shutBook(cx,cy,r*1.12,-.07, ease(t,0,.65)*(1-ease(t,2,2.9)));
      if(t>1.9){
        const p=ease(t,1.9,3.2);
        layer(cx,cy,r*(.85+p*.15),-.06*(1-p),p*(1-ease(t,5,6.1)),()=>{
          paper(-240,-258,480,516);
          layer(-240,-258,1,0,1,()=>leftPage(6,20,true));
          glow(0,-93,112,"rgba(255,187,48,"+ease(t,3.2,4.3)+")");
          if(p<1&&!REDUCED_MOTION)drawCurvedDiarySheet(getFrontPageTexture({hero:35,key:"return",hasPhoto:true}),getBackPageTexture(),-240,0,480,516,p,.95,true,1-p,true);
        });
        if(t>=3.05){
          const s=portrait?Math.min(W/484,H/730):Math.min(W/1020,H/480);
          for(const day of [2,1]){
            const side=day*2-3;
            const x=cx+(portrait?0:side*219*s)*split;
            const y=cy+lerp(133*r,portrait?side*108*s:0,split);
            const z=REDUCED_MOTION?1:1+drive*3;
            ticket(day,x,y,lerp(.84*r,s,split)*z,lerp(-.074,side*.03,split),ease(t,5.68+day*.33,7.45+day*.235));
          }
          layer(cx,cy,1,0,ease(t,7.9,8.9),()=>{
            label("有明アリーナ",0,(portrait?272:154)*s,32*s,ivory,serif,W*.88,600,"center",6);
          });
        }
      }
    }
    if(t>=9.3){
      const lights=[0,1,2].map(i=>ease(t,11.7+i*.78,12.02+i*.78));
      layer(0,0,1,0,ease(t,9.3,9.8),()=>arena(t,drive,climax,lights));
      const names=["白上フブキ","百鬼あやめ","大神ミオ"];
      names.forEach((name,i)=>{
        const x=portrait?cx:cx+(i-1)*W*.262;
        const y=portrait?cy+(i-1)*H*.082:H*.485;
        layer(x,y,1,0,lights[i]*(1-ease(t,14.14,14.53)),()=>{
          label(name,0,0,clamp(W*.034,25,46),ivory,serif,W*(portrait?.92:.25),600,"center",3);
        });
      });
      if(t>=14.25){
        burst(t,cx,H*.53,14.25,1.14);
        if(!REDUCED_MOTION){
          for(let j=0;j<48;j++){
            const side=j%2===0?1:-1,dt=t-14.3;
            const x=cx+side*(.31+.24*hash01(j))*W;
            const y=H*(1-(dt*(.21+.08*hash01(12+j))+hash01(j*31))%1.12);
            const f=(.48+.52*Math.cos(j+t*.79))*climax;
            layer(x,y,1,0,f,()=>{
              const r=4+20*hash01(j*9);
              glow(0,0,r*2.75,"#ffab865e");
              flower(0,0,r,j%4?"#ffb1c0":"#ffe8a4",j+t*.52);
            });
          }
        }
        const shade=ctx.createLinearGradient(0,0,0,H);
        shade.addColorStop(0,"#06051311");shade.addColorStop(.46,"#100516eb");shade.addColorStop(.75,"#090412a1");shade.addColorStop(1,"transparent");
        layer(0,0,1,0,climax,()=>box(0,0,W,H,shade));
        if(!REDUCED_MOTION)box(0,0,W,H,"rgba(255,234,199,"+(.72*Math.sin(PI*ease(t,14.32,14.94)))+")");
        const size=Math.min(W/(portrait?435:1200),H/(portrait?740:665));
        layer(cx,cy,size*(REDUCED_MOTION?1:1.065-.065*climax),0,climax,()=>{
          const width=portrait?400:1050;
          ctx.shadowColor="#200a18";ctx.shadowBlur=10;
          label("AyaFubuMi  1st Live",0,portrait?-155:-142,portrait?16:25,gold,serif,width,600,"center",4);
          if(portrait){
            label("百花繚乱",0,-87,65,ivory,serif,width,700,"center",5);
            label("あやふぶみ",0,-20,41,"#ffcbc3",serif,width,700,"center",7);
          }else{
            label("百花繚乱あやふぶみ",0,-52,92,ivory,serif,width,700,"center",7);
          }
          line(-width*.39,29,width*.39,29,"#ebc78d9a");
          flower(0,29,11,gold,.27);
          label("TOKYO    /    有明アリーナ",0,64,portrait?17:24,gold,serif,width,600,"center",3);
          label("2027.02.13   陽花の宴      02.14   月華の宴",0,111,portrait?16:24,ivory,serif,width*.94,600,"center",1.1);
          layer(0,portrait?216:188,1,0,final,()=>label(tr("下一頁，我們在有明見。","次の頁は、有明で。","See you in Ariake."),0,0,portrait?22:30,ivory,serif,width,500,"center",2));
        });
      }
      texture();
    }
  }
  // One visible speech player. No hidden decks or autoplay of a second player.
  let voices=!preview && location.protocol!=="file:", player=null, ready=false,loading=false;
  let ambientLag=0;
  let pending="",failed="",lastRect="",requestAt=0,playing=false,clipClock=-1;
  let positioning=null;
  function stopVoice(){
    const running=Boolean(pending && ready);
    live.hidden=true;pending="";playing=false;clipClock=-1;
    if(running)player.pauseVideo();
  }
  function failVoice(){
    failed=pending;stopVoice();
  }
  function loadVoice(){
    if(loading||location.protocol==="file:")return;
    loading=true;
    const init=()=>{
      if(player)return;
      player=new YT.Player("avPlayer",{
        width:"100%",height:"100%",playerVars:{playsinline:1,origin:location.origin,rel:0},
        events:{
          onReady:()=>{ready=true;},
          onError:failVoice,onAutoplayBlocked:failVoice,
          onStateChange:e=>{
            if(!pending||!ready)return;
            if(e.data===1){
              if(state.hold){player.pauseVideo();return;}
              playing=true;
            }else if(e.data===0)failVoice();
            else if(e.data===2&&playing&&!state.hold){pause(true);}
          }
        }
      });
    };
    if(window.YT?.Player)return init();
    const prior=window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady=()=>{try{prior?.();}finally{init();}};
    const script=document.createElement("script");
    script.src="https://www.youtube.com/iframe_api";script.async=true;
    script.onerror=()=>{loading=false;};
    document.head.appendChild(script);
  }
  function syncVoice(){
    const c=frame?.b.clip;
    if(scrubbing||!voices||!ready||!frame||!c||c.kind!=="voice"||frame.u<0||
      frame.u>=c.end-c.start||failed===frame.b.id||state.phase!=="play"||
      (frame.b.diaryPage && frame.b.diaryPage!==3 && frame.u<.39 && !REDUCED_MOTION)||
      (frame.b.id==="b8"&&state.t>146.95)||(frame.b.id==="b16"&&frame.u>14.25)){
      stopVoice();return;
    }
    let {x,y,w,h,b,u}=frame;
    // A player must remain usable even on a phone.
    if(w<200||h<200){
      w=Math.min(W,Math.max(200,w));h=200;x=clamp(x,0,W-w);y=clamp(y,44,H-h-106);
    }
    if(H<350||W<200||y<0||y+h>H){stopVoice();return;}
    if(!sub.hidden && y+h>sub.getBoundingClientRect().top-5)y=Math.max(46,sub.getBoundingClientRect().top-5-h);
    const transform="translate3d("+Math.round(x)+"px,"+Math.round(y)+"px,0)";
    const key=[transform,Math.round(w),Math.round(h)].join("/");
    if(lastRect!==key){
      const geom={transform,width:Math.round(w)+"px",height:Math.round(h)+"px"};
      positioning?.cancel();
      positioning=live.animate([geom,geom],{duration:1,fill:"both"});
      lastRect=key;
    }
    if(pending!==b.id&&!state.hold){
      stopVoice();pending=b.id;requestAt=performance.now();live.hidden=false;
      if(state.muted)player.mute();else player.unMute();
      player.loadVideoById({videoId:c.vid,startSeconds:c.start+u,endSeconds:c.end});
    }
  }
  function syncedTime(now,dt){
    const t=state.t+dt;
    if(!pending||!ready||frame?.b.id!==pending)return t;
    const b=frame.b,c=b.clip;
    const baseT=b.diaryPage?b.tStart:b.tLock;
    if(!playing){
      ambientLag+=dt;
      if(now-requestAt>2600)failVoice();
      // Keep the ambient motion going while a new clip connects, without
      // advancing subtitles far enough to require a visible rewind.
      return now-requestAt<2400 ? state.t : t;
    }
    const pos=player.getCurrentTime()-c.start;
    if(!Number.isFinite(pos)||pos<-.25||pos>c.end-c.start+.5){
      if(now-requestAt>1500)failVoice();
      return t;
    }
    if(pos!==clipClock){clipClock=pos;requestAt=now;}
    if(now-requestAt>2300){failVoice();return t;}
    return Math.max(baseT,baseT+pos);
  }
  function subtitles(){
    const show=frame&&frame.b.clip?.kind==="voice"&&(frame.k>.35||frame.h<180&&voices&&ready)&&!(frame.b.id==="b16"&&frame.u>=14.25);
    const s=show?cueText(frame.b,frame.u,true):"";
    if(s!==sub.textContent)sub.textContent=s;
    sub.hidden=!s;
  }
  function paint(){
    if(!state.active)return;
    ctx.setTransform(DPR,0,0,DPR,0,0);
    ctx.globalAlpha=1;ctx.shadowColor="transparent";ctx.clearRect(0,0,W,H);frame=null;
    const t=state.t,b=findBeat(t);
    if(state.phase==="gate")cover();
    else if(state.phase==="credits")night(90+creditsTime);
    else{
      if(b.act===1)book(b,t);
      if(t>=145.75&&t<oneShot.drop+.23)transition(t);
      else if(b.act===5)ariake(t-END);
      else if(b.act!==1)montage(b,t);
      if(document.activeElement!==select&&select.value!==b.id)select.value=b.id;
      if(!scrubbing)range.value=t;
      el("time").textContent=clock(t);
      wrap.classList.toggle("is-cinema-mv",b.act===3||frame?.k>.74);
      wrap.classList.toggle("av-final",b.act===5);
      wrap.classList.toggle("av-compact",b.act!==1||t<8.6);
    }
    subtitles();syncVoice();
  }
  function soundBetween(a,b){
    if(state.muted||b-a>.3||a>b)return;
    const crossed=v=>a<v&&b>=v;
    if(WIND_LEAF_SPECS.some((sp,i)=>i%2===0&&crossed(sp.t0)))playWindPageFlutter(.42);
    if(BEATS.slice(1,8).some(s=>crossed(s.tStart))||crossed(END+2.1)||crossed(END+5.3))playPaperTurnSound();
    if(crossed(8.6)||crossed(147.6)||crossed(END+8.8))playPaperSettleRest();
    if(crossed(oneShot.one)||crossed(END+11.7)||crossed(END+12.48)||crossed(END+13.26))playOpticalTick(.7);
    if(crossed(oneShot.two)||crossed(226.8)||crossed(END+14.42))playSubImpact(true);
  }
  function loop(now){
    if(!state.active)return;
    const dt=prev?Math.min(.15,(now-prev)/1000):0;
    prev=now;
    if(!state.hold&&!scrubbing){
      if(state.phase==="play"){
        const t=state.t;
        state.t=Math.min(duration,syncedTime(now,dt));
        soundBetween(t,state.t);
        if(state.t>=duration)roll();
        paint();
      }else if(state.phase==="gate"&&!REDUCED_MOTION){
        gateTime+=dt;paint();
      }else if(state.phase==="credits"){
        creditsTime+=dt;
        if(!REDUCED_MOTION&&!touching){
          creditScroll+=dt*34;credits.scrollTop=creditScroll;
        }
      }
    }
    raf=requestAnimationFrame(loop);
  }
  let scrubbing=false,creditScroll=0,touching=false,focusBefore=null;
  function setWords(){
    const copy={
      play:tr("▶  播放八年序幕","▶  はじめから","▶  Play chronicle"),
      last:tr("直達有明","有明へ","Ariake"),
      exit:tr("進入專區 ↗","専区へ ↗","Archive ↗"),
      lang:tr("繁中","日本語","EN"),
      pause:state.hold?tr("播放","再生","Play"):tr("暫停","停止","Pause"),
      voice:voices?tr("原音開","肉声 ON","Voice on"):tr("圖文版","写真版","Photo mode"),
      typing:state.typing==="instant"?tr("整句","全文","Phrase"):tr("逐字","一文字","Type"),
      sound:state.muted?tr("靜音","消音","Muted"):tr("音效開","音 ON","Sound on")
    };
    all("[data-action]").forEach(btn=>{if(copy[btn.dataset.action])btn.textContent=copy[btn.dataset.action];});
    const current=select.value;
    select.replaceChildren();
    BEATS.forEach((b,i)=>select.add(new Option(pad(i+1)+"  "+(b.i18n?.[lang].pin||"AyaFubuMi 1st Live"),b.id)));
    select.add(new Option(tr("片尾年表","年表","Credits"),"credits"));
    select.value=current||"b1";
    const shortcuts=el(".av-shortcuts");
    shortcuts.replaceChildren();
    [[101.6,tr("⑥ 舞台的夢","⑥ 夢","⑥ The dream")],[144.5,"One, Two!"],[226.6,tr("七週年","7周年","7th Live")]].forEach(([t,s])=>{
      const button=document.createElement("button");button.textContent=s;button.onclick=()=>start(t);shortcuts.append(button);
    });
  }
  function phase(p){
    state.phase=p;
    wrap.dataset.phase=p;
    el(".av-gate").hidden=p!=="gate";el(".av-tools").hidden=p==="gate";credits.hidden=p!=="credits";
    if(p!=="play")stopVoice();
    if(p==="credits")select.value="credits";
  }
  function roll(){
    state.t=duration;phase("credits");creditsTime=creditScroll=0;touching=false;
    credits.innerHTML='<h2>'+ui("creditsTitle")+'</h2>'+
      CREDITS_ERAS_I18N[lang].map(group=>'<h3>'+group.era+'</h3>'+group.items.map(([date,s])=>'<p><b>'+date+'</b>'+s+'</p>').join("")).join("")+
      '<h2>'+ui("codaTitle")+'</h2><button data-action="play">'+ui("btnReplay")+'</button><button data-action="exit">'+ui("btnEnterZoneDock")+'</button>';
    credits.scrollTop=0;range.value=duration;el("time").textContent=clock(duration);
    paint();
  }
  function pause(hold){
    state.hold=hold;prev=0;
    if(!hold&&state.phase==="credits"){creditScroll=credits.scrollTop;touching=false;}
    if(pending&&ready){
      if(hold)player.pauseVideo();else{requestAt=performance.now();player.playVideo();}
    }
    setWords();paint();
  }
  function enter(){
    stopVoice();state.active=false;cancelAnimationFrame(raf);
    wrap.hidden=true;document.body.classList.remove("ay-intro-active");
    focusBefore?.focus?.();
    if(preview)location.href="https://holodocchi.com/ayame/?skip_intro=1";
  }
  function open(){
    if(!state.active){
      focusBefore=document.activeElement;
      state.active=true;wrap.hidden=false;document.body.classList.add("ay-intro-active");
      loadArt();prev=0;raf=requestAnimationFrame(loop);
    }
    state.t=0;state.hold=false;phase("gate");setWords();resize();
    el('[data-action="play"]').focus({preventScroll:true});
  }
  function seek(sec){
    if(!state.active)open();
    stopVoice();failed="";prev=0;
    ambientLag=0;
    state.t=clamp(+sec||0,0,duration);
    if(state.t>=duration){roll();return;}
    phase("play");select.value=findBeat(state.t).id;paint();
  }
  function start(t=0){
    if(!state.active)open();
    ensureAudio();if(voices)loadVoice();state.hold=false;
    seek(t);setWords();
  }
  function jump(id){
    const b=BEATS.find(v=>v.id===id);
    if(b)start(b.tStart);
    else if(id==="credits")start(duration);
  }
  function typing(value){
    state.typing=value==="instant"?"instant":"typewriter";setWords();paint();
    dispatchEvent(new CustomEvent("ayame:diary-mode-change",{detail:{typing:state.typing}}));
  }
  const actions={
    play:()=>start(),last:()=>start(END),exit:enter,pause:()=>pause(!state.hold),
    lang:()=>{
      lang=({zh:"ja",ja:"en",en:"zh"})[lang];
      try{localStorage.setItem("holodocchi.talent.lang",lang);}catch{}
      setWords();if(state.phase==="credits")roll();else paint();
    },
    typing:()=>typing(state.typing==="instant"?"typewriter":"instant"),
    sound:()=>{
      ensureAudio();state.muted=!state.muted;
      if(ready){if(state.muted)player.mute();else player.unMute();}
      setWords();
    },
    voice:()=>{
      if(location.protocol==="file:")return;
      voices=!voices;failed="";
      if(voices)loadVoice();else stopVoice();
      setWords();paint();
    }
  };
  wrap.addEventListener("click",e=>actions[e.target.closest("button")?.dataset.action]?.());
  if(location.protocol==="file:")el('[data-action="voice"]').hidden=true;
  range.addEventListener("pointerdown",()=>{scrubbing=true;stopVoice();});
  range.addEventListener("input",()=>seek(range.value));
  const release=()=>{if(scrubbing){scrubbing=false;prev=0;paint();}};
  window.addEventListener("pointerup",release);window.addEventListener("pointercancel",release);
  select.addEventListener("change",()=>jump(select.value));
  function manualScroll(){
    if(!state.hold)pause(true);
    touching=true;
  }
  credits.addEventListener("wheel",manualScroll,{passive:true});
  credits.addEventListener("pointerdown",e=>{if(!e.target.closest("button"))manualScroll();});
  window.addEventListener("resize",()=>{if(state.active)resize();});
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&state.active&&state.phase==="play")pause(true);});
  window.addEventListener("keydown",e=>{
    if(!state.active)return;
    if(e.key==="Tab"){
      const focusable=[...wrap.querySelectorAll("button,input,select,[tabindex]")].filter(n=>n.getClientRects().length);
      const first=focusable[0],last=focusable.at(-1);
      if(e.shiftKey && document.activeElement===first){e.preventDefault();last.focus();}
      else if(!e.shiftKey && document.activeElement===last){e.preventDefault();first.focus();}
      return;
    }
    if(e.key==="Escape"){e.preventDefault();enter();return;}
    if(e.target.matches("input,select")||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.key===" "){
      e.preventDefault();if(state.phase==="gate")start();else pause(!state.hold);
    }else if(e.key==="ArrowRight"||e.key==="ArrowLeft"){
      e.preventDefault();const i=BEATS.indexOf(findBeat(state.t));
      start(BEATS[Math.max(0,i+(e.key==="ArrowRight"?1:-1))]?.tStart??duration);
    }
  });
  const api={openGate:open,replay:()=>start(),enterZone:enter,warpToTime:seek,jumpToBeatId:jump,
    jumpToDebutPage:()=>start(8.6),jumpToWindRewind:()=>start(2.02),jumpToFinaleCredits:()=>start(duration),
    setDiaryTypingMode:typing,getDiaryModes:()=>({typing:state.typing}),resetFirstVisit:open,
    pause:()=>pause(true),resume:()=>pause(false),time:()=>state.t, duration};
  window.AyameChronicleIntro=api;
  window.RobocoChronicleIntro??=api;
  if(preview||params.get("intro")==="1")open();
})();
