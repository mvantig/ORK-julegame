import { describe, expect, it } from 'vitest';
// @ts-expect-error Vitest runs in Node, the browser project omits Node types
import { readFileSync } from 'node:fs';
import { clipSeconds } from '../src/audio/intro';
import { planVoice } from '../src/audio/voicePlan';
import { config } from '../src/config';
import { SLOTS } from '../src/erg/types';
import { GameMachine } from '../src/game/machine';
import { DEFAULT_BASELINE } from '../src/game/baseline';
import { createRound, OBJECTIVES } from '../src/game/rounds';
import { seededRng } from '../src/game/rng';
import { freezePlacePoints, activeFactor } from '../src/game/scoring';
import { simulateGame } from '../src/game/simulate';
import { t } from '../src/i18n';

describe('competition integrity', () => {
  for (const {id} of OBJECTIVES) it(id + ' gives zero points for no rowing', () => {
    const r = createRound(id);
    r.start({slots:[...SLOTS],groups:[[1,2,3,4],[5,6,7,8]],
      baselines:Object.fromEntries(SLOTS.map(i=>[i,DEFAULT_BASELINE])),
      tolerance:1,closeBand:1,durationS:r.durationS,timeScale:1,startMs:0,rng:seededRng(86),emit:()=>{}});
    for (let ms=0;ms<=r.durationS*1000;ms+=100) {r.onTick(ms); if (r.done?.()) break;}
    for (const result of Object.values(r.result().perSlot)) expect(result.points).toBe(0);
  });

  it('stopping after two strokes stops hold credit and misses the streak',()=>{
    const g=live();
    g.stroke({slot:1,t:4700,strokeCount:2,driveTimeS:1,recoveryTimeS:2,paceS500:130,powerW:150,instRate:g.intent().targetRate!});
    g.tick(45000);
    expect(g.history[0].result.perSlot[1].hit).toBe(false);
    expect(g.totals[1]).toBeLessThan(300);
    expect(activeFactor([2000,4700],0,45000)).toBeLessThan(.3);
  });
  it('credits eighth place and shares identical times',()=>{
    const scores=freezePlacePoints({1:1,2:1,3:2,4:3,5:4,6:5,7:6,8:7});
    expect(scores[1]).toEqual(scores[2]);
    expect(scores[8].points).toBe(400);
  });
});
function lobby(){
  const g=new GameMachine({settings:{order:'mine',myItems:['hitTheRate','blindRate'],warmup:false},rng:seededRng(4)});
  g.press('space');
  for(const s of [1,2,3] as const) g.setSlot(s,{mode:'bot',joined:true});
  for(const s of g.slots.slice(0,3)) s.joined=true;
  return g;
}
function live(){
  const g=lobby();
  g.startGame(); g.press('space'); g.press('skip');
  g.stroke({slot:1,t:g.now+2000,strokeCount:1,driveTimeS:1,recoveryTimeS:2,paceS500:130,powerW:150,instRate:g.intent().targetRate!});
  g.tick(g.now+3000);
  return g;
}
it('voiding leaves accumulated scores and streaks unchanged',()=>{
  const g=live();g.streaks[1]=3;g.totals[1]=888;g.press('skip');
  expect(g.history[0].voided).toBe(true);
  expect(g.totals[1]).toBe(888);expect(g.streaks[1]).toBe(3);
  expect(g.ranks()).toMatchObject({1:1,2:2,3:2});
});
it('replay returns to the same event, banking keeps the partial score',()=>{
  const g=live();g.press('pause');g.decide('replay');
  expect(g.phase).toBe('intro');expect(g.roundIndex).toBe(0);expect(g.history).toHaveLength(0);
  const h=live();h.press('pause');h.decide('bank');
  expect(h.totals[1]).toBeGreaterThan(0);expect(h.history[0].skipped).toBe(true);
});
it('restores a completed event once, only with the same connected crew',()=>{
  const g=live();g.tick(60000);
  const c=JSON.parse(JSON.stringify(g.checkpoint()));
  const h=lobby();h.setOnline(1,false);h.resume(c);expect(h.phase).toBe('lobby');
  h.setOnline(1,true);h.resume(c);expect(h.phase).toBe('intro');
  expect(h.totals).toEqual(g.totals);expect(h.round?.id).toBe('blindRate');
  expect(h.history).toHaveLength(1);expect(h.canResume(c)).toBe(false);
});
it('training reaches the same events with shorter breaks',()=>{
  const run=(training:boolean)=>simulateGame({bots:['steady','steady'],seed:5,settings:{training,order:'mine',myItems:['hitTheRate','freeze']}});
  const a=run(true), b=run(false);
  expect(a.elapsedMs).toBeLessThan(b.elapsedMs);
  expect(a.game.phase).toBe('podium');
});
for (const pack of ['santa','announcer']) it(pack+' introductions finish before the countdown',()=>{
  const root='src/assets/voice/'+pack+'/';
  const index=JSON.parse(readFileSync(root+'index.json','utf8'));
  const lines=OBJECTIVES.map(o=>createRound(o.id)).map(r=>r.name+'! '+r.rule);
  for (const line of [...lines,t.bonus.voice]) {
    let length=0;
    for (const p of planVoice(line,index)) {
      if(p.kind!=='clip') throw Error('Missing clip '+line);
      const b=readFileSync(root+p.file);
      const duration=Number(b.readBigUInt64LE(b.lastIndexOf('OggS')+6))/48000;
      length+=clipSeconds(pack,p.file,duration);
    }
    expect(length,line).toBeLessThan(config.timing.introS-config.timing.introVoiceS-.2);
  }
});

it('detects a silent PM5 and clears the warning when packets return',async()=>{
  const {ErgManager}=await import('../src/erg/manager');
  const game=new GameMachine();
  game.setSlot(1,{mode:'pm5'});
  const ergs=new ErgManager(game);
  ergs.sync();
  const pm=ergs.pm5(1)!;
  pm.status='connected';
  ergs.step(1000);ergs.step(6100);
  expect(game.online[1]).toBe(false);
  for(const listener of pm.rawListeners)listener({c:'status',hex:'00',t:6200});
  ergs.step(6300);
  expect(game.online[1]).toBe(true);
});

it('celebrates a run once and never counts strokes after the whistle',()=>{
  const g=live();
  for(const i of [2,3]) {
    g.tick(i*2500);
    g.stroke({slot:1,t:i*2500,strokeCount:i,driveTimeS:1,recoveryTimeS:2,paceS500:130,powerW:150,instRate:g.intent().targetRate!});
  }
  expect(g.drainEffects()).toContainEqual({kind:'sfx',name:'run3'});
  g.tick(61000);
  g.stroke({slot:1,t:62000,strokeCount:4,driveTimeS:1,recoveryTimeS:2,paceS500:130,powerW:150,instRate:22});
  expect(g.strokesTotal[1]).toBe(3);
});
