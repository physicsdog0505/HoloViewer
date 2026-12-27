import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  handleUserApiRoute,
  signSessionToken,
  verifySessionToken,
} from "./cloudflare/user-auth-api.js";

// Minimal in-memory D1 mock to verify SQL routing, auth, settings, watch rollup, favorites & dashboard
function createMockD1() {
  const users = new Map();
  const watchHistory = new Map();
  const watchDaily = new Map();
  const favorites = new Map();
  const systemKv = new Map();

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
    if (s.startsWith("SELECT id, name, avatar")) {
      const u = users.get(p[0]);
      return { results: u ? [u] : [] };
    }
    if (s.startsWith("SELECT sync_yt_embed, pause_history")) {
      const u = users.get(p[0]);
      return { results: u ? [u] : [] };
    }
    if (s.startsWith("SELECT pause_history FROM users")) {
      const u = users.get(p[0]);
      return { results: u ? [u] : [] };
    }
    if (s.startsWith("UPDATE users SET sync_yt_embed")) {
      const u = users.get(p[4]);
      if (u) {
        u.sync_yt_embed = p[0];
        u.pause_history = p[1];
        u.settings_json = p[2];
        u.updated_at = p[3];
      }
      return { results: [] };
    }
    if (s.startsWith("INSERT INTO watch_history")) {
      const hasSource = s.includes("(user_id, video_id, source,");
      const [uid, vid, src, cid, title, chName, sec, pos, firstAt, lastAt] = hasSource
        ? p
        : [p[0], p[1], "viewer", p[2], p[3], p[4], p[5], p[6], p[7], p[8]];
      const key = `${uid}:${vid}:${src}`;
      const prev = watchHistory.get(key);
      if (prev) {
        prev.watch_seconds += sec;
        if (pos > 0) prev.last_position = pos;
        prev.last_watched_at = lastAt;
      } else {
        watchHistory.set(key, {
          user_id: uid,
          video_id: vid,
          source: src,
          channel_id: cid,
          video_title: title,
          channel_name: chName,
          watch_seconds: sec,
          last_position: pos,
          watch_count: 1,
          first_watched_at: firstAt,
          last_watched_at: lastAt,
        });
      }
      return { results: [] };
    }
    if (s.startsWith("INSERT INTO watch_daily_stats")) {
      const hasSource = p.length >= 6;
      const [uid, cid, chName, statDate, src, sec] = hasSource
        ? p
        : [p[0], p[1], p[2], p[3], "viewer", p[4]];
      const key = `${uid}:${cid}:${statDate}:${src}`;
      const prev = watchDaily.get(key);
      if (prev) {
        prev.watch_seconds += sec;
      } else {
        watchDaily.set(key, {
          user_id: uid,
          channel_id: cid,
          channel_name: chName,
          stat_date: statDate,
          source: src,
          watch_seconds: sec,
        });
      }
      return { results: [] };
    }
    if (s.startsWith("SELECT target_type, target_id")) {
      const rows = [...favorites.values()].filter((f) => f.user_id === p[0]);
      return { results: rows };
    }
    if (s.startsWith("INSERT INTO favorites")) {
      const [uid, type, tid, isPrimary, metaJson, createdAt] = p;
      favorites.set(`${uid}:${type}:${tid}`, {
        user_id: uid,
        target_type: type,
        target_id: tid,
        is_primary: isPrimary,
        meta_json: typeof metaJson === "string" ? metaJson : "{}",
        created_at: typeof createdAt === "number" ? createdAt : metaJson,
      });
      return { results: [] };
    }
    if (s.startsWith("SELECT target_id AS video_id")) {
      const byVid = new Map();
      for (const f of favorites.values()) {
        if (f.target_type !== "video") continue;
        const prev = byVid.get(f.target_id);
        if (prev) {
          prev.fav_count += 1;
          prev.first_favorited_at = Math.min(prev.first_favorited_at, f.created_at);
          prev.latest_favorited_at = Math.max(prev.latest_favorited_at, f.created_at);
          if (!prev.sample_meta_json && f.meta_json && f.meta_json !== "{}") prev.sample_meta_json = f.meta_json;
        } else {
          byVid.set(f.target_id, {
            video_id: f.target_id,
            fav_count: 1,
            first_favorited_at: f.created_at,
            latest_favorited_at: f.created_at,
            sample_meta_json: f.meta_json && f.meta_json !== "{}" ? f.meta_json : "",
          });
        }
      }
      const rows = [...byVid.values()].sort(
        (a, b) => b.fav_count - a.fav_count || a.first_favorited_at - b.first_favorited_at
      );
      return { results: rows };
    }
    if (s.startsWith("INSERT INTO system_kv")) {
      const [k, v, u] = p;
      systemKv.set(k, { key: k, value_json: v, updated_at: u });
      return { results: [] };
    }
    if (s.startsWith("SELECT value_json, updated_at FROM system_kv")) {
      const row = systemKv.get(p[0]);
      return { results: row ? [row] : [] };
    }
    if (s.startsWith("DELETE FROM favorites")) {
      favorites.delete(`${p[0]}:${p[1]}:${p[2]}`);
      return { results: [] };
    }
    if (s.startsWith("DELETE FROM watch_history WHERE user_id = ? AND video_id = ?")) {
      for (const k of [...watchHistory.keys()]) {
        if (k.startsWith(`${p[0]}:${p[1]}:`)) watchHistory.delete(k);
      }
      return { results: [] };
    }
    if (s.startsWith("SELECT channel_id, MAX(channel_name) AS channel_name, SUM(watch_seconds) AS watch_seconds, COUNT(") ||
        s.startsWith("SELECT channel_id, MAX(channel_name) AS channel_name, SUM(watch_seconds) AS watch_seconds, SUM(watch_count)")) {
      const byCh = new Map();
      const vidsByCh = new Map();
      for (const r of watchHistory.values()) {
        if (r.user_id !== p[0]) continue;
        const cur = byCh.get(r.channel_id) || {
          channel_id: r.channel_id,
          channel_name: r.channel_name,
          watch_seconds: 0,
          watch_count: 0,
          video_count: 0,
          last_watched_at: 0,
        };
        cur.watch_seconds += r.watch_seconds;
        cur.watch_count += r.watch_count || 1;
        const seen = vidsByCh.get(r.channel_id) || new Set();
        seen.add(r.video_id);
        vidsByCh.set(r.channel_id, seen);
        cur.video_count = seen.size;
        cur.last_watched_at = Math.max(cur.last_watched_at, r.last_watched_at);
        byCh.set(r.channel_id, cur);
      }
      return { results: [...byCh.values()].sort((a, b) => b.watch_seconds - a.watch_seconds) };
    }
    if (s.startsWith("SELECT COUNT(DISTINCT video_id) AS cnt FROM watch_history") || s.startsWith("SELECT COUNT(*) AS cnt FROM watch_history")) {
      const vids = new Set([...watchHistory.values()].filter((r) => r.user_id === p[0]).map((r) => r.video_id));
      return { results: [{ cnt: vids.size }] };
    }
    if (s.startsWith("SELECT * FROM ( SELECT video_id, source") || s.startsWith("SELECT video_id, channel_id")) {
      const rows = [...watchHistory.values()]
        .filter((r) => r.user_id === p[0])
        .sort((a, b) => b.last_watched_at - a.last_watched_at);
      return { results: rows };
    }
    if (s.startsWith("SELECT stat_date")) {
      const rows = [...watchDaily.values()].filter((r) => r.user_id === p[0]);
      return { results: rows };
    }
    return { results: [] };
  }

  return {
    users,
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

async function runTests() {
  // 1. JWT sign & verify
  const secret = "test-session-secret-32-bytes-minimum";
  const now = Math.floor(Date.now() / 1000);
  const token = await signSessionToken({ sub: "google-sub-123", iat: now, exp: now + 3600 }, secret);
  const verified = await verifySessionToken(token, secret);
  assert.equal(verified?.sub, "google-sub-123");
  assert.equal(await verifySessionToken(token + "x", secret), null, "tampered token must fail");
  const expired = await signSessionToken({ sub: "google-sub-123", iat: now - 100, exp: now - 10 }, secret);
  assert.equal(await verifySessionToken(expired, secret), null, "expired token must fail");

  // 2. Graceful degradation when unconfigured
  const unconfReq = new Request("https://holodocchi.com/api/user/me");
  const unconfRes = await handleUserApiRoute(unconfReq, {}, new URL(unconfReq.url));
  assert.equal(unconfRes.status, 200);
  const unconfBody = await unconfRes.json();
  assert.equal(unconfBody.configured, false);
  assert.equal(unconfBody.authenticated, false);

  // 3. Full authenticated workflow (settings, watch rollup, favorites, dashboard, CSRF check)
  const db = createMockD1();
  db.users.set("google-sub-123", {
    id: "google-sub-123",
    name: "Test Fan",
    avatar: "https://example.com/a.png",
    sync_yt_embed: 0,
    pause_history: 0,
    settings_json: "{}",
    created_at: now,
    updated_at: now,
  });
  const env = {
    USER_DB: db,
    GOOGLE_CLIENT_ID: "cid",
    GOOGLE_CLIENT_SECRET: "csec",
    SESSION_SECRET: secret,
  };
  const cookieHeader = `hv_session=${token}`;

  // GET /api/user/me
  const meReq = new Request("https://holodocchi.com/api/user/me", { headers: { cookie: cookieHeader } });
  const meData = await (await handleUserApiRoute(meReq, env, new URL(meReq.url))).json();
  assert.equal(meData.authenticated, true);
  assert.equal(meData.user.sync_yt_embed, false, "YT sync must default to OFF");

  // CSRF check: foreign Origin must be rejected
  const badOriginReq = new Request("https://holodocchi.com/api/user/settings", {
    method: "PATCH",
    headers: { cookie: cookieHeader, origin: "https://evil.example", "content-type": "application/json" },
    body: JSON.stringify({ sync_yt_embed: true }),
  });
  const badOriginRes = await handleUserApiRoute(badOriginReq, env, new URL(badOriginReq.url));
  assert.equal(badOriginRes.status, 403);

  // PATCH /api/user/settings (enable sync_yt_embed)
  const patchReq = new Request("https://holodocchi.com/api/user/settings", {
    method: "PATCH",
    headers: { cookie: cookieHeader, origin: "https://holodocchi.com", "content-type": "application/json" },
    body: JSON.stringify({ sync_yt_embed: true }),
  });
  const patchData = await (await handleUserApiRoute(patchReq, env, new URL(patchReq.url))).json();
  assert.equal(patchData.sync_yt_embed, true);

  // POST /api/user/watch (2 flushes on Ayame + 1 on Roboco)
  for (const payload of [
    { video_id: "YD37OQtILAQ", channel_id: "UC7fk0CB07ly8oSl0aqKkqFg", channel_name: "百鬼あやめ", video_title: "Test Stream 1", delta_seconds: 180, last_position: 180, stat_date: "2026-12-20" },
    { video_id: "YD37OQtILAQ", channel_id: "UC7fk0CB07ly8oSl0aqKkqFg", channel_name: "百鬼あやめ", video_title: "Test Stream 1", delta_seconds: 120, last_position: 300, stat_date: "2026-12-20" },
    { video_id: "aqz-KE-bpKQ", channel_id: "UCDqI2jOz0weumE8s7paEk6g", channel_name: "ロボ子さん", video_title: "Test Stream 2", delta_seconds: 100, last_position: 100, stat_date: "2026-12-20" },
  ]) {
    const wReq = new Request("https://holodocchi.com/api/user/watch", {
      method: "POST",
      headers: { cookie: cookieHeader, origin: "https://holodocchi.com", "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const wRes = await handleUserApiRoute(wReq, env, new URL(wReq.url));
    assert.equal(wRes.status, 200);
  }

  // POST /api/user/favorites
  const favReq = new Request("https://holodocchi.com/api/user/favorites", {
    method: "POST",
    headers: { cookie: cookieHeader, origin: "https://holodocchi.com", "content-type": "application/json" },
    body: JSON.stringify({ target_type: "channel", target_id: "UC7fk0CB07ly8oSl0aqKkqFg" }),
  });
  const favRes = await handleUserApiRoute(favReq, env, new URL(favReq.url));
  assert.equal(favRes.status, 200);

  // GET /api/user/dashboard
  const dashReq = new Request("https://holodocchi.com/api/user/dashboard?range=all", {
    headers: { cookie: cookieHeader },
  });
  const dash = await (await handleUserApiRoute(dashReq, env, new URL(dashReq.url))).json();
  assert.equal(dash.summary.total_seconds, 400);
  assert.equal(dash.summary.total_videos, 2);
  assert.equal(dash.summary.total_channels, 2);
  assert.equal(dash.channels[0].channel_id, "UC7fk0CB07ly8oSl0aqKkqFg");
  assert.equal(dash.channels[0].percentage, 75);
  assert.equal(dash.favorites.length, 1);

  // 3b. Internal Favorites Export + Status Sync + Public Status Readback
  const favVidReq = new Request("https://holodocchi.com/api/user/favorites", {
    method: "POST",
    headers: { cookie: cookieHeader, origin: "https://holodocchi.com", "content-type": "application/json" },
    body: JSON.stringify({
      target_type: "video",
      target_id: "YD37OQtILAQ",
      meta: { video_title: "Test Stream 1", channel_id: "UC7fk0CB07ly8oSl0aqKkqFg", channel_name: "百鬼あやめ" },
    }),
  });
  assert.equal((await handleUserApiRoute(favVidReq, env, new URL(favVidReq.url))).status, 200);

  const envWithInternal = { ...env, INTERNAL_SYNC_TOKEN: "test-internal-sync-secret-123456" };
  const unauthPendingReq = new Request("https://holodocchi.com/api/internal/favorites-pending");
  assert.equal((await handleUserApiRoute(unauthPendingReq, envWithInternal, new URL(unauthPendingReq.url))).status, 401);

  const authPendingReq = new Request("https://holodocchi.com/api/internal/favorites-pending", {
    headers: { authorization: "Bearer test-internal-sync-secret-123456" },
  });
  const pendingRes = await handleUserApiRoute(authPendingReq, envWithInternal, new URL(authPendingReq.url));
  assert.equal(pendingRes.status, 200);
  const pendingData = await pendingRes.json();
  assert.equal(pendingData.ok, true);
  assert.equal(pendingData.total, 1);
  assert.equal(pendingData.items[0].video_id, "YD37OQtILAQ");
  assert.equal(pendingData.items[0].fav_count, 1);

  const postStatusReq = new Request("https://holodocchi.com/api/internal/favorites-status", {
    method: "POST",
    headers: {
      authorization: "Bearer test-internal-sync-secret-123456",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      updated_at: "2026-12-23T04:00:00Z",
      queued: { YD37OQtILAQ: { position: 1, lane: "favorites" } },
      unavailable: { aqz_KE_bpKQ: { reason: "no_captions", checked_at: "2026-12-23T04:00:00Z" } },
      completed: { fanR5mMMtyM: 1798000000 },
    }),
  });
  const postStatusRes = await handleUserApiRoute(postStatusReq, envWithInternal, new URL(postStatusReq.url));
  assert.equal(postStatusRes.status, 200);
  const postStatusData = await postStatusRes.json();
  assert.equal(postStatusData.queued_count, 1);
  assert.equal(postStatusData.unavailable_count, 1);
  assert.equal(postStatusData.completed_count, 1);

  const getStatusReq = new Request("https://holodocchi.com/api/user/favorites-status");
  const getStatusRes = await handleUserApiRoute(getStatusReq, envWithInternal, new URL(getStatusReq.url));
  assert.equal(getStatusRes.status, 200);
  const getStatusData = await getStatusRes.json();
  assert.equal(getStatusData.queued.YD37OQtILAQ.position, 1);
  assert.equal(getStatusData.unavailable.aqz_KE_bpKQ.reason, "no_captions");
  assert.equal(getStatusData.completed.fanR5mMMtyM, 1798000000);

  // 4. Static CSP & security hygiene check on all new frontend assets
  for (const rel of ["site/assets/user-system.js", "site/assets/me-dashboard.js"]) {
    const text = fs.readFileSync(path.resolve(rel), "utf8");
    for (const forbidden of ["innerHTML", "eval(", "document.write("]) {
      assert.equal(text.includes(forbidden), false, `${rel} must not contain ${forbidden}`);
    }
  }
  const meHtml = fs.readFileSync(path.resolve("site/me/index.html"), "utf8");
  assert.equal(meHtml.includes("<style"), false, "site/me/index.html must not contain inline <style>");

  console.log("ALL USER AUTH & DASHBOARD TESTS PASSED");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
