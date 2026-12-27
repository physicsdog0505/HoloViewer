# HoloDocchi #416 · V10 review

Review snapshot for [#416](https://github.com/physicsdog0505/HoloViewer/issues/416). The frontend changes are already applied in this branch. No patches to apply.

Base: `926934494e13fcfa24c77c53032ea29b578fa20f`. At publication, main was 25 commits ahead at `28ab9209156b5b08a6ec5bc3a7c98c655c1e518a`. Review V10 against its base first. Check integration separately, especially music-zone.js, music-playlists.js, viewer-standalone.js and all three entry pages.

## Scope

- Home discovery and multiview assembly in agent-discovery.js and app.js.
- Existing-tab discovery in playback-tabs.js. Commands stay in the target document. Check stale revisions, ambiguity and tab switching.
- Viewer controls and reversible mixes in viewer-controls.js, viewer-mixer.js, viewer-standalone.js and agent-session.js.
- Song drafts, explicit absolute seconds, preview isolation, account changes and local history in music-studio.js, music-zone.js and music-playlists.js.
- Audio capability remains unknown. The optional noise test does not grant tab capture or prove comprehension.

## Reproduce locally

From the repository root with Node 24 and Python 3:

```sh
set -e
D=review/416-v10
for t in check search music tabs session studio10 channel10; do node "$D/$t.cjs"; done
OUT=$(mktemp -d)
python3 "$D/demo10.py" "$OUT/demo.html"
node "$D/demo10.cjs" "$OUT/demo.html"
```

TESTED in an isolated frontend snapshot. 242 checks plus Node BroadcastChannel and simulated DOM, WebMCP and audio probe checks. Real browser agents, YouTube playback, account writes and production integration remain unverified. No deployment or human acceptance. Keep review read-only.
