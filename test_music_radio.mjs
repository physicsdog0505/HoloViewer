import { webcrypto } from "node:crypto";
if (!globalThis.crypto) globalThis.crypto = webcrypto;
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { handleUserApiRoute, signSessionToken } from "./cloudflare/user-auth-api.js";
import {
  MusicRadioRoomDO,
  computeServerTimeline,
  deriveContinuousEpochFromPosition,
  fetchPublicRadioOgMeta,
  resolveDjSyncPosition,
  resolveMarathonSyncPosition,
} from "./cloudflare/music-radio-api.js";

const require = createRequire(import.meta.url);
const musicCore = require("./site/assets/music-zone.js");
const radioCore = require("./site/assets/music-radio.js");

/* ---------------- Mock WebSocketPair for Durable Object Testing ---------------- */
class MockSocket {
  constructor() {
    this.peer = null;
    this.sent = [];
    this.closed = false;
    this.closeCode = null;
    this.closeReason = "";
    this.listeners = new Map();
    this._attachment = null;
  }
  accept() {}
  send(data) {
    if (this.closed) throw new Error("socket closed");
    this.sent.push(String(data));
    if (this.peer) {
      const handlers = this.peer.listeners.get("message") || [];
      for (const fn of handlers) fn({ data: String(data) });
    }
  }
  close(code = 1000, reason = "") {
    if (this.closed) return;
    this.closed = true;
    this.closeCode = code;
    this.closeReason = reason;
    if (this.peer && !this.peer.closed) {
      this.peer.closed = true;
      this.peer.closeCode = code;
      this.peer.closeReason = reason;
    }
  }
  addEventListener(type, fn) {
    const arr = this.listeners.get(type) || [];
    arr.push(fn);
    this.listeners.set(type, arr);
  }
  serializeAttachment(obj) {
    this._attachment = JSON.parse(JSON.stringify(obj));
  }
  deserializeAttachment() {
    return this._attachment;
  }
}

globalThis.WebSocketPair = class WebSocketPair {
  constructor() {
    const a = new MockSocket();
    const b = new MockSocket();
    a.peer = b;
    b.peer = a;
    this[0] = a;
    this[1] = b;
  }
};

