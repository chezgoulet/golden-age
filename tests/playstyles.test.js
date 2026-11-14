import { describe, it, expect } from 'vitest';
import { runMatrix, endingMatrix, runPlaystyle } from '../src/sim/playstyles.js';

describe('five playstyles across three difficulties', () => {
  it('every style/difficulty reaches the top fame band using real systems', () => {
    const rows = runMatrix();
    for (const r of rows) console.log(`${r.style.padEnd(16)} ${r.difficulty.padEnd(6)} fame=${r.fame} rank=#${r.rank} gold=${r.gold} ending=${r.ending}`);
    expect(rows).toHaveLength(15);
    for (const r of rows) {
      expect(r.fame, `${r.style}/${r.difficulty} fame`).toBeGreaterThanOrEqual(110);
      expect(r.rank, `${r.style}/${r.difficulty} rank`).toBeLessThanOrEqual(3);
    }
  }, 180000);

  it('is deterministic for a given seed and difficulty', () => {
    const a = runPlaystyle('privateer', 'normal', 42);
    const b = runPlaystyle('privateer', 'normal', 42);
    expect(a.fame).toBe(b.fame);
    expect(a.gold).toBe(b.gold);
  }, 60000);
});

describe('all endings are reachable', () => {
  it('produces revenge, family, romance, retirement and failure epilogues', () => {
    const endings = endingMatrix();
    console.log(Object.entries(endings).map(([k, v]) => `${k}: ${v.ending} — ${v.narrative.slice(0, 90)}`).join('\n'));
    expect(endings.revenge.ending).toBe('revenge');
    expect(endings.revenge.familyRescued).toHaveLength(4);
    expect(endings.family.ending).toBe('family');
    expect(endings.romance.ending).toBe('romance');
    expect(endings.retirement.ending).toBe('retirement');
    expect(endings.failure.ending).toBe('failure');
    for (const e of Object.values(endings)) expect(e.narrative.length).toBeGreaterThan(30);
  });
});
