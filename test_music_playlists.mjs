import { webcrypto } from "node:crypto";
if (!globalThis.crypto) globalThis.crypto = webcrypto;
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import {
  handleUserApiRoute,
  signSessionToken,
} from "./cloudflare/user-auth-api.js";
import {
  CALIBRATION_MAX_DELTA_SEC,
  computeMedianInt,
  evaluateTimestampCalibration,
  fetchPublicPlaylistOgMeta,
} from "./cloudflare/music-playlists-api.js";

const require = createRequire(import.meta.url);
const musicCore = require("./site/assets/music-zone.js");
const playlistCore = require("./site/assets/music-playlists.js");

/* ---------------- Stateful In-Memory D1 Mock for Playlist & Calibration SQL ---------------- */
function createPlaylistMockD1() {
  const users = new Map();
  const identities = new Map(); // `${provider}:${provider_user_id}` -> row
  const playlists = new Map(); // id -> row
  const playlistItems = new Map(); // id -> row
  const feedbacks = new Map(); // `${video_id}:${base_start_seconds}:${user_id}` -> row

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

  function exec(sql, p) {
    const s = sql.replace(/\s+/g, " ").trim();

    // Identities
    if (s.startsWith("INSERT INTO user_identities")) {
      const [provId, uid, uname, uav, createdAt, updatedAt] =
        s.includes("VALUES ('discord'") || s.includes("VALUES ('google'")
          ? p
          : p.slice(1);
      const provider = s.includes("VALUES ('discord'") ? "discord" : "google";
      identities.set(`${provider}:${provId}`, {
        provider,
        provider_user_id: provId,
        user_id: uid,
        provider_username: uname,
        provider_avatar: uav,
        created_at: createdAt,
        updated_at: updatedAt,
      });
      return { results: [] };
    }
    if (s.startsWith("SELECT provider, provider_user_id")) {
      const rows = [...identities.values()].filter((r) => r.user_id === p[0]);
      return { results: rows };
    }
    if (s.startsWith("SELECT provider_user_id FROM user_identities WHERE user_id = ? AND provider = ?")) {
      const rows = [...identities.values()].filter((r) => r.user_id === p[0] && r.provider === p[1]);
      return { results: rows };
    }
    if (s.startsWith("SELECT user_id FROM user_identities WHERE provider = 'discord' AND provider_user_id = ?")) {
      const row = identities.get(`discord:${p[0]}`);
      return { results: row ? [{ user_id: row.user_id }] : [] };
    }
    if (s.startsWith("SELECT user_id FROM user_identities WHERE provider = 'google' AND provider_user_id = ?")) {
      const row = identities.get(`google:${p[0]}`);
      return { results: row ? [{ user_id: row.user_id }] : [] };
    }
    if (s.startsWith("SELECT email, name, avatar, created_at FROM users WHERE id = ?")) {
      const u = users.get(p[0]);
      return { results: u ? [u] : [] };
    }
    if (s.startsWith("SELECT i.user_id, i.provider_username")) {
      const row = identities.get(`${p[0]}:${p[1]}`);
      if (!row) return { results: [] };
      const u = users.get(row.user_id);
      return {
        results: [{ user_id: row.user_id, provider_username: row.provider_username, user_name: u ? u.name : "" }],
      };
    }
    if (s.startsWith("DELETE FROM user_identities WHERE user_id = ? AND provider = ?")) {
      for (const [k, v] of identities.entries()) {
        if (v.user_id === p[0] && v.provider === p[1]) identities.delete(k);
      }
      return { results: [] };
    }
    if (s.startsWith("DELETE FROM user_identities WHERE user_id = ? AND provider = 'discord'")) {
      for (const [k, v] of identities.entries()) {
        if (v.user_id === p[0] && v.provider === "discord") identities.delete(k);
      }
      return { results: [] };
    }

    // Playlists count & list
    if (s.startsWith("SELECT COUNT(*) AS cnt FROM playlists WHERE owner_user_id = ?")) {
      const cnt = [...playlists.values()].filter((r) => r.owner_user_id === p[0]).length;
      return { results: [{ cnt }] };
    }
    if (s.includes("FROM playlists WHERE owner_user_id = ?")) {
      const rows = [...playlists.values()]
        .filter((r) => r.owner_user_id === p[0])
        .sort((a, b) => b.updated_at - a.updated_at);
      return { results: rows };
    }
    if (s.includes("FROM playlists p") && s.includes("WHERE p.visibility = 'public'")) {
      const rows = [...playlists.values()]
        .filter((r) => r.visibility === "public" && r.item_count > 0)
        .map((r) => ({ ...r, owner_name: users.get(r.owner_user_id)?.name || "" }));
      return { results: rows };
    }
    if (s.includes("FROM playlists p") && s.includes("WHERE p.id = ? AND p.visibility IN ('public', 'unlisted')")) {
      const r = playlists.get(p[0]);
      if (!r || (r.visibility !== "public" && r.visibility !== "unlisted")) return { results: [] };
      return { results: [{ ...r, owner_name: users.get(r.owner_user_id)?.name || "" }] };
    }
    if (s.includes("FROM playlists p") && s.includes("WHERE p.id = ?")) {
      const r = playlists.get(p[0]);
      if (!r) return { results: [] };
      return { results: [{ ...r, owner_name: users.get(r.owner_user_id)?.name || "" }] };
    }
    if (
      s.startsWith("SELECT * FROM playlists WHERE id = ?") ||
      s.startsWith("SELECT id, owner_user_id FROM playlists WHERE id = ?") ||
      s.startsWith("SELECT id, owner_user_id, items_json FROM playlists WHERE id = ?")
    ) {
      const r = playlists.get(p[0]);
      return { results: r ? [r] : [] };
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
    if (s.startsWith("UPDATE playlists SET title = ?")) {
      const [title, desc, vis, voiceSrc, voiceCfg, updatedAt, id] = p;
      const r = playlists.get(id);
      if (r) {
        r.title = title;
        r.description = desc;
        r.visibility = vis;
        r.voice_source = voiceSrc;
        r.voice_config_json = voiceCfg;
        r.updated_at = updatedAt;
      }
      return { results: [] };
    }
    if (s.startsWith("DELETE FROM playlists WHERE id = ?")) {
      playlists.delete(p[0]);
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
    if (s.startsWith("UPDATE playlist_items SET sort_order = ?")) {
      const [ord, updatedAt, itemId, plId] = p;
      const r = playlistItems.get(itemId);
      if (r && r.playlist_id === plId) {
        r.sort_order = ord;
        r.updated_at = updatedAt;
      }
      return { results: [] };
    }
    if (s.startsWith("DELETE FROM playlist_items WHERE id = ? AND playlist_id = ?")) {
      const r = playlistItems.get(p[0]);
      if (r && r.playlist_id === p[1]) playlistItems.delete(p[0]);
      return { results: [] };
    }
    if (s.startsWith("DELETE FROM playlist_items WHERE playlist_id = ?")) {
      for (const [k, v] of playlistItems.entries()) {
        if (v.playlist_id === p[0]) playlistItems.delete(k);
      }
      return { results: [] };
    }

    // Timestamp Feedbacks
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
    if (s.startsWith("DELETE FROM timestamp_feedbacks WHERE video_id = ?")) {
      feedbacks.delete(`${p[0]}:${p[1]}:${p[2]}`);
      return { results: [] };
    }
    if (s.startsWith("SELECT * FROM timestamp_feedbacks")) {
      let rows = [...feedbacks.values()];
      if (s.includes("WHERE video_id = ?")) {
        rows = rows.filter((x) => x.video_id === p[0]);
      }
      return { results: rows };
    }

    return { results: [] };
  }

  return {
    users,
    identities,
    playlists,
    playlistItems,
    feedbacks,
    prepare(sql) {
      return makeStmt(sql);
    },
    async batch(stmts) {
      const out = [];
      for (const st of stmts) out.push(await st.run());
      return out;
    },
  };
}

async function runAllTests() {
  // -------------------------------------------------------------------------
  // 1. Frontend Pure Core Tests (`music-zone.js` + `music-playlists.js`)
  // -------------------------------------------------------------------------
  assert.deepEqual(musicCore.parseMusicRoute("/m/pl/pl_abc12345678"), {
    mode: "playlist",
    playlistId: "pl_abc12345678",
    videoId: null,
    startSeconds: null,
  });
  assert.equal(musicCore.buildBrowseUrl({ viewTab: "playlists" }), "/m/?tab=playlists");
  assert.equal(musicCore.parseBrowseParams("?tab=playlists").viewTab, "playlists");

  // Custom cut-point override in computeTrackWindow
  const sampleTracks = [
    { track_index: 1, start_seconds: 100, end_seconds: 300 },
    { track_index: 2, start_seconds: 340, end_seconds: null },
  ];
  const customWin = musicCore.computeTrackWindow(sampleTracks, 1, 1000, {
    customStartSeconds: 104,
    customEndSeconds: 295,
  });
  assert.equal(customWin.effectiveStart, 104, "Custom start must use exact user cut second without -1s pad");
  assert.equal(customWin.hardEnd, 295, "Custom end must stop right at user cut point without leaking post-song talk");
  assert.ok(Math.abs(customWin.fadeStart - 293.8) < 1e-6, "Custom end applies smooth 1.2s pre-cut fade");

  // Flexible time parser & formatter
  assert.equal(playlistCore.parseFlexibleTimeInput("59:10"), 3550);
  assert.equal(playlistCore.parseFlexibleTimeInput("1:03:20"), 3800);
  assert.equal(playlistCore.parseFlexibleTimeInput("245"), 245);
  assert.equal(playlistCore.parseFlexibleTimeInput("12:99"), null);
  assert.equal(playlistCore.formatTimeCode(3550), "59:10");
  assert.equal(playlistCore.formatTimeCode(3800), "1:03:20");

  // PlaybackDriver: LocalDriver + Phase 2 SyncDriver 24H unified timeline math
  const mockItems = [
    { id: "pli_1", video_id: "VID00000001", base_start_seconds: 60, base_end_seconds: 160, custom_start_seconds: null, custom_end_seconds: null }, // 100s
    { id: "pli_2", video_id: "VID00000002", base_start_seconds: 200, base_end_seconds: 400, custom_start_seconds: 205, custom_end_seconds: 355 }, // 150s custom
  ];
  const localDrv = playlistCore.createPlaybackDriver("local", { items: mockItems, startIndex: 0 });
  assert.equal(localDrv.getCurrentItem().id, "pli_1");
  const nxt1 = localDrv.next();
  assert.equal(nxt1.action, "play");
  assert.equal(nxt1.index, 1);
  assert.equal(nxt1.seekSeconds, 205);
  assert.equal(localDrv.next().action, "stop");

  const timeline = playlistCore.computePlaylistTimeline(mockItems);
  assert.equal(timeline.totalDurationSeconds, 250);
  // Suppose station opened at epoch 1000, and listener joins at 1000 + 250*4 + 120 = 2120 (20s into track #2!)
  const syncPos = playlistCore.resolveSyncPosition(timeline, 1000, 2120);
  assert.equal(syncPos.index, 1);
  assert.equal(syncPos.item.id, "pli_2");
  assert.equal(syncPos.seekSeconds, 225, "205s custom start + 20s offset = 225s exact unified seek");

  // -------------------------------------------------------------------------
  // 2. Worker API Tests: Playlist CRUD, Privacy, Fine-Tuning & Median Calibration
  // -------------------------------------------------------------------------
  const secret = "test-session-secret-for-playlists-32b";
  const internalToken = "internal-sync-token-for-calibration-999";
  const now = Math.floor(Date.now() / 1000);
  const db = createPlaylistMockD1();

  for (let i = 1; i <= 5; i++) {
    db.users.set(`user-${i}`, { id: `user-${i}`, name: `Fan ${i}`, avatar: "" });
  }
  const env = {
    USER_DB: db,
    GOOGLE_CLIENT_ID: "gid",
    GOOGLE_CLIENT_SECRET: "gsec",
    SESSION_SECRET: secret,
    INTERNAL_SYNC_TOKEN: internalToken,
  };

  async function cookieFor(uid) {
    const tok = await signSessionToken({ sub: uid, iat: now, exp: now + 3600 }, secret);
    return `hv_session=${tok}`;
  }

  const c1 = await cookieFor("user-1");
  const c2 = await cookieFor("user-2");

  // Unauthenticated POST must return 401
  {
    const req = new Request("https://holodocchi.com/api/user/playlists", {
      method: "POST",
      headers: { origin: "https://holodocchi.com", "content-type": "application/json" },
      body: JSON.stringify({ title: "Anon Fail" }),
    });
    const res = await handleUserApiRoute(req, env, new URL(req.url));
    assert.equal(res.status, 401);
  }

  // Create playlist with initial_item
  let plId = "";
  let item1Id = "";
  {
    const req = new Request("https://holodocchi.com/api/user/playlists", {
      method: "POST",
      headers: { cookie: c1, origin: "https://holodocchi.com", "content-type": "application/json" },
      body: JSON.stringify({
        title: "兔子與大小姐神回歌單",
        visibility: "private",
        initial_item: {
          video_id: "Oo2gVVXafTk",
          track_index: 8,
          song_id: "song_6fafd66ee3",
          base_start_seconds: 3550,
          base_end_seconds: 3800,
          title: "夜に駆ける",
          original_artist: "YOASOBI",
          channel_id: "UC7fk0CB07ly8oSl0aqKkqFg",
          channel_name: "百鬼あやめ",
          singers: ["百鬼あやめ"],
        },
      }),
    });
    const res = await handleUserApiRoute(req, env, new URL(req.url));
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.playlist.item_count, 1);
    assert.equal(body.playlist.total_duration_seconds, 250);
    plId = body.playlist.id;
    item1Id = body.items[0].id;
  }

  // Private playlist must reject user-2 and anonymous readers (403)
  {
    const reqOther = new Request(`https://holodocchi.com/api/playlists/${plId}`, {
      headers: { cookie: c2 },
    });
    const resOther = await handleUserApiRoute(reqOther, env, new URL(reqOther.url));
    assert.equal(resOther.status, 403);
  }

  // Switch visibility to unlisted -> readable via share link & generates OG metadata
  {
    const patchReq = new Request(`https://holodocchi.com/api/user/playlists/${plId}`, {
      method: "PATCH",
      headers: { cookie: c1, origin: "https://holodocchi.com", "content-type": "application/json" },
      body: JSON.stringify({ visibility: "unlisted", voice_source: "discord" }),
    });
    const patchRes = await handleUserApiRoute(patchReq, env, new URL(patchReq.url));
    assert.equal(patchRes.status, 200);

    const anonRead = new Request(`https://holodocchi.com/api/playlists/${plId}`);
    const anonRes = await handleUserApiRoute(anonRead, env, new URL(anonRead.url));
    assert.equal(anonRes.status, 200);
    const anonData = await anonRes.json();
    assert.equal(anonData.playlist.is_owner, false);
    assert.equal(anonData.playlist.voice_source, "discord");

    const og = await fetchPublicPlaylistOgMeta(plId, new URL(`https://holodocchi.com/m/pl/${plId}`), env);
    assert.ok(og && og.title.includes("兔子與大小姐神回歌單"));
    assert.ok(og.description.includes("夜に駆ける"));
  }

  // Add a 2nd item (with missing base_end_seconds = null) & test Reorder
  let item2Id = "";
  {
    const addReq = new Request(`https://holodocchi.com/api/user/playlists/${plId}/items`, {
      method: "POST",
      headers: { cookie: c1, origin: "https://holodocchi.com", "content-type": "application/json" },
      body: JSON.stringify({
        video_id: "PEKO0000001",
        track_index: 3,
        base_start_seconds: 600,
        base_end_seconds: null,
        title: "Discommunication Alien",
        channel_name: "兎田ぺこら",
      }),
    });
    const addRes = await handleUserApiRoute(addReq, env, new URL(addReq.url));
    assert.equal(addRes.status, 201);
    item2Id = (await addRes.json()).item.id;

    const reorderReq = new Request(`https://holodocchi.com/api/user/playlists/${plId}/reorder`, {
      method: "PUT",
      headers: { cookie: c1, origin: "https://holodocchi.com", "content-type": "application/json" },
      body: JSON.stringify({ item_ids: [item2Id, item1Id] }),
    });
    const reorderRes = await handleUserApiRoute(reorderReq, env, new URL(reorderReq.url));
    assert.equal(reorderRes.status, 200);
    const rBody = await reorderRes.json();
    assert.equal(rBody.playlist_summary.coverVideoId, "PEKO0000001", "Reordering updates cover to new first track");
  }

  // -------------------------------------------------------------------------
  // 3. Crowdsourced Timestamp Calibration Tests (±15s threshold, 1-user-1-vote, median)
  // -------------------------------------------------------------------------
  // Case A: User-1 makes a +45s personal talk-keep edit on item1 -> saved to playlist, NOT recorded in calibration!
  {
    const outlierReq = new Request(`https://holodocchi.com/api/user/playlists/${plId}/items/${item1Id}`, {
      method: "PATCH",
      headers: { cookie: c1, origin: "https://holodocchi.com", "content-type": "application/json" },
      body: JSON.stringify({ custom_start_seconds: 3550, custom_end_seconds: 3845 }), // +45s > CALIBRATION_MAX_DELTA_SEC (15s)
    });
    const outlierData = await (await handleUserApiRoute(outlierReq, env, new URL(outlierReq.url))).json();
    assert.equal(outlierData.item.effective_end_seconds, 3845, "Personal playlist keeps +45s custom cut");
    assert.equal(outlierData.calibration_recorded, false, "Outlier >15s must NOT pollute crowdsourced calibration");
    assert.equal(db.feedbacks.size, 0);
  }

  // Case B: User-1 supplies missing end_seconds on item2 (600 -> 835 = 235s duration) -> recorded!
  {
    const fillEndReq = new Request(`https://holodocchi.com/api/user/playlists/${plId}/items/${item2Id}`, {
      method: "PATCH",
      headers: { cookie: c1, origin: "https://holodocchi.com", "content-type": "application/json" },
      body: JSON.stringify({ custom_end_seconds: 835 }),
    });
    const fillEndData = await (await handleUserApiRoute(fillEndReq, env, new URL(fillEndReq.url))).json();
    assert.equal(fillEndData.calibration_recorded, true, "Reasonable missing end_seconds completion is recorded");
  }

  // Case C: 3 distinct users fine-tune Oo2gVVXafTk@3550 within ±15s (User-1 edits twice -> still 1 vote!)
  const voterAdjustments = [
    { uid: "user-1", s: 3551, e: 3795 }, // first edit by user-1
    { uid: "user-1", s: 3552, e: 3796 }, // overwrite by user-1 (must deduplicate!)
    { uid: "user-2", s: 3553, e: 3797 },
    { uid: "user-3", s: 3559, e: 3792 },
  ];
  for (const v of voterAdjustments) {
    const ck = await cookieFor(v.uid);
    const createRes = await handleUserApiRoute(
      new Request("https://holodocchi.com/api/user/playlists", {
        method: "POST",
        headers: { cookie: ck, origin: "https://holodocchi.com", "content-type": "application/json" },
        body: JSON.stringify({
          title: `List ${v.uid}`,
          initial_item: {
            video_id: "Oo2gVVXafTk",
            track_index: 8,
            base_start_seconds: 3550,
            base_end_seconds: 3800,
            title: "夜に駆ける",
          },
        }),
      }),
      env,
      new URL("https://holodocchi.com/api/user/playlists")
    );
    const created = await createRes.json();
    const patchRes = await handleUserApiRoute(
      new Request(
        `https://holodocchi.com/api/user/playlists/${created.playlist.id}/items/${created.items[0].id}`,
        {
          method: "PATCH",
          headers: { cookie: ck, origin: "https://holodocchi.com", "content-type": "application/json" },
          body: JSON.stringify({ custom_start_seconds: v.s, custom_end_seconds: v.e }),
        }
      ),
      env,
      new URL(`https://holodocchi.com/api/user/playlists/${created.playlist.id}/items/${created.items[0].id}`)
    );
    assert.equal(patchRes.status, 200);
  }

  // Export via /api/internal/timestamp-feedbacks?min_votes=3
  // Votes for Oo2gVVXafTk@3550: starts = [3552, 3553, 3559] -> median = 3553; ends = [3796, 3797, 3792] -> median = 3796
  {
    const expReq = new Request("https://holodocchi.com/api/internal/timestamp-feedbacks?min_votes=3", {
      headers: { authorization: `Bearer ${internalToken}` },
    });
    const expRes = await handleUserApiRoute(expReq, env, new URL(expReq.url));
    assert.equal(expRes.status, 200);
    const expData = await expRes.json();
    assert.equal(expData.total_candidates, 1);
    const cand = expData.candidates[0];
    assert.equal(cand.video_id, "Oo2gVVXafTk");
    assert.equal(cand.total_voters, 3, "User-1 double edit must deduplicate to 1 vote");
    assert.equal(cand.median_start_seconds, 3553);
    assert.equal(cand.median_end_seconds, 3796);
    assert.equal(cand.median_start_delta, 3);
    assert.equal(cand.median_end_delta, -4);
  }

  // Internal Discord Bot identity lookup test
  {
    db.identities.set("discord:987654321098765432", {
      provider: "discord",
      provider_user_id: "987654321098765432",
      user_id: "user-1",
      provider_username: "holofan_tw",
      provider_avatar: "",
      created_at: now,
      updated_at: now,
    });
    const botReq = new Request(
      "https://holodocchi.com/api/internal/identities/lookup?provider=discord&id=987654321098765432",
      { headers: { authorization: `Bearer ${internalToken}` } }
    );
    const botData = await (await handleUserApiRoute(botReq, env, new URL(botReq.url))).json();
    assert.equal(botData.found, true);
    assert.equal(botData.user_id, "user-1");
    assert.ok(botData.playlists.length >= 1, "Discord Bot lookup immediately resolves user's HoloDocchi playlists");
  }

  // -------------------------------------------------------------------------
  // 3.5 Bidirectional Google <-> Discord Linking & Unlink Safeguards
  // -------------------------------------------------------------------------
  {
    const envWithDiscord = {
      ...env,
      DISCORD_CLIENT_ID: "dcid",
      DISCORD_CLIENT_SECRET: "dcsec",
    };

    // Unauthenticated mode=link must be rejected with 401 for both Google and Discord
    for (const linkStartUrl of [
      "https://holodocchi.com/auth/google/start?mode=link&next=%2Fme%2F",
      "https://holodocchi.com/auth/discord/start?mode=link&next=%2Fme%2F",
    ]) {
      const res = await handleUserApiRoute(new Request(linkStartUrl), envWithDiscord, new URL(linkStartUrl));
      assert.equal(res.status, 401, `${linkStartUrl} must require an active session`);
    }

    // Authenticated Google user can initiate Discord link (302 to Discord OAuth)
    const linkDcRes = await handleUserApiRoute(
      new Request("https://holodocchi.com/auth/discord/start?mode=link&next=%2Fme%2F", {
        headers: { cookie: c1 },
      }),
      envWithDiscord,
      new URL("https://holodocchi.com/auth/discord/start?mode=link&next=%2Fme%2F")
    );
    assert.equal(linkDcRes.status, 302);
    assert.ok(linkDcRes.headers.get("location").startsWith("https://discord.com/api/oauth2/authorize"));

    // Authenticated Discord-only user can initiate Google link (302 to Google OAuth)
    const dcOnlyUid = "discord:111222333444555666";
    db.users.set(dcOnlyUid, { id: dcOnlyUid, email: "", name: "Discord Fan", avatar: "", created_at: now });
    db.identities.set("discord:111222333444555666", {
      provider: "discord",
      provider_user_id: "111222333444555666",
      user_id: dcOnlyUid,
      provider_username: "dc_fan",
      provider_avatar: "",
      created_at: now,
      updated_at: now,
    });
    const cDcOnly = await cookieFor(dcOnlyUid);
    const linkGoogleRes = await handleUserApiRoute(
      new Request("https://holodocchi.com/auth/google/start?mode=link&next=%2Fme%2F", {
        headers: { cookie: cDcOnly },
      }),
      envWithDiscord,
      new URL("https://holodocchi.com/auth/google/start?mode=link&next=%2Fme%2F")
    );
    assert.equal(linkGoogleRes.status, 302);
    assert.ok(linkGoogleRes.headers.get("location").startsWith("https://accounts.google.com/o/oauth2/v2/auth"));

    // Discord-only user cannot unlink their sole Discord identity
    const failUnlinkDc = await handleUserApiRoute(
      new Request("https://holodocchi.com/api/user/identities/discord", {
        method: "DELETE",
        headers: { cookie: cDcOnly, origin: "https://holodocchi.com" },
      }),
      envWithDiscord,
      new URL("https://holodocchi.com/api/user/identities/discord")
    );
    assert.equal(failUnlinkDc.status, 400);
    assert.equal((await failUnlinkDc.json()).error, "cannot_unlink_primary_identity");

    // Legacy Google-only user (user-2) cannot unlink Google when Discord is not linked
    const failUnlinkGoogle = await handleUserApiRoute(
      new Request("https://holodocchi.com/api/user/identities/google", {
        method: "DELETE",
        headers: { cookie: c2, origin: "https://holodocchi.com" },
      }),
      envWithDiscord,
      new URL("https://holodocchi.com/api/user/identities/google")
    );
    assert.equal(failUnlinkGoogle.status, 400);
    assert.equal((await failUnlinkGoogle.json()).error, "cannot_unlink_primary_identity");

    // Dual-linked user (user-1 has legacy Google + Discord 987654321098765432):
    // GET /api/user/identities returns both google and discord
    const idRes = await handleUserApiRoute(
      new Request("https://holodocchi.com/api/user/identities", { headers: { cookie: c1 } }),
      envWithDiscord,
      new URL("https://holodocchi.com/api/user/identities")
    );
    assert.equal(idRes.status, 200);
    const idData = await idRes.json();
    assert.equal(idData.google_configured, true);
    assert.equal(idData.discord_configured, true);
    assert.deepEqual(idData.identities.map((x) => x.provider).sort(), ["discord", "google"]);

    // Unlink Discord succeeds while Google remains
    const okUnlinkDc = await handleUserApiRoute(
      new Request("https://holodocchi.com/api/user/identities/discord", {
        method: "DELETE",
        headers: { cookie: c1, origin: "https://holodocchi.com" },
      }),
      envWithDiscord,
      new URL("https://holodocchi.com/api/user/identities/discord")
    );
    assert.equal(okUnlinkDc.status, 200);
    assert.equal((await okUnlinkDc.json()).unlinked, "discord");
  }

  // -------------------------------------------------------------------------
  // 4. Strict CSP & Security Hygiene Check on New Frontend Assets
  // -------------------------------------------------------------------------
  const plJs = fs.readFileSync(path.resolve("site/assets/music-playlists.js"), "utf8");
  const meJs = fs.readFileSync(path.resolve("site/assets/me-dashboard.js"), "utf8");
  for (const forbidden of ["innerHTML", "eval(", "document.write("]) {
    assert.equal(plJs.includes(forbidden), false, `music-playlists.js must not contain ${forbidden}`);
    assert.equal(meJs.includes(forbidden), false, `me-dashboard.js must not contain ${forbidden}`);
  }
  const mHtml = fs.readFileSync(path.resolve("site/m/index.html"), "utf8");
  assert.equal(mHtml.includes("<style"), false, "site/m/index.html must not contain inline <style>");
  assert.equal(/\sstyle\s*=/.test(mHtml), false, "site/m/index.html must not contain inline style= attributes");
  assert.equal(mHtml.includes("music-radio.js"), true, "Phase 2 build must load music-radio.js");
  assert.equal(mHtml.includes("music-voice.js"), false, "Phase 2 build must not load deferred Phase 3 voice script");

  console.log("ALL MUSIC PLAYLISTS, CUT-POINT FINE-TUNER, CALIBRATION & HYGIENE TESTS PASSED!");
}

runAllTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
