import { chromium } from 'playwright-core';
const b=await chromium.launch({executablePath:process.env.HOME+'/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',headless:true,args:['--no-sandbox','--enable-unsafe-webgpu','--enable-features=Vulkan,WebGPUDeveloperFeatures','--use-angle=vulkan','--disable-gpu-sandbox']});
const p=await b.newPage();
p.on('console',m=>console.log('LOG',m.type(),m.text().slice(0,500))); p.on('pageerror',e=>console.log('PAGEERR',e.message));
await p.goto('http://127.0.0.1:5183/',{waitUntil:'load'}); await p.waitForFunction(()=>window.__GAME_BOOTED__,null,{timeout:90000});
const out=await p.evaluate(async()=>{
  const gi=await import('/src/render/gi.js');
  const g=window.GOLDEN_AGE;
  try { const r=gi.createGodRays(g.scene,g.camera,g.renderer.engine); return {ok:!!r, err:null}; } catch(e){ return {ok:false, err:e.stack}; }
});
console.log(JSON.stringify(out)); await b.close();
