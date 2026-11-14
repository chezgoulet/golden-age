#!/usr/bin/env node
// Exits when a literal long-run report exists, so the session can be resumed by
// the background completion notification instead of polling.
import fs from 'node:fs';
import path from 'node:path';
const kind = process.argv[2];
const hours = Number(process.argv[3] || (kind === 'soak' ? 10 : 20));
const dir = 'docs/qa';
function read(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }
function find() {
  const files = [path.join(dir, `${kind}-latest.json`)];
  try { for (const f of fs.readdirSync(dir)) if (f.startsWith(`${kind}-`) && f.endsWith('.json') && !/inprogress|validation/.test(f)) files.push(path.join(dir, f)); } catch { /* noop */ }
  return files.map(read).filter((d) => d && Number(d.requestedHours) === hours && Number(d.completedHours) >= hours - 0.1)
    .sort((a, b) => (b.completedHours || 0) - (a.completedHours || 0))[0] || null;
}
while (true) {
  const d = find();
  if (d) {
    console.log(`${kind.toUpperCase()}_REPORT_READY requested=${d.requestedHours} completed=${d.completedHours} errors=${(d.errors || []).length} heapGrowth=${d.heapGrowthMB ?? 'n/a'} cycles=${d.completedCycles ?? 'n/a'}`);
    process.exit(0);
  }
  await new Promise((r) => setTimeout(r, 60000));
}
