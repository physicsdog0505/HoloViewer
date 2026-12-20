# [Perf/D1] 降低 `holoviewer-public-v1` 每日 D1 写入量（~74.55k → ~35k–40k 高峰 / 12k–20k 平日，零回退）

- **目标库**：`holoviewer-public-v1` (`64e1a0ee-1455-4377-9640-3922e8f4d061`)
- **问题现状**：全账号共享 Cloudflare D1 免费上限为 100k Rows Written/天，目前该库单日峰值已达 **74.55k（75%）**，主要由两个写入源造成：
  1. `holoviewer-public-api` 5 分钟 Cron（`cadence-refresh.mjs`）：~28k–38k 行/天
  2. `com.holodocchi.ptt-publisher`（`d1_owner_writer.mjs`）：峰值 ~36.4k 行/天（2026-12-19 实测）

---

## 一、历史维护脉络与防回退红线（Non-Regression Invariants — 严禁破坏）

1. **绝不能简单删除逐行 `UPDATE checked_at`（会复现「直播突然消失又再出现」）**：
   - `64eb3109` 停掉重复写 evidence 后，因 `store.mjs` `consumerRow()` 以 20 分钟判定新鲜度，导致超过 20 分钟未变动的直播被标为 `stale` 隐藏；随后 `e4f1d845` / `349b5d2b` 引入逐行 `checked_at` 心跳，`bd897984`（12/18）进一步优先排序 `live` 并将单轮上限提到 150 行。
   - **真正浪费写入的是约 ~85 支「距离开播还有数小时/数天的远期 `upcoming` 预告台」也跟着每 5 分钟刷一次 `checked_at`**。
   - **红线**：正在直播（`live`）与 30 分钟内即将开播（`imminent upcoming`）必须保持 5 分钟轮询，且 `now - checked_at <= 20 min` 永不超时；保留单行 `checked_at` 过期 fail-closed 机制。
2. **绝不降级 PTT 实时延迟、绝不删除 `ptt_source_evidence`**：
   - 保持 `10s` live 自适应轮询与 `--batch-cap 10`（避免影响实时推文体感及触发 Worker 409 上限）。
   - `ptt_source_evidence` 仍被 `d1_owner_writer.mjs`、`d1_owner_reconcile.mjs`、`reconcile_production_uncertain.py` 与 `d1_owner_canonical_remap.mjs` 用于幂等冲突检查与对账，**本次不触碰**。

---

## 二、零回退安全修改清单

### 任务 1：`cadence-refresh.mjs` + `store.mjs` 分层轮询与分层新鲜度（预估省 **25k–33k 行/天**）
- **`ptt_offline/worker_host/today/cadence-refresh.mjs`**：
  - **Tier 1（`live` 及 30 分钟内开播 `scheduled_start IS NULL OR scheduled_start <= now + 30m`）**：维持每 5 分钟轮询 YouTube；但未变动影片仅在 `checked_at IS NULL OR (now - checked_at) >= 10 min` 时才加入 `UPDATE checked_at`（最大年龄 15 分钟，严格低于 20 分钟阈值）。
  - **Tier 2（远期预告 `scheduled_start > now + 30m`）**：仅当 `checked_at IS NULL OR checked_at < now - 30m`（若 `> now + 6h` 则 `now - 60m`）时才纳入轮询与更新。
  - **Tier 3（`unknown`）**：维持 `765ade20` 既有 2 小时节流与 24 小时退役逻辑。
- **`ptt_offline/worker_host/today/store.mjs`（`consumerRow`）**：
  - `live`、`unknown`、30 分钟内开播的 `upcoming`/`waiting`：维持 **20 分钟**新鲜度窗口。
  - 远期 `upcoming`（`scheduled_start > now + 30m`）：放宽至 **90 分钟**新鲜度窗口（超 90 分钟依然正常 fail-closed 标为 `stale`）。
- **必跑验证**：通过既有 `test_today_cadence.mjs`、`test_today_read_scope.mjs`，并补充单测验证：(1) 连续 5 分钟 tick 下未变动的 `live` 持续保持 `stale: false`；(2) 远期 `upcoming` 30 分钟内跳过写入且 90 分钟内保持可见，超 90 分钟仍正确转 `stale`；(3) 进入开播前 30 分钟自动升回 5 分钟轮询 + 20 分钟窗口。

### 任务 2：PTT 零风险索引清理 + 状态表节流 + 计费对齐（高峰预估省 **6.5k–7k 行/天**）
- **新增迁移 `0002_drop_unused_ptt_aid_line_index.sql`**：`DROP INDEX IF EXISTS idx_ptt_pushes_aid_line;`（已核查 `d1_worker_routes.js` 等全部生产查询均无调用者，每推文直省 1 写）。
- **`ptt_offline/d1_owner_writer.mjs`（`SQL_STATE`）**：给 `ptt_provider_state` 更新加上 `WHERE ptt_provider_state.last_success_at IS NULL OR ptt_provider_state.last_success_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-60 seconds')`，消除每 10 秒重复空刷。
- **`recurring_publisher.py`**：修正 `daily_modeled_writes` 统计公式以对齐真实 D1 索引放大写入（迁移后约 `5 * rows + 1 * aids`）。
- **必跑验证**：通过 `test_d1_owner_writer.mjs`、`test_d1_worker_freshness.mjs`、`test_recurring_publisher.py`，并用 `EXPLAIN QUERY PLAN` 确认 `d1_worker_routes.js` 全查询无性能退化。

---

## 三、预期成效
- **修改前**：峰值 ~74.55k Rows Written / 天
- **修改后**：峰值 **~35k–40k / 天**（平日仅 **12k–20k / 天**），砍掉约 50% 写入，且**零直播消失回退、零 PTT 延迟退化**。
