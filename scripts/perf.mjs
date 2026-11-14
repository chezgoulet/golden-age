// Measure sustained frame rate in headless Chromium using the real GPU.
import { chromium } from 'playwright-core';
const url = process.env.GA_URL || 'http://127.0.0.1:5173/';
const exe = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome`;
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=vulkan', '--enable-features=Vulkan'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(900);
await page.evaluate(() => window.__ga.startCareer({ name: 'Perf', specialty: 'Navigation', nation: 'England', eraId: '1680' }));
await page.waitForTimeout(3000);
const sample = () => page.evaluate(() => new Promise((resolve) => {
  let n = 0; const t0 = performance.now();
  const f = () => { n++; if (performance.now() - t0 < 4000) requestAnimationFrame(f); else resolve(+(n / ((performance.now() - t0) / 1000)).toFixed(1)); };
  requestAnimationFrame(f);
}));
const sea = await sample();
await page.evaluate(() => window.GOLDEN_AGE.enterPort('port_royale', { ignoreStealth: true }));
await page.waitForTimeout(1500);
const port = await sample();
const info = await page.evaluate(() => window.GOLDEN_AGE.renderer.info.render);
const gpu = await page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); const e = gl.getExtension('WEBGL_debug_renderer_info'); return gl.getParameter(e.UNMASKED_RENDERER_WEBGL); });
console.log(JSON.stringify({ seaFps: sea, portFps: port, drawCalls: info.calls, triangles: info.triangles, gpu }, null, 2));
await browser.close();
