# Long-run acceptance QA (live status)

Restarted **2026-11-14 03:49 UTC** after fixing two long-session issues found by
the runs themselves (unbounded special-ship traffic and disposed GI/shared
materials). Running on the real AMD Radeon RX 590 via WebGPU/Vulkan against the
production build at `http://127.0.0.1:5190/`.

| Run | Command | PID | Log | Report | Status |
| --- | --- | --- | --- | --- | --- |
| 10-hour soak | `HOURS=10 npm run soak` | `263011` | `soak-10h.log` | `soak-10h.json` on completion | running |
| 20-hour campaign | `HOURS=20 npm run campaign` | `263013` | `campaign-20h.log` | `campaign-20h.json` on completion | running |

Live heartbeats:

* soak: 60 fps, AMD gcn-4, heap 103–123 MB over the first 3 minutes, 28 AI
  entities, no errors;
* campaign: 32 full careers, every cycle `mode=sail`, mid-duel save/load
  `boardSave=true`, no errors.

The campaign cycle covers new career → sail/dock → market → governor contract →
mid-duel save/load → retirement → heir. The exhaustive mode coverage (dance,
stealth, land, treasure, city, boarding) is in `scripts/e2e.mjs`.

The processes are `setsid`/`nohup` detached and survive the shell. On completion
each script writes its final JSON and logs `PASS/FAIL`; those files are the
acceptance evidence for GOAL §6.7.