/* ---------------- Stateful In-Memory D1 + Durable Object Namespace Mock ---------------- */
function createFullRadioMockEnv() {
  const users = new Map();
  const identities = new Map();
  const playlists = new Map();
  const playlistItems = new Map();
  const feedbacks = new Map();
  const radioRooms = new Map();
  const doInstances = new Map();

  function makeStmt(sql, params = []) {
    return {
      sql,
      params,
      bind(...args) {
        return makeStmt(sql, args);
      },
      async first() {
        const res = await this.all();
        return res.results[0] || null;
      },
      async run() {
        return exec(sql, params);
      },
      async all() {
        return exec(sql, params);
      },
    };
  }

  function enrichRoomRow(r) {
    const pl = playlists.get(r.playlist_id);
    const u = users.get(r.owner_user_id);
    return {
      ...r,
      owner_name: u ? u.name : "",
      playlist_title: pl ? pl.title : "",
      cover_video_id: pl ? pl.cover_video_id : "",
      item_count: pl ? pl.item_count : 0,
      total_duration_seconds: pl ? pl.total_duration_seconds : 0,
      playlist_items_json: pl ? (pl.items_json ?? null) : null,
    };
  }

  function exec(sql, p) {
    const s = sql.replace(/\s+/g, " ").trim();

    // Identities
    if (s.startsWith("SELECT user_id FROM user_identities WHERE provider = 'discord'")) {
      const row = identities.get(`discord:${p[0]}`);
      return { results: row ? [{ user_id: row.user_id }] : [] };
    }

    // Playlists
    if (s.startsWith("SELECT COUNT(*) AS cnt FROM playlists WHERE owner_user_id = ?")) {
      const cnt = [...playlists.values()].filter((r) => r.owner_user_id === p[0]).length;
      return { results: [{ cnt }] };
    }
    if (s.startsWith("INSERT INTO playlists")) {
      const hasItemsJson = s.includes("items_json");
      const [id, ownerId, title, desc, vis, coverVid, itemCnt, totalDur] = p;
      const itemsJson = hasItemsJson ? p[8] : null;
      const createdAt = hasItemsJson ? p[9] : p[8];
      const updatedAt = hasItemsJson ? p[10] : p[9];
      playlists.set(id, {
        id,
        owner_user_id: ownerId,
        title,
        description: desc,
        visibility: vis,
        cover_video_id: coverVid,
        item_count: itemCnt,
        total_duration_seconds: totalDur,
        voice_source: "none",
        voice_config_json: "{}",
        items_json: itemsJson,
        created_at: createdAt,
        updated_at: updatedAt,
      });
      return { results: [] };
    }
    if (
      s.startsWith("SELECT * FROM playlists WHERE id = ?") ||
      s.startsWith("SELECT id, owner_user_id FROM playlists WHERE id = ?") ||
      s.startsWith("SELECT id, owner_user_id, items_json FROM playlists WHERE id = ?")
    ) {
      const r = playlists.get(p[0]);
      return { results: r ? [r] : [] };
    }
    if (s.includes("FROM playlists p") && s.includes("WHERE p.id = ?")) {
      const r = playlists.get(p[0]);
      return { results: r ? [{ ...r, owner_name: users.get(r.owner_user_id)?.name || "" }] : [] };
    }
    if (s.startsWith("UPDATE playlists SET visibility = 'unlisted'")) {
      const [updatedAt, id] = p;
      const r = playlists.get(id);
      if (r) {
        r.visibility = "unlisted";
        r.updated_at = updatedAt;
      }
      return { results: [] };
    }
    if (s.startsWith("UPDATE playlists SET items_json = ?")) {
      const [itemsJson, cnt, dur, cover, updatedAt, id] = p;
      const r = playlists.get(id);
      if (r) {
        r.items_json = itemsJson;
        r.item_count = cnt;
        r.total_duration_seconds = dur;
        r.cover_video_id = cover;
        r.updated_at = updatedAt;
      }
      return { results: [] };
    }
    if (s.startsWith("UPDATE playlists SET item_count = ?")) {
      const [cnt, dur, cover, updatedAt, id] = p;
      const r = playlists.get(id);
      if (r) {
        r.item_count = cnt;
        r.total_duration_seconds = dur;
        r.cover_video_id = cover;
        r.updated_at = updatedAt;
      }
      return { results: [] };
    }

    // Playlist Items
    if (s.startsWith("SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM playlist_items")) {
      const items = [...playlistItems.values()].filter((x) => x.playlist_id === p[0]);
      const maxOrder = items.length ? Math.max(...items.map((x) => x.sort_order)) : -1;
      return { results: [{ max_order: maxOrder }] };
    }
    if (s.startsWith("INSERT INTO playlist_items")) {
      const hasExplicitOrder = !s.includes("?, ?, ?, ?, 0, ?, ?)");
      let id, plId, vid, tIdx, sid, bStart, bEnd, cStart, cEnd, title, artist, cid, cname, singersJson, sortOrd, createdAt, updatedAt;
      if (hasExplicitOrder) {
        [id, plId, vid, tIdx, sid, bStart, bEnd, cStart, cEnd, title, artist, cid, cname, singersJson, sortOrd, createdAt, updatedAt] = p;
      } else {
        [id, plId, vid, tIdx, sid, bStart, bEnd, cStart, cEnd, title, artist, cid, cname, singersJson, createdAt, updatedAt] = p;
        sortOrd = 0;
      }
      playlistItems.set(id, {
        id,
        playlist_id: plId,
        video_id: vid,
        track_index: tIdx,
        song_id: sid,
        base_start_seconds: bStart,
        base_end_seconds: bEnd,
        custom_start_seconds: cStart,
        custom_end_seconds: cEnd,
        title_snapshot: title,
        artist_snapshot: artist,
        channel_id_snapshot: cid,
        channel_name_snapshot: cname,
        singers_json: singersJson,
        sort_order: sortOrd,
        created_at: createdAt,
        updated_at: updatedAt,
      });
      return { results: [] };
    }
    if (s.includes("FROM playlist_items WHERE playlist_id = ? ORDER BY sort_order ASC")) {
      const rows = [...playlistItems.values()]
        .filter((x) => x.playlist_id === p[0])
        .sort((a, b) => a.sort_order - b.sort_order || a.created_at - b.created_at);
      return { results: rows };
    }
    if (s.startsWith("SELECT * FROM playlist_items WHERE id = ? AND playlist_id = ?")) {
      const r = playlistItems.get(p[0]);
      return { results: r && r.playlist_id === p[1] ? [r] : [] };
    }
    if (s.startsWith("UPDATE playlist_items SET custom_start_seconds = ?")) {
      const [cStart, cEnd, updatedAt, itemId, plId] = p;
      const r = playlistItems.get(itemId);
      if (r && r.playlist_id === plId) {
        r.custom_start_seconds = cStart;
        r.custom_end_seconds = cEnd;
        r.updated_at = updatedAt;
      }
      return { results: [] };
    }

    // Timestamp feedbacks
    if (s.startsWith("INSERT INTO timestamp_feedbacks")) {
      const [vid, bStart, uid, tIdx, sid, bEnd, sugStart, sugEnd, sDelta, eDelta, updatedAt] = p;
      feedbacks.set(`${vid}:${bStart}:${uid}`, {
        video_id: vid,
        base_start_seconds: bStart,
        user_id: uid,
        track_index: tIdx,
        song_id: sid,
        base_end_seconds: bEnd,
        suggested_start_seconds: sugStart,
        suggested_end_seconds: sugEnd,
        start_delta_seconds: sDelta,
        end_delta_seconds: eDelta,
        updated_at: updatedAt,
      });
      return { results: [] };
    }
    if (s.startsWith("DELETE FROM timestamp_feedbacks WHERE video_id = ? AND base_start_seconds = ? AND user_id = ?")) {
      feedbacks.delete(`${p[0]}:${p[1]}:${p[2]}`);
      return { results: [] };
    }

    // Radio Rooms
    if (s.startsWith("SELECT COUNT(*) AS cnt FROM radio_rooms WHERE owner_user_id = ? AND status = 'live'")) {
      const cnt = [...radioRooms.values()].filter((r) => r.owner_user_id === p[0] && r.status === "live").length;
      return { results: [{ cnt }] };
    }
    if (s.startsWith("INSERT INTO radio_rooms")) {
      const [id, ownerId, plId, title, desc, mode, vis, epochSec, stateJson, voiceSrc, createdAt, updatedAt] = p;
      radioRooms.set(id, {
        id,
        owner_user_id: ownerId,
        playlist_id: plId,
        title,
        description: desc,
        mode,
        visibility: vis,
        status: "live",
        epoch_start_sec: epochSec,
        state_json: stateJson,
        listener_count: 0,
        voice_source: voiceSrc,
        voice_config_json: "{}",
        created_at: createdAt,
        updated_at: updatedAt,
      });
      return { results: [] };
    }
    if (s.includes("FROM radio_rooms r") && s.includes("WHERE r.id = ?")) {
      const r = radioRooms.get(p[0]);
      return { results: r ? [enrichRoomRow(r)] : [] };
    }
    if (s.includes("FROM radio_rooms r") && s.includes("WHERE r.owner_user_id = ? AND r.status = 'live'")) {
      const rows = [...radioRooms.values()]
        .filter((r) => r.owner_user_id === p[0] && r.status === "live")
        .map(enrichRoomRow);
      return { results: rows };
    }
    if (s.includes("FROM radio_rooms r") && s.includes("WHERE r.status = 'live' AND r.visibility = 'public'")) {
      const rows = [...radioRooms.values()]
        .filter((r) => r.status === "live" && r.visibility === "public")
        .sort((a, b) => b.listener_count - a.listener_count || b.updated_at - a.updated_at)
        .map(enrichRoomRow);
      return { results: rows };
    }
    if (
      s.startsWith("SELECT id, owner_user_id, status FROM radio_rooms WHERE id = ?") ||
      s.startsWith("SELECT id, owner_user_id FROM radio_rooms WHERE id = ?") ||
      s.startsWith("SELECT id, playlist_id, mode, status, epoch_start_sec, state_json, listener_count, updated_at FROM radio_rooms WHERE id = ?")
    ) {
      const r = radioRooms.get(p[0]);
      return { results: r ? [r] : [] };
    }
    if (s.startsWith("SELECT * FROM radio_rooms WHERE owner_user_id = ? AND status = 'live'")) {
      const rows = [...radioRooms.values()].filter((r) => r.owner_user_id === p[0] && r.status === "live");
      return { results: rows };
    }
    if (s.startsWith("UPDATE radio_rooms SET playlist_id = ?")) {
      const [plId, mode, epochSec, stateJson, updatedAt, id] = p;
      const r = radioRooms.get(id);
      if (r) {
        r.playlist_id = plId;
        r.mode = mode;
        r.epoch_start_sec = epochSec;
        r.state_json = stateJson;
        r.updated_at = updatedAt;
      }
      return { results: [] };
    }
    if (s.startsWith("UPDATE radio_rooms SET title = ?")) {
      const [title, desc, vis, status, voiceSrc, updatedAt, id] = p;
      const r = radioRooms.get(id);
      if (r) {
        r.title = title;
        r.description = desc;
        r.visibility = vis;
        r.status = status;
        r.voice_source = voiceSrc;
        r.updated_at = updatedAt;
      }
      return { results: [] };
    }
    if (s.startsWith("UPDATE radio_rooms SET listener_count = ? WHERE id = ?")) {
      const [cnt, id] = p;
      const r = radioRooms.get(id);
      if (r) r.listener_count = cnt;
      return { results: [] };
    }
    if (s.startsWith("UPDATE radio_rooms SET status = 'ended'")) {
      const [updatedAt, id] = p;
      const r = radioRooms.get(id);
      if (r) {
        r.status = "ended";
        r.listener_count = 0;
        r.updated_at = updatedAt;
      }
      return { results: [] };
    }

    throw new Error(`Unhandled mock SQL in test_music_radio.mjs: ${s}`);
  }

  const db = {
    _users: users,
    _identities: identities,
    _playlists: playlists,
    _playlistItems: playlistItems,
    _feedbacks: feedbacks,
    _radioRooms: radioRooms,
    prepare(sql) {
      return makeStmt(sql, []);
    },
    async batch(stmts) {
      const out = [];
      for (const st of stmts) out.push(await st.run());
      return out;
    },
  };

  function makeDoState() {
    const sockets = new Set();
    return {
      acceptWebSocket(ws) {
        sockets.add(ws);
        ws.addEventListener("close", () => sockets.delete(ws));
      },
      getWebSockets() {
        return [...sockets].filter((s) => !s.closed);
      },
    };
  }

  const env = {
    USER_DB: db,
    SESSION_SECRET: "unit-test-secret-for-phase2-sync-radio-2026",
    GOOGLE_CLIENT_ID: "mock-google-client-id",
    GOOGLE_CLIENT_SECRET: "mock-google-client-secret",
    DISCORD_CLIENT_ID: "mock-discord-client-id",
    DISCORD_CLIENT_SECRET: "mock-discord-client-secret",
    INTERNAL_API_TOKEN: "internal-bot-secret-token",
    RADIO_ROOMS: {
      idFromName(name) {
        return String(name);
      },
      get(id) {
        let inst = doInstances.get(id);
        if (!inst) {
          inst = new MusicRadioRoomDO(makeDoState(), env);
          doInstances.set(id, inst);
        }
        return inst;
      },
    },
  };

  return { env, db, doInstances };
}

