# HoloViewer Public Repository — Agent Rules

Only irreducible judgment rules live here; structural, syntax, and hygiene invariants are enforced by `test_public_repo_hygiene.py`, `test_vod_subtitle_assets.py`, and the existing unit tests.

## Non-negotiable boundaries
1. **Public repository boundary**: Never copy private Collector SQLite DBs, credentials, tokens, cookies, or unreviewed private assets from the private repo.
2. **Human approval required for high-risk actions**: Never merge to `main`, deploy to Cloudflare/production, mutate live D1/Collector data, or restart running services without explicit owner approval.
3. **Honest verification labels**: Distinguish `CODED`, `TESTED` (exact commands run), `DEPLOYED`, and `HUMAN ACCEPTED`. A passing unit test or CI run is not proof of production deployment or browser acceptance.
4. **Minimal diff & stability first**: Stay strictly within the requested scope. Do not refactor unrelated files, change existing public contracts/URLs, or add external dependencies without approval.
5. **Product truth**: The live owner-accepted UI/behavior is authoritative; if a requirement conflicts with existing user-visible behavior, stop and ask the owner.
