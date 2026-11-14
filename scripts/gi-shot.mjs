import { chromium } from 'playwright-core';
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
for (const [name, args] of [['webgl2',['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']],['webgpu',['--no-sandbox','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-angle=vulkan','--use-vulkan=swiftshader']]]) {
  const b = await chromium.launch({ executablePath: CHROME, headless: true, args });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  p.on('pageerror', e => console.log(name, 'PAGEERR', e.message));
  await p.goto('http://127.0.0.1:5183/', { waitUntil: 'load' });
  await p.waitForFunction(() => window.__GAME_BOOTED__, null, { timeout: 90000 });
  const info = await p.evaluate(async () => {
    await window.__GAME__.newGame({ name:'GI', specialty:'Navigation', nation:'England', era:'1680', seed: 42 });
    document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
    await window.__GAME__.sailTo('tortuga'); await window.__GAME__.step(1/30, 5); await window.__GAME__.dock();
    await new Promise(r=>setTimeout(r,1800));
    return { gi: await window.__GAME__.giInfo(), mode: window.__GAME__.mode, quality: window.GOLDEN_AGE.renderer.quality };
  });
  console.log(name, JSON.stringify(info));
  await p.screenshot({ path: `/tmp/opencode/ga-shots/gi-${name}.png` });
  await b.close();
}