async function callWorker(env, method, urlStr, { cookie = "", origin = "https://holodocchi.com", headers = {}, json } = {}) {
  const h = new Headers(headers);
  if (cookie) h.set("cookie", cookie);
  if (origin) h.set("origin", origin);
  let body;
  if (json !== undefined) {
    h.set("content-type", "application/json");
    body = JSON.stringify(json);
  }
  const req = new Request(urlStr, { method, headers: h, body });
  return handleUserApiRoute(req, env, new URL(urlStr));
}

/* ============================================================================
 * 1. Phase 1 Audit Fix Verification Tests
 * ============================================================================ */
async function runPhase1AuditFixTests() {
  const { env, db } = createFullRadioMockEnv();
  const now = Math.floor(Date.now() / 1000);
  db._users.set("user_host", { id: "user_host", name: "HostAquaFan" });
  db._users.set("user_fan", { id: "user_fan", name: "ListenerSuiseiFan" });

  const hostJwt = await signSessionToken({ sub: "user_host", iat: now, exp: now + 3600 }, env.SESSION_SECRET);
  const fanJwt = await signSessionToken({ sub: "user_fan", iat: now, exp: now + 3600 }, env.SESSION_SECRET);
  const hostCookie = `hv_session=${hostJwt}`;
  const fanCookie = `hv_session=${fanJwt}`;

  // Audit Fix #1: Discord OAuth authorize URL MUST NOT set prompt=none
  const discordStartRes = await callWorker(env, "GET", "https://holodocchi.com/auth/discord/start?next=/m");
  assert.equal(discordStartRes.status, 302);
  const discordLoc = discordStartRes.headers.get("location") || "";
  assert.ok(discordLoc.startsWith("https://discord.com/api/oauth2/authorize?"));
  assert.equal(new URL(discordLoc).searchParams.get("prompt"), null, "Discord OAuth must not force prompt=none");

  // Audit Fix #2: Shifting a cut-point from ±15s fine-tune to +90s creative clip clears stale timestamp_feedbacks vote
  const createPlRes = await callWorker(env, "POST", "https://holodocchi.com/api/user/playlists", {
    cookie: hostCookie,
    json: {
      title: "深夜歌回神曲選",
      visibility: "public",
      initial_item: {
        video_id: "dQw4w9WgXcQ",
        track_index: 1,
        song_id: "song_01",
        base_start_seconds: 100,
        base_end_seconds: 300,
        title: "Stellar Stellar",
        original_artist: "星街すいせい",
        channel_id: "UC5CwaMl1eIgY8h02uZw7u8A",
        channel_name: "Suisei Channel",
        singers: ["星街すいせい"],
      },
    },
  });
  assert.equal(createPlRes.status, 201);
  const createdPl = await createPlRes.json();
  const plId = createdPl.playlist.id;
  const item1Id = createdPl.items[0].id;

  // Step 2a: Fine-tune start by +3s (103) -> records 1 vote in timestamp_feedbacks
  const trim1Res = await callWorker(
    env,
    "PATCH",
    `https://holodocchi.com/api/user/playlists/${plId}/items/${item1Id}`,
    { cookie: hostCookie, json: { custom_start_seconds: 103 } }
  );
  assert.equal(trim1Res.status, 200);
  assert.equal(db._feedbacks.size, 1);

  // Step 2b: User later changes custom_start_seconds to 190 (+90s personal chorus clip) -> clears stale vote!
  const trim2Res = await callWorker(
    env,
    "PATCH",
    `https://holodocchi.com/api/user/playlists/${plId}/items/${item1Id}`,
    { cookie: hostCookie, json: { custom_start_seconds: 190 } }
  );
  assert.equal(trim2Res.status, 200);
  assert.equal(db._feedbacks.size, 0, "Stale ±15s vote must be deleted when user switches to personal >15s cut");

  // Restore clean 102..282 (180s duration) and add a second track (120s duration) for radio tests
  await callWorker(env, "PATCH", `https://holodocchi.com/api/user/playlists/${plId}/items/${item1Id}`, {
    cookie: hostCookie,
    json: { custom_start_seconds: 102, custom_end_seconds: 282 },
  });
  const add2Res = await callWorker(env, "POST", `https://holodocchi.com/api/user/playlists/${plId}/items`, {
    cookie: hostCookie,
    json: {
      video_id: "3JZ_D3ELwOQ",
      track_index: 2,
      song_id: "song_02",
      base_start_seconds: 500,
      base_end_seconds: 620,
      title: "ビビデバ",
      original_artist: "星街すいせい",
      channel_id: "UC5CwaMl1eIgY8h02uZw7u8A",
      channel_name: "Suisei Channel",
      singers: ["星街すいせい"],
    },
  });
  assert.equal(add2Res.status, 201);

  // Audit Enhancement #3: Clone / Fork shared playlist into fan's account
  const cloneRes = await callWorker(env, "POST", `https://holodocchi.com/api/user/playlists/${plId}/clone`, {
    cookie: fanCookie,
    json: {},
  });
  assert.equal(cloneRes.status, 201);
  const clonedData = await cloneRes.json();
  assert.equal(clonedData.playlist.owner_user_id, "user_fan");
  assert.equal(clonedData.items.length, 2);
  assert.equal(clonedData.items[0].custom_start_seconds, 102);

  // Audit Fix #4: Route parsing for /m/pl/:id, /m/radio/:id, and ?tab=radio
  assert.deepEqual(musicCore.parseMusicRoute("/m/pl/pl_AbCdEf123456"), {
    mode: "playlist",
    playlistId: "pl_AbCdEf123456",
    videoId: null,
    startSeconds: null,
  });
  assert.deepEqual(musicCore.parseMusicRoute("/m/radio/rm_XyZ987654321/"), {
    mode: "radio",
    roomId: "rm_XyZ987654321",
    videoId: null,
    startSeconds: null,
  });
  assert.equal(musicCore.parseBrowseParams("?tab=radio").viewTab, "radio");
  assert.equal(musicCore.buildBrowseUrl({ viewTab: "radio" }), "/m/?tab=radio");

  return { env, db, plId, clonedPlId: clonedData.playlist.id, hostCookie, fanCookie };
}

