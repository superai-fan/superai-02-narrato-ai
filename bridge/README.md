# Local NarratoAI bridge

Node 22.12+; from `bridge/` run `npm install && npm run build && npm start`.
The service binds only to `http://127.0.0.1:8787`. Switch the workbench to Live
with the bridge field empty. A failed health check visibly returns to Demo; a
failed Live task is never retried as a simulation.

- `GET /api/health` returns `status`, `upstream`, and `queue` metrics.
- `POST /api/jobs` accepts `{kind, payload}`. Use `analysis` with a
  `ScriptAnalyzeRequest`, or `render` / `draft` with `VideoClipParams` (see
  `src/contract.ts` in the workbench). Example: `{"kind":"analysis","payload":{"video_path":"film.mp4"}}`.
  Submit one per job. The FIFO runs one job with up to 32 waiting. Job history
  is in memory, retaining the most recent 100 entries.
- `POST /api/batch` accepts `{"jobs":[{"kind":"analysis","payload":{"video_path":"one.mp4"}},{"kind":"analysis","payload":{"video_path":"two.mp4"}}]}`.
  Use 1–32 jobs (any mix of the above kinds), up to 2 MiB total. Returns HTTP 202
  with `{jobs: JobStatus[]}` in request order. Invalid input (400), body size (413)
  or insufficient queue capacity (429) rejects the whole group. Track or cancel each ID as usual.
- `GET /api/jobs` returns an array. `GET /api/jobs/:id` and `POST /api/jobs/:id/cancel`
  return `JobStatus`. `/events` streams named `log`, `progress`, then `complete`,
  `failed` or `cancelled` snapshots, and supports `Last-Event-ID` (64 events).
- `GET /api/presets` returns an array. POST `{name, params}` to create, include
  `id` to update, DELETE `/api/presets/:id` to remove. Stored in
  `~/.superai-cinecritic/presets.json`. Do not send provider settings.

Without `UPSTREAM_BASE_URL` the bridge simulates steps and analysis; it does
not create media or native drafts. With it set, use the root URL of a trusted
NarratoAI **HTTP wrapper** implementing SPEC §3.2 (`/api/v1` suffix optional).
[linyqh/NarratoAI](https://github.com/linyqh/NarratoAI) v0.8.4 (MIT, Copyright
(c) 2024 linyq) ships Streamlit, not this HTTP API. Do not use the Streamlit
UI URL. The wrapper must resolve uploaded filenames and return analysis clips
as `video_clip_json` on completed status. The bridge polls v1 task state,
streams uploads and downloads, and requests remote cancellation if supported.
Local cancellation cannot guarantee a legacy remote worker stops.
