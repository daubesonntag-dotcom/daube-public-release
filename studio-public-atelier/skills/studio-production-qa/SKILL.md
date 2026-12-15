# D’AUBE Studio — production QA and adaptive recovery

Use this skill in the existing Studio package. No scheduler, extra service, paid dependency or permission expansion.

## Acceptance
- One canonical HTTPS origin and same-origin JSON API. Validate method, status, content type, schema, timeout and actual SQL health; an HTML SPA fallback is not a healthy API.
- Session and MFA from existing Hub; membership on every project read/write; owner/editor only for writes; prepared SQL, bounded request and query; CAS revision, SHA-256, no-op and readback. Never expose secrets or execute user-supplied SQL.
- Preserve the current draft and binary media; distinguish device persistence, SQL metadata and verified server-side media. No false save receipt. Verify media hashes after reload.
- Desktop, mobile portrait and landscape: composition/timeline adjacent, no page overflow, touch controls, keyboard focus, readable contrast, actual file import/edit/export. Use Playwright with sandbox, axe-core WCAG 2.2 AA checks, Lighthouse diagnostics and OpenCV visual measurements where available. Do not label a static scan browser E2E.
- Render: decode all frames/audio using FFmpeg/FFprobe, check duration, track presence, dimensions, FPS, continuity and sync; inspect/listen to output. No fabricated renderer or aesthetic PASS.
- Record commit/artifact digest, command, exit code, actual pass/fail counts, environment, failure and limitation; tests must use the real frontend transport and backend, SQL fixture separately from production. No fixture credential in production.

## Recovery method (in-process, not scheduled)
1. Observe exact failing route/method/status, trace and current project revision; classify DNS/TLS/timeout, auth, schema, quota, conflict, render or missing capability.
2. Choose the smallest applicable fix. Read-only network/502/503/504: at most two retries with bounded backoff; honor Retry-After and 429. Invalid success JSON is a protocol failure, not a user input error. For ambiguous writes, read back the same project and compare revision/digest; never blindly resend. 401/403/428: authenticate or preserve local work, never alternate unauthorized credentials. 409: reconcile; 405/415/422: correct contract. HOLD is not permission to bypass security.
3. Reproduce red, apply correction, run focused regression then affected suites. If still failing after two materially different attempts, retain local draft and pivot to another verified authorized capability. Do not retry a non-idempotent action or misreport delivery.
4. Search official upstream docs/maintained source only when necessary; verify license, compatibility, zero marginal cost and scope before changing tools. No blind downloads.
5. Release only source actually tested and verify active revision/HTTPS independently. If browser or media capability is absent, report exactly what remains unverified.
