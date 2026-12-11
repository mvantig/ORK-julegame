// The champion picture: a 1920x1080 PNG of the podium (names, characters, points, titles, club and
// date) to post on the club's social media. Drawn on a canvas in the browser, nothing leaves the laptop.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { GameMachine } from '../game/machine';
import { t } from '../i18n';
import { Avatar } from './components/Avatar';

const W = 1920;
const H = 1080;

function cssVar(name: string, fallback: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function loadAvatar(id: string): Promise<HTMLImageElement> {
  const svg = renderToStaticMarkup(createElement(Avatar, { id }));
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

function star(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.42 : r;
    c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  c.closePath();
  c.fill();
}

/** Draws the picture and returns it as a PNG blob. */
export async function championCard(game: GameMachine): Promise<Blob> {
  await document.fonts?.ready;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d')!;
  const gold = cssVar('--gold', '#e8b923');
  const red = cssVar('--red', '#c8102e');

  // Night sky with snow.
  const sky = c.createRadialGradient(W / 2, 0, 50, W / 2, 0, H * 1.2);
  sky.addColorStop(0, '#2a4b9b');
  sky.addColorStop(0.55, '#14244d');
  sky.addColorStop(1, '#0b1633');
  c.fillStyle = sky;
  c.fillRect(0, 0, W, H);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  c.fillStyle = 'rgba(255,255,255,0.8)';
  for (let i = 0; i < 160; i++) {
    c.beginPath();
    c.arc(rnd() * W, rnd() * H, 1 + rnd() * 3, 0, Math.PI * 2);
    c.fill();
  }

  // Title.
  c.shadowColor = 'rgba(232,185,35,0.8)';
  c.shadowBlur = 40;
  c.fillStyle = gold;
  star(c, W / 2, 95, 55);
  c.shadowBlur = 0;
  c.textAlign = 'center';
  c.font = '900 110px Rubik, sans-serif';
  c.fillStyle = red;
  c.fillText(`${t.appName}: ${t.edition}`, W / 2, 268);
  c.fillStyle = '#f7f9ff';
  c.fillText(`${t.appName}: ${t.edition}`, W / 2, 260);
  const date = new Date(game.gameDate || Date.now()).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  c.font = '700 44px Rubik, sans-serif';
  c.fillStyle = gold;
  c.fillText(`${t.champion.heading} · ${t.club} · ${date}`, W / 2, 330);

  // Podium: 2nd, 1st, 3rd.
  const order = game.ranksEntries();
  const ranks = game.ranks();
  const places = [
    { place: 2, slot: order[1], x: W / 2 - 440, h: 210 },
    { place: 1, slot: order[0], x: W / 2, h: 280 },
    { place: 3, slot: order[2], x: W / 2 + 440, h: 150 },
  ].filter((p) => p.slot !== undefined).map(p => ({...p, place:ranks[p.slot], h:[0,280,210,150][ranks[p.slot]]}));
  const base = 1000;
  const bw = 380;
  for (const p of places) {
    const info = game.slotInfo(p.slot);
    const col = cssVar(`--s${p.slot}`, '#ffffff');
    const top = base - p.h;
    c.fillStyle = col;
    c.beginPath();
    c.roundRect(p.x - bw / 2, top, bw, p.h, [24, 24, 0, 0]);
    c.fill();
    c.fillStyle = '#0b1633';
    c.font = '900 110px Rubik, sans-serif';
    c.fillText(String(p.place), p.x, top + 115);
    c.font = '800 40px Rubik, sans-serif';
    if (p.h > 160) c.fillText(`${game.totals[p.slot] ?? 0} ${t.podium.pts}`, p.x, top + 170);
    try {
      const img = await loadAvatar(info.avatar);
      const size = p.place === 1 ? 200 : 170;
      c.drawImage(img, p.x - size / 2, top - 150 - size, size, size);
    } catch { /* no picture for this character: the name still shows */ }
    c.fillStyle = '#f7f9ff';
    c.font = `800 ${p.place === 1 ? 54 : 44}px Rubik, sans-serif`;
    c.fillText(info.names, p.x, top - 92, bw + 60);
    c.fillStyle = gold;
    c.font = '700 32px Rubik, sans-serif';
    c.fillText(t.titles[game.titles[p.slot]] ?? '', p.x, top - 48, bw + 60);
    if (p.h <= 160) {
      c.fillStyle = '#f7f9ff';
      c.font = '800 34px Rubik, sans-serif';
      c.fillText(`${game.totals[p.slot] ?? 0} ${t.podium.pts}`, p.x, top - 12);
    }
  }

  // Everyone else, in one line under the podium.
  const rest = order.slice(3).map((s, i) => `${ranks[s]}. ${game.slotInfo(s).names} ${game.totals[s] ?? 0}`);
  c.fillStyle = 'rgba(247,249,255,0.85)';
  c.font = '700 32px Rubik, sans-serif';
  c.fillText(rest.length ? rest.join('   ·   ') : t.champion.footer, W / 2, 1052, W - 120);

  return new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error('no image'))), 'image/png'));
}

export function championFileName(game: GameMachine) {
  return `erg-party-champions-${(game.gameDate || new Date().toISOString()).slice(0, 10)}.png`;
}

/** All lanes get the same space on this local, shareable 16:9 team photo. */
export async function crewCard(game: GameMachine): Promise<Blob> {
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d')!;
  const bg = c.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#174775');
  bg.addColorStop(.55, '#081d40');
  bg.addColorStop(1, '#1a4560');
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);
  c.textAlign = 'center';
  function line(text: string, x: number, y: number, size: number, width: number, colour = '#fff') {
    c.fillStyle = colour;
    c.font = '800 ' + size + 'px Rubik, sans-serif';
    c.fillText(text,x,y,width);
  }
  const slots = game.activeSlots;
  const ranks = game.ranks();
  const date = new Date(game.gameDate).toLocaleDateString('en-GB',{dateStyle:'long'});
  line(t.club.toUpperCase() + '   /   ' + date,960,72,38,1700,'#9cfff3');
  line('Erg Party  ·  Jule Edition',960,166,88,1700);
  const images = await Promise.all(slots.map(s => loadAvatar(game.slotInfo(s).avatar).catch(() => null)));
  const cols = Math.ceil(slots.length / (slots.length > 4 ? 2 : 1));
  slots.forEach((slot,i) => {
    const row = Math.floor(i / cols);
    const count = Math.min(cols, slots.length-row*cols);
    const x = 960 + (i%cols - (count-1)/2)*450;
    const y = (slots.length > 4 ? 215 : 384) + row*355;
    c.fillStyle = '#061934cc';
    c.beginPath(); c.roundRect(x-211,y,422,335,36); c.fill();
    const colour = cssVar('--s'+slot,'#ffcf54');
    if (images[i]) c.drawImage(images[i]!,x-75,y+15,150,150);
    line(game.slotInfo(slot).names,x,y+207,44,390);
    line(t.titles[game.titles[slot]] ?? '',x,y+257,32,390,colour);
    line('#'+ranks[slot]+'   ·   '+game.totals[slot]+' pts',x,y+304,32,390);
  });
  const strokes = Object.values(game.strokesTotal).reduce((a,b)=>a+b,0);
  line(strokes+' strokes    /    '+game.bestSync+' consecutive synchronised catches    /    '+game.cupsFilled+' team cups',960,1012,40,1770,'#ffcf54');
  return new Promise((resolve,reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('No image')), 'image/png'));
}
