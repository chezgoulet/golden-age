# Long-run acceptance QA (live status)

Started **2026-11-14 03:30 UTC** on the real AMD Radeon RX 590 via WebGPU/Vulkan,
against the production build served at `http://127.0.0.1:5190/`.

| Run | Command | PID | Log | Report | Status |
| --- | --- | --- | --- | --- | --- |
| 10-hour soak | `HOURS=10 npm run soak` | `253783` | `soak-10h.log` | `soak-10h.json` on completion | running |
| 20-hour campaign | `HOURS=20 npm run campaign` | `253785` | `campaign-20h.log` | `campaign-20h.json` on completion | running |

Heartbeats are written continuously to `soak-inprogress.json` and
`campaign-inprogress.json`. At the time of writing:

* soak: backend `webgpu`, AMD gcn-4, 60 fps, 1-minute sample at 61 s,
  heap ~106 MB, 54 AI entities, no errors;
* campaign: 9 full careers completed, every cycle returned to sail with
  `boardSave=true`, `dance/stealth` modes reached, no errors.

The run processes are `setsid`/`nohup` detached and survive the shell. On
completion each script writes its final JSON and logs `PASS/FAIL`; those files
are the acceptance evidence for GOAL §6.7.
