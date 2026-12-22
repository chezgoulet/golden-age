# Long-run acceptance QA (live status)

Restarted **2026-11-14 03:49 UTC** after fixing two long-session issues found by
the runs themselves (unbounded special-ship traffic and disposed GI/shared
materials). Running on the real AMD Radeon RX 590 via WebGPU/Vulkan against the
production build at `http://127.0.0.1:5190/`.

| Run | Command | PID | Log | Report | Status |
| --- | --- | --- | --- | --- | --- |
| 10-hour soak | `HOURS=10 npm run soak` | `263011` | `soak-10h.log` | `soak-10h.json` | **PASS** (10 h, 0 errors, heap +29.5 MB) |
| 20-hour campaign | `HOURS=20 npm run campaign` | `263013` | `campaign-20h.log` | `campaign-20h.json` on completion | running (10 h, 210 careers, 0 errors) |

Live heartbeats:

* soak: **PASS at 10 h** — 600 samples, 0 errors, heap 123.2→152.7 MB (+29.5 MB, peak 184.4), 30 entities max, min 60 fps, 10 save/loads; hourly screenshots;
* campaign at 10 h: 210 full careers, every cycle `mode=sail`, mid-duel save/load
  `boardSave=true`, no errors.

The campaign cycle covers new career → sail/dock → market → governor contract →
mid-duel save/load → retirement → heir. The exhaustive mode coverage (dance,
stealth, land, treasure, city, boarding) is in `scripts/e2e.mjs`.

The processes are `setsid`/`nohup` detached and survive the shell. A detached
watcher (`finalize-long-runs.mjs`, PID `303120`) validates the final reports and
writes `LONG_RUNS_FINAL.md` / `LONG_RUNS_FINAL.json` when both complete. Two
completion watchers (`wait-for-long-run.mjs`, PIDs `303814` soak and `303844`
campaign) will notify this session as soon as each valid report exists, so the
verification can resume without polling.
