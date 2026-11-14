#!/usr/bin/env node
// Watches for the literal 10 h / 20 h reports, validates them and writes the
// final acceptance summary. Run detached while the long jobs execute.
import fs from 'node:fs';
import path from 'node:path';
const OUT = 'docs/qa';
const pick = (prefix, hours) => {
  const candidates = [path.join(OUT, `${prefix}-latest.json`)];
  try {
    for (const f of fs.readdirSync(OUT)) if (f.startsWith(`${prefix}-`) && f.endsWith('.json') && !f.includes('inprogress') && !f.includes('validation')) candidates.push(path.join(OUT, f));
  } catch { /* no dir */ }
  let best = null;
  for (const f of candidates) {
    const d = read(f);
    if (d && Number(d.requestedHours) === hours && Number(d.completedHours) >= hours - 0.1) {
      if (!best || (d.completedHours || 0) > (best.data.completedHours || 0)) best = { file: f, data: d };
    }
  }
  return best;
};
const deadline = Date.now() + 24 * 3600 * 1000;
function read(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }
while (Date.now() < deadline) {
  const soakEntry = pick('soak', 10);
  const campEntry = pick('campaign', 20);
  const soak = soakEntry?.data;
  const camp = campEntry?.data;
  if (soak && camp) {
    const soakOk = (soak.errors || []).length === 0 && soak.heapGrowthMB != null && soak.heapGrowthMB < 120 && soak.completedHours >= 9.9;
    const campOk = (camp.errors || []).length === 0 && (camp.completedCycles || 0) > 0 && camp.completedHours >= 19.9;
    const lines = [
      '# Literal long-run acceptance results', '',
      `Verified: ${new Date().toISOString()}`, '',
      '## 10-hour soak', '',
      '```json', JSON.stringify({ requestedHours: soak.requestedHours, completedHours: soak.completedHours, heap: [soak.startHeapMB, soak.endHeapMB], heapGrowthMB: soak.heapGrowthMB, entitiesMax: soak.entitiesMax, errors: soak.errors?.length || 0, gpu: soak.gpu }, null, 1), '```', '',
      `Result: **${soakOk ? 'PASS' : 'FAIL'}**`, '',
      '## 20-hour campaign', '',
      '```json', JSON.stringify({ requestedHours: camp.requestedHours, completedHours: camp.completedHours, cycles: camp.completedCycles, errors: camp.errors?.length || 0 }, null, 1), '```', '',
      `Result: **${campOk ? 'PASS' : 'FAIL'}**`, '',
      `Overall: **${soakOk && campOk ? 'PASS' : 'FAIL'}**`,
    ];
    fs.writeFileSync(path.join(OUT, 'LONG_RUNS_FINAL.md'), lines.join('\n'));
    fs.writeFileSync(path.join(OUT, 'LONG_RUNS_FINAL.json'), JSON.stringify({ soakOk, campOk, soak, camp }, null, 1));
    console.log(`finalized soak=${soakOk} campaign=${campOk}`);
    process.exit(soakOk && campOk ? 0 : 1);
  }
  await new Promise((r) => setTimeout(r, 60000));
}
console.error('timed out waiting for long-run reports');
process.exit(2);
