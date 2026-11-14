import { chromium } from 'playwright-core';
const b=await chromium.launch({executablePath:process.env.HOME+'/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',headless:true,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const p=await b.newPage(); p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto('http://127.0.0.1:5183/',{waitUntil:'load'}); await p.waitForFunction(()=>window.__GAME_BOOTED__,null,{timeout:90000});
const out=await p.evaluate(async()=>{
  const G=window.__GAME__, g=G.game; await G.newGame({name:'C',specialty:'Navigation',nation:'England',era:'1680',seed:2}); document.querySelector('#dialogue [data-action="dialogue-choice"]')?.click();
  const w=g.world; w.quests.maps.push({treasureId:'treasure_1',clue:'x',nearPort:'tortuga'});
  G.startTreasure('treasure_1'); g.dig.strike(0.9); g.dig.strike(0.9); await G.step(1/30,4); await new Promise(r=>setTimeout(r,1600));
  const afterTreasure={mode:g.mode, claimed:g._treasureClaimed, dig:!!g.dig};
  w.cityState.xibalba.discovered=true;
  g.startCity('xibalba');
  return {afterTreasure, mode:g.mode, run:!!g.cityRun, discovered:w.cityState.xibalba.discovered, err:g.lastLoadError};
});
console.log(JSON.stringify(out,null,1)); await b.close();
