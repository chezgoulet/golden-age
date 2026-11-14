import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome`, args:['--no-sandbox','--use-gl=angle','--use-angle=vulkan','--enable-features=Vulkan'] });
const page = await browser.newPage({ viewport:{width:1000,height:700} });
const errors=[]; page.on('pageerror', e=>errors.push(e.message)); page.on('console', m=>{if(m.type()==='error') errors.push(m.text().slice(0,200));});
await page.goto('http://127.0.0.1:5173/', { waitUntil:'networkidle' });
await page.waitForTimeout(900);
await page.evaluate(()=>window.__ga.startCareer({name:'Tour',specialty:'Navigation',nation:'England',eraId:'1680'}));
await page.waitForTimeout(1500);
const result = await page.evaluate(async ()=>{
  const g=window.GOLDEN_AGE; const ids=Object.keys(g.world.ports); const report=[];
  for (const id of ids) {
    const p=g.world.ports[id];
    g.enterPort(id,{ignoreStealth:true});
    await new Promise(r=>setTimeout(r,60));
    const types=g.portScene.townData?.interactables.map(i=>i.type)||[];
    report.push({id,type:p.type,nation:p.nation,interactables:types.length,dock:types.includes('dock'),mode:g.mode});
    g.leavePort();
    await new Promise(r=>setTimeout(r,20));
  }
  return report;
});
const bad = result.filter(r=>!r.dock || r.interactables < 2);
console.log('ports', result.length, 'bad', bad.length, bad.slice(0,10));
console.log('errors', errors.length, errors.slice(0,5));
await browser.close();
if(errors.length||bad.length) process.exit(1);