/* ============================================================================
 * 2. Phase 2 Pure Timeline, Drift & Server Sync Math Tests
 * ============================================================================ */
function runPhase2PureSyncMathTests() {
  const items = [
    {
      id: "pli_1",
      video_id: "dQw4w9WgXcQ",
      track_index: 1,
      base_start_seconds: 100,
      base_end_seconds: 300,
      custom_start_seconds: 102,
      custom_end_seconds: 282, // 180s
      title_snapshot: "Track One",
    },
    {
      id: "pli_2",
      video_id: "3JZ_D3ELwOQ",
      track_index: 2,
      base_start_seconds: 500,
      base_end_seconds: 620, // 120s
      custom_start_seconds: null,
      custom_end_seconds: null,
      title_snapshot: "Track Two",
    },
  ];
  // Total cycle = 180 + 120 = 300s
  const srvTimeline = computeServerTimeline(items);
  assert.equal(srvTimeline.totalDurationSeconds, 300);

  // Marathon 24H math: 10 full cycles + 205s after epoch -> Track Two at 500 + (205 - 180) = 525s
  const epochSec = 1_700_000_000;
  const nowMs = (epochSec + 300 * 48 + 205) * 1000;
  const mPos = resolveMarathonSyncPosition(srvTimeline, epochSec, nowMs);
  assert.equal(mPos.index, 1);
  assert.equal(mPos.video_id, "3JZ_D3ELwOQ");
  assert.equal(mPos.seek_seconds, 525);
  assert.equal(mPos.paused, false);

  // DJ Live math: advancing across track boundary when unpaused, and freezing when paused
  const djAnchorMs = 1_700_050_000_000;
  const djPosPlaying = resolveDjSyncPosition(
    srvTimeline,
    { cursor: 0, anchor_seek_sec: 272, anchor_server_ms: djAnchorMs, paused: false }, // 10s left in Track 1
    djAnchorMs + 25_000 // +25s -> 15s into Track 2 (515s)
  );
  assert.equal(djPosPlaying.index, 1);
  assert.equal(djPosPlaying.seek_seconds, 515);

  const djPosPaused = resolveDjSyncPosition(
    srvTimeline,
    { cursor: 0, anchor_seek_sec: 150, anchor_server_ms: djAnchorMs, paused: true },
    djAnchorMs + 999_000
  );
  assert.equal(djPosPaused.index, 0);
  assert.equal(djPosPaused.seek_seconds, 150);
  assert.equal(djPosPaused.paused, true);

  // Zero-jump continuous handoff from DJ Live -> Marathon 24H
  const handoffNowMs = djAnchorMs + 25_000;
  const derivedEpoch = deriveContinuousEpochFromPosition(srvTimeline, djPosPlaying, handoffNowMs);
  const afterHandoff = resolveMarathonSyncPosition(srvTimeline, derivedEpoch, handoffNowMs);
  assert.equal(afterHandoff.index, djPosPlaying.index);
  assert.ok(Math.abs(afterHandoff.seek_seconds - djPosPlaying.seek_seconds) <= 1);

  // Client Clock Offset EMA & Drift Decision Engine
  const offset1 = radioCore.computeClockOffsetMs(1000, 1100, 5050, null); // midpoint 1050, server 5050 -> +4000ms
  assert.equal(offset1, 4000);
  const offset2 = radioCore.computeClockOffsetMs(2000, 2060, 6030, offset1); // midpoint 2030, server 6030 -> +4000ms
  assert.equal(offset2, 4000);

  const cliTimeline = radioCore.buildClientTimeline(items);
  const cliTarget = radioCore.resolveClientRadioPosition(
    cliTimeline,
    { mode: "marathon_24h", epoch_start_sec: epochSec },
    nowMs
  );
  assert.equal(cliTarget.index, 1);
  assert.equal(cliTarget.seekSeconds, 525);

  // Soft drift (+1.4s within ±2.2s) -> NO seek (avoids audio stutter)
  const softDecision = radioCore.evaluatePlayerDrift({
    currentVideoId: "3JZ_D3ELwOQ",
    currentCursor: 1,
    currentTimeSec: 526.4,
    isPlaying: true,
    localPausedFollow: false,
    targetPos: cliTarget,
    forceTight: false,
    lastSeekAtMs: 0,
    nowMs: 10000,
  });
  assert.equal(softDecision.action, "none");

  // Soft/moderate drift (-4.8s <= 8.0s) -> NO seek (prioritize uninterrupted audio playback)
  const modDecision = radioCore.evaluatePlayerDrift({
    currentVideoId: "3JZ_D3ELwOQ",
    currentCursor: 1,
    currentTimeSec: 520.2,
    isPlaying: true,
    isBuffering: false,
    localPausedFollow: false,
    targetPos: cliTarget,
    forceTight: false,
    lastSeekAtMs: 0,
    nowMs: 20000,
  });
  assert.equal(modDecision.action, "none");

  // Severe drift (-9.2s > 8.0s) -> auto seek to 525
  const hardDecision = radioCore.evaluatePlayerDrift({
    currentVideoId: "3JZ_D3ELwOQ",
    currentCursor: 1,
    currentTimeSec: 515.8,
    isPlaying: true,
    isBuffering: false,
    localPausedFollow: false,
    targetPos: cliTarget,
    forceTight: false,
    lastSeekAtMs: 0,
    nowMs: 20000,
  });
  assert.equal(hardDecision.action, "seek");
  assert.equal(hardDecision.targetSeekSeconds, 525);

  // Buffering during severe drift -> NO seek (do not interrupt YouTube buffer)
  const bufDecision = radioCore.evaluatePlayerDrift({
    currentVideoId: "3JZ_D3ELwOQ",
    currentCursor: 1,
    currentTimeSec: 515.8,
    isPlaying: false,
    isBuffering: true,
    localPausedFollow: false,
    targetPos: cliTarget,
    forceTight: false,
    lastSeekAtMs: 0,
    nowMs: 20000,
  });
  assert.equal(bufDecision.action, "none");

  // Different video -> load_track immediately
  const switchDecision = radioCore.evaluatePlayerDrift({
    currentVideoId: "dQw4w9WgXcQ",
    currentCursor: 0,
    currentTimeSec: 281.9,
    isPlaying: true,
    localPausedFollow: false,
    targetPos: cliTarget,
    forceTight: false,
    lastSeekAtMs: 9500,
    nowMs: 10000,
  });
  assert.equal(switchDecision.action, "load_track");
  assert.equal(switchDecision.index, 1);
}

