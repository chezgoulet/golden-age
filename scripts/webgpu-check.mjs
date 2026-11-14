import { chromium } from 'playwright-core';
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome';
const flagSets = [
  ['--no-sandbox','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-angle=vulkan'],
  ['--no-sandbox','--enable-unsafe-webgpu','--enable-features=Vulkan,UseSkiaRenderer','--use-vulkan=swiftshader','--use-angle=vulkan','--disable-vulkan-surface'],
  ['--no-sandbox','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-vulkan=swiftshader','--use-angle=vulkan','--disable-vulkan-fallback-to-gl-for-testing','--disable-vulkan-surface'],
  ['--no-sandbox','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'],
];
for (const args of flagSets) {
  const b = await chromium.launch({ executablePath: CHROME, headless: true, args });
  const p = await b.newPage();
  const r = await p.evaluate(async () => {
    if (!navigator.gpu) return { gpu:false };
    try {
      const a = await navigator.gpu.requestAdapter();
      if (!a) return { gpu:true, adapter:false };
      const info = a.info || {};
      return { gpu:true, adapter:true, vendor:info.vendor, arch:info.architecture, device: !!(await a.requestDevice()) };
    } catch (e) { return { gpu:true, error: e.message }; }
  });
  console.log(JSON.stringify({ args: args.join(' '), r }));
  await b.close();
}
