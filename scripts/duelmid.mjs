import { chromium } from 'playwright-core';
const b=await chromium.launch({executablePath:process.env.HOME+'/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',headless:true,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const p=await b.newPage(); p.on('console',m=>{if(m.type()==='error')console.log('ERR',m.text().slice(0,500));}); p.on('pageerror',e=>console.log('PAGEERR',e.message));
await p.goto('http://127.0.0.1:5183/',{waitUntil:'load'}); await p.waitForFunction(()=>window.__GAME_BOOTED__,null,{timeout:90000});
const out=await p.evaluate(async()=>{
  await window.__GAME__.newGame({name:'D',specialty:'Navigation',nation:'England',era:'1680',seed:1}); document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
  await window.__GAME__.startDuel({enemySkill:2,enemyHp:300}); const g=window.__GAME__.game;
  g.duel.player.hp=63; g.duel.enemy.hp=211;
  await window.__GAME__.save('dm');
  const raw=await window.__GAME__.loadRaw('dm');
  const loaded=await window.__GAME__.load('dm');
  return {raw, loadedMode: loaded.mode, gameMode: g.mode, err: await window.__GAME__.lastLoadError(), hasDuel: !!g.duel};
});
console.log(JSON.stringify(out,null,1)); await b.close();