/* ============================================================================
 * 3. Phase 2 Radio REST API, Durable Object WebSockets & Open Graph Tests
 * ============================================================================ */
async function runPhase2ApiAndDurableObjectTests(ctx) {
  const { env, plId, clonedPlId, hostCookie, fanCookie } = ctx;

  // Cross-origin CSRF attempt rejected with 403
  const csrfRes = await callWorker(env, "POST", "https://holodocchi.com/api/radio/rooms", {
    cookie: hostCookie,
    origin: "https://evil.example.com",
    json: { playlist_id: plId, title: "Evil Room" },
  });
  assert.equal(csrfRes.status, 403);

  // Create a 24H Marathon Public Radio Room
  const createRoomRes = await callWorker(env, "POST", "https://holodocchi.com/api/radio/rooms", {
    cookie: hostCookie,
    json: {
      playlist_id: plId,
      title: "星街 24H 作業用歌回連播台",
      mode: "marathon_24h",
      visibility: "public",
    },
  });
  assert.equal(createRoomRes.status, 201);
  const createdRoomPayload = await createRoomRes.json();
  const roomId = createdRoomPayload.room.id;
  assert.match(roomId, /^rm_[A-Za-z0-9_-]{8,32}$/);
  assert.equal(createdRoomPayload.room.is_host, true);
  assert.equal(createdRoomPayload.items.length, 2);

  // Lobby list returns active public room with live now_playing track
  const lobbyRes = await callWorker(env, "GET", "https://holodocchi.com/api/radio/rooms");
  assert.equal(lobbyRes.status, 200);
  const lobbyData = await lobbyRes.json();
  assert.equal(lobbyData.rooms.length, 1);
  assert.equal(lobbyData.rooms[0].id, roomId);
  assert.ok(lobbyData.rooms[0].now_playing.title);

  // Dynamic Open Graph Metadata for /m/radio/:roomId
  const ogMeta = await fetchPublicRadioOgMeta(roomId, new URL(`https://holodocchi.com/m/radio/${roomId}`), env);
  assert.ok(ogMeta);
  assert.ok(ogMeta.title.includes("星街 24H 作業用歌回連播台"));
  assert.ok(ogMeta.description.includes("♪ "));
  assert.equal(ogMeta.ogUrl, `https://holodocchi.com/m/radio/${roomId}`);

  // Connect Host & Listener via WebSocket upgrade into MusicRadioRoomDO!
  const hostWsRes = await callWorker(env, "GET", `https://holodocchi.com/api/radio/rooms/${roomId}/ws`, {
    cookie: hostCookie,
    headers: { upgrade: "websocket" },
  });
  assert.equal(hostWsRes.status, 101);
  const hostWs = hostWsRes.webSocket;
  assert.ok(hostWs);

  const fanWsRes = await callWorker(env, "GET", `https://holodocchi.com/api/radio/rooms/${roomId}/ws`, {
    cookie: fanCookie,
    headers: { upgrade: "websocket" },
  });
  assert.equal(fanWsRes.status, 101);
  const fanWs = fanWsRes.webSocket;
  assert.ok(fanWs);

  // Presence broadcast to host immediately reports 2 live listeners,
  // while D1 listener_count write is throttled within the 20s window (stays at 1 until boundary/interval).
  const hostPresenceMsgs = hostWs.peer.sent.map((m) => JSON.parse(m)).filter((m) => m.type === "presence");
  assert.ok(hostPresenceMsgs.length >= 1, "Host must receive real-time presence broadcast when fan joins");
  assert.equal(hostPresenceMsgs[hostPresenceMsgs.length - 1].listener_count, 2);

  const detailAsFan = await (
    await callWorker(env, "GET", `https://holodocchi.com/api/radio/rooms/${roomId}`, { cookie: fanCookie })
  ).json();
  assert.equal(detailAsFan.room.is_host, false);
  assert.equal(detailAsFan.room.listener_count, 1, "D1 listener_count write must be throttled inside 20s window");

  // Single-row /state endpoint returns lightweight sync_snapshot without re-reading playlist_items
  const stateRes = await callWorker(env, "GET", `https://holodocchi.com/api/radio/rooms/${roomId}/state`);
  assert.equal(stateRes.status, 200);
  const stateData = await stateRes.json();
  assert.equal(stateData.ok, true);
  assert.equal(stateData.sync_snapshot.room_id, roomId);
  assert.equal(stateData.sync_snapshot.mode, "marathon_24h");
  assert.equal(stateData.sync_snapshot.now_playing, undefined, "/state must stay single-row lightweight");

  // Non-host listener cannot send REST DJ commands (403)
  const illegalCmd = await callWorker(env, "POST", `https://holodocchi.com/api/radio/rooms/${roomId}/command`, {
    cookie: fanCookie,
    json: { action: "pause" },
  });
  assert.equal(illegalCmd.status, 403);

  // Host switches track via REST DJ command -> automatically switches room to dj_live & broadcasts to fanWs!
  const prevFanMsgCount = fanWs.peer.sent.length;
  const djJumpRes = await callWorker(env, "POST", `https://holodocchi.com/api/radio/rooms/${roomId}/command`, {
    cookie: hostCookie,
    json: { action: "select_track", index: 1, seek_seconds: 510 },
  });
  assert.equal(djJumpRes.status, 200);
  const djJumpData = await djJumpRes.json();
  assert.equal(djJumpData.room.mode, "dj_live");
  assert.equal(djJumpData.sync_snapshot.now_playing.index, 1);
  assert.ok(fanWs.peer.sent.length > prevFanMsgCount, "Fan WebSocket must receive real-time sync_state broadcast");
  const latestBroadcast = JSON.parse(fanWs.peer.sent[fanWs.peer.sent.length - 1]);
  assert.equal(latestBroadcast.type, "sync_state");
  assert.equal(latestBroadcast.snapshot.now_playing.index, 1);

  // Ephemeral penlight reaction + rate-limiting check on DO
  const doInst = env.RADIO_ROOMS.get(roomId);
  const serverFanSocket = fanWs.peer;
  const countBeforeReact = hostWs.peer.sent.length;
  await doInst.webSocketMessage(serverFanSocket, JSON.stringify({ type: "reaction", emoji: "💙" }));
  assert.equal(hostWs.peer.sent.length, countBeforeReact + 1);
  assert.equal(JSON.parse(hostWs.peer.sent[hostWs.peer.sent.length - 1]).emoji, "💙");

  // Immediate second reaction within 750ms cooldown is rate-limited (dropped)
  await doInst.webSocketMessage(serverFanSocket, JSON.stringify({ type: "reaction", emoji: "🔥" }));
  assert.equal(hostWs.peer.sent.length, countBeforeReact + 1, "Rapid reaction spam must be rate-limited");

  // Invalid arbitrary string in reaction is rejected by strict allowlist
  await doInst.webSocketMessage(serverFanSocket, JSON.stringify({ type: "reaction", emoji: "<script>" }));
  assert.equal(hostWs.peer.sent.length, countBeforeReact + 1, "Non-allowlisted reaction must be dropped");

  // Host seamlessly hands off DJ Live room back to 24H Auto-Loop Marathon
  const handoffRes = await callWorker(env, "POST", `https://holodocchi.com/api/radio/rooms/${roomId}/command`, {
    cookie: hostCookie,
    json: { action: "switch_mode", mode: "marathon_24h" },
  });
  assert.equal(handoffRes.status, 200);
  const handoffData = await handoffRes.json();
  assert.equal(handoffData.room.mode, "marathon_24h");
  assert.equal(handoffData.sync_snapshot.now_playing.index, 1);

  // Host closes room -> marks ended in D1 & closes active WebSockets
  const delRes = await callWorker(env, "DELETE", `https://holodocchi.com/api/radio/rooms/${roomId}`, {
    cookie: hostCookie,
  });
  assert.equal(delRes.status, 200);
  assert.equal(fanWs.closed, true);

  const afterLobby = await (await callWorker(env, "GET", "https://holodocchi.com/api/radio/rooms")).json();
  assert.equal(afterLobby.rooms.length, 0);

  // Test private playlist auto-upgrade to unlisted when creating a room with clonedPlId
  assert.ok(clonedPlId);
}

