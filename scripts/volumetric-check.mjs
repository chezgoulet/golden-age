import { chromium } from 'playwright-core';
const b=await chromium.launch({executablePath:process.env.HOME+'/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',headless:true,args:['--no-sandbox','--enable-unsafe-webgpu','--enable-features=Vulkan,WebGPUDeveloperFeatures','--use-angle=vulkan','--disable-gpu-sandbox']});
const p=await b.newPage({viewport:{width:1920,height:1080}}); p.on('pageerror',e=>console.log('PAGEERR',e.message)); p.on('console',m=>{if(m.type()==='error')console.log('ERR',m.text().slice(0,300));});
await p.goto(process.env.GAME_URL || 'http://127.0.0.1:5183/',{waitUntil:'load'}); await p.waitForFunction(()=>window.__GAME_BOOTED__,null,{timeout:90000});
const out=await p.evaluate(async()=>{
  await window.__GAME__.newGame({name:'V',specialty:'Navigation',nation:'England',era:'1680',seed:42}); document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
  await window.__GAME__.step(1/60,120); const g=window.GOLDEN_AGE;
  g.world.time.hour=17.6; await new Promise(r=>setTimeout(r,3000));
  const info=await window.__GAME__.giInfo();
  await window.__GAME__.resetFrameStats(); await new Promise(r=>setTimeout(r,5000));
  const fps=await window.__GAME__.frameStats();
  return {info, fps, backend:g.renderer.backend};
});
import fs from 'node:fs'; fs.mkdirSync('docs/qa',{recursive:true}); fs.writeFileSync('docs/qa/volumetric.json', JSON.stringify(out,null,1));
console.log(JSON.stringify(out,null,1)); await p.screenshot({path:'/tmp/opencode/ga-shots/webgpu-volumetric.png'}); await b.close();
