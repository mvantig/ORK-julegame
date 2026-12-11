// Run against a local dev server so we can drive the same game clock as the coach.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const server = await createServer({server:{open:false,host:'127.0.0.1',port:5297}});
await server.listen();
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
const errors = [];
const output = 'screen-checks';
await mkdir(output,{recursive:true});
try {
  for (const n of [4,8,1,2,3,5,6,7]) {
    const page=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:'reduce'});
    page.on('pageerror', e=>errors.push(String(e)));
    const capture=async name=>{
      await page.waitForTimeout(150);
      const clipped=await page.evaluate(()=>[...document.querySelectorAll('.screen,.lane,.rows,.lobby-foot,.podium,.tuner,.award,.lane-group')].filter(el=>{
        const r=el.getBoundingClientRect();
        return r.top < -2 || r.bottom > innerHeight+2 || r.left < -2 || r.right>innerWidth+2 ||
          (el.matches('.lane,.screen') && el.scrollHeight>el.clientHeight+4);
      }).map(el=>[el.className,el.scrollHeight-el.clientHeight]));
      if(clipped.length) errors.push([n,name,clipped]);
      if(n===4 || n===8) await page.screenshot({path:output+'/'+n+'-'+name+'.png'});
    };
    await page.goto(server.resolvedUrls.local[0]+'?sim='+Array.from({length:n},(_,i)=>i+1).join(','));
    await page.waitForFunction(()=>!!window.__game);
    await capture('title');
    await page.keyboard.press('Space');
    await page.evaluate(()=>{
      const g=window.__game;
      for(const s of g.slots) if(s.mode==='bot') s.joined=true;
      g.slots[0].names='Long Example Name';
      g.updateSettings({order:'mine',myItems:['hitTheRate','reindeerDerby','cookieDash','snowballThrow','tugOfWar','microMayhem','pairRate'],warmup:false,voiceOn:false,musicOn:false});
    });
    await capture('lobby');
    await page.keyboard.press('Space');
    await capture('settings');
    await page.keyboard.press('Space');
    for(let i=0;i<7;i++) {
      await page.waitForFunction(()=>window.__game.phase==='intro');
      await page.keyboard.press('Space');
      await page.keyboard.press('s');
      await page.waitForFunction(()=>window.__game.phase==='live');
      await capture('live-'+i);
      await page.evaluate(()=>{
        const g=window.__game;
        // Advance to the whistle. Exercise ordinary results, then a high-scoring tied final.
        g.phaseStartMs-=g.roundDurationS*1000;
        g.tick(performance.now());
        if(g.isLastObjective) {
          const h=g.history.at(-1);
          for(const s of g.activeSlots) {
            g.totals[s]=3000;h.result.perSlot[s].points=2000-100*s;
            h.streakBonus[s]=300;
          }
        }
      });
      await capture('result-'+i);
      await page.keyboard.press('Space');
      if(await page.evaluate(()=>window.__game.phase==='leaderboard')) {
        await capture('board-'+i);
        await page.keyboard.press('Space');
      }
    }
    await page.waitForFunction(()=>window.__game.phase==='podium');
    await capture('crew-highlights');
    await page.keyboard.press('Space');
    await capture('podium');
    if(n===8){
      const download=page.waitForEvent('download');
      await page.getByRole('button',{name:'Crew picture'}).click();
      await (await download).saveAs(output+'/crew.png');
    }
    await page.close();
    console.log(n,'lanes checked',JSON.stringify(errors.filter(e=>e[0]===n)).slice(0,800));
  }
  assert.deepEqual(errors,[]);
} finally {await browser.close(); await server.close();}