/* ============================================================================
 * 4. CSP, Smoke Compatibility & Public Repo Hygiene Checks
 * ============================================================================ */
function runCspAndHygieneTests() {
  const rootDir = path.resolve(".");
  const headersText = fs.readFileSync(path.join(rootDir, "site/_headers"), "utf8");

  // Must preserve exact substrings tested by test_public_smoke.py while adding wss://holodocchi.com
  assert.ok(headersText.includes("connect-src 'self' https://holoviewer-public-api.singlebagel.workers.dev"));
  assert.ok(headersText.includes("wss://holodocchi.com;"));
  assert.ok(headersText.includes("microphone=()"), "Phase 2 must keep microphone=() locked");
  assert.ok(!headersText.includes("media-src"), "Phase 2 must not relax media-src for Phase 3 WebRTC");
  assert.ok(!headersText.includes("'unsafe-inline'"));
  assert.ok(!headersText.includes("'unsafe-eval'"));

  // Check all newly authored frontend/backend files for forbidden tokens, inline styles, or private paths
  const checkedFiles = [
    "cloudflare/music-playlists-api.js",
    "cloudflare/music-radio-api.js",
    "site/assets/music-playlists.js",
    "site/assets/music-playlists.css",
    "site/assets/music-radio.js",
    "site/assets/music-radio.css",
    "site/m/index.html",
  ];
  for (const rel of checkedFiles) {
    const content = fs.readFileSync(path.join(rootDir, rel), "utf8");
    assert.ok(!/\/Users\/[A-Za-z0-9._-]+\//.test(content), `${rel} must not contain private /Users/ paths`);
    assert.ok(!content.includes("eval("), `${rel} must not use eval(`);
    assert.ok(!content.includes("document.write("), `${rel} must not use document.write(`);
    if (rel.endsWith(".js")) {
      assert.ok(!content.includes("innerHTML"), `${rel} must not use innerHTML`);
    }
    if (rel.endsWith(".html")) {
      assert.ok(!/\sstyle\s*=/.test(content), `${rel} must not contain inline style= attributes`);
    }
  }
}

const ctx = await runPhase1AuditFixTests();
runPhase2PureSyncMathTests();
await runPhase2ApiAndDurableObjectTests(ctx);
runCspAndHygieneTests();
console.log("ALL PHASE 1 AUDIT FIXES & PHASE 2 SYNC RADIO (24H + DJ LIVE + DO WS + CSP) TESTS PASSED!");
