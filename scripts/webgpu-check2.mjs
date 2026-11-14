import { chromium } from 'playwright-core';
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';
for (const headless of [true, false]) {
  for (const extra of [
    ['--enable-unsafe-webgpu'],
    ['--enable-unsafe-webgpu','--enable-features=Vulkan'],
    ['--enable-unsafe-webgpu','--enable-features=Vulkan','--use-angle=vulkan'],
  ]) {
    try {
      const b = await chromium.launch({ executablePath: CHROME, headless, args: ['--no-sandbox','--disable-dev-shm-usage',...extra] });
      const p = await b.newPage();
      await p.goto('http://127.0.0.1:5180/', { waitUntil: 'domcontentloaded' });
      const r = await p.evaluate(async () => {
        const out = { gpu: !!navigator.gpu, ua: navigator.userAgent.slice(-30) };
        if (navigator.gpu) {
          try { const a = await navigator.gpu.requestAdapter(); out.adapter = !!a; if (a) { out.info = a.info || {}; out.device = !!(await a.requestDevice()); } }
          catch (e) { out.err = e.message; }
        }
        return out;
      });
      console.log(JSON.stringify({ headless, extra: extra.join(' '), r }));
      await b.close();
    } catch (e) { console.log(JSON.stringify({ headless, extra: extra.join(' '), launchError: e.message.slice(0,120) })); }
  }
}
