import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome`, args:['--no-sandbox','--use-gl=angle','--use-angle=vulkan','--enable-features=Vulkan'] });
const page = await browser.newPage({ viewport:{width:900,height:600} });
page.on('pageerror', e=>console.log('PAGEERROR',e.message));
await page.goto('http://127.0.0.1:5173/',{waitUntil:'networkidle'});
await page.waitForTimeout(900);
await page.evaluate(()=>window.__ga.startCareer({name:'T',specialty:'Gunnery',nation:'England',eraId:'1680'}));
await page.waitForTimeout(1500);
console.log(await page.evaluate(()=>{const g=window.GOLDEN_AGE; const s=g.sim.spawnShip('pirate',{x:g.playerShip.x+0.08,z:g.playerShip.z,shipId:'brig',nation:'Pirate'}); s.state='hunt'; s.speed=0; g.naval.target=s; g.windowHits=0; const orig=g.naval.shipHit.bind(g.naval); g.naval.shipHit=(sh,p)=>{g.windowHits++; return orig(sh,p);}; g.playerShip.reload.port=0; g.playerShip.reload.starboard=0; const ok=g.naval.fireBroadside(); g.testShip=s; return {ok,hull:s.hull,proj:g.seascape.projectiles.length, target:g.naval.target?.id, p0:g.seascape.projectiles[0]?{x:g.seascape.projectiles[0].mesh.position.x,y:g.seascape.projectiles[0].mesh.position.y,z:g.seascape.projectiles[0].mesh.position.z,target:g.seascape.projectiles[0].target,vy:g.seascape.projectiles[0].vy}:null};}));
for(let i=0;i<6;i++){ await page.waitForTimeout(500); console.log(await page.evaluate(()=>{const g=window.GOLDEN_AGE; const s=g.testShip; const p=g.seascape.projectiles.map(p=>({x:+p.mesh.position.x.toFixed(1),y:+p.mesh.position.y.toFixed(1),z:+p.mesh.position.z.toFixed(1),dead:!!p.dead,t:p.target})); return {t:performance.now()|0,proj:p,hull:s.hull,hits:g.windowHits,alive:s.alive,dist:+Math.hypot(s.x-g.playerShip.x,s.z-g.playerShip.z).toFixed(3)};})); }
await browser.close();
