// Confetti burst for the podium (canvas, stops by itself after a few seconds).
import { useEffect, useRef } from 'react';

const COLOURS = ['#c8102e', '#e8b923', '#1f6f4a', '#ffffff', '#6fd0ff'];

export function Confetti() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const g = c.getContext('2d')!;
    const w = (c.width = window.innerWidth);
    const h = (c.height = window.innerHeight);
    const bits = Array.from({ length: 220 }, () => ({
      x: w / 2 + (Math.random() - 0.5) * w * 0.3, y: h * 0.35,
      vx: (Math.random() - 0.5) * 22, vy: -Math.random() * 22 - 4,
      s: 6 + Math.random() * 8, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
      col: COLOURS[Math.floor(Math.random() * COLOURS.length)],
    }));
    let raf = 0;
    const start = performance.now();
    const draw = (now: number) => {
      g.clearRect(0, 0, w, h);
      for (const b of bits) {
        b.vy += 0.45; b.vx *= 0.99; b.x += b.vx; b.y += b.vy; b.rot += b.vr;
        g.save();
        g.translate(b.x, b.y);
        g.rotate(b.rot);
        g.fillStyle = b.col;
        g.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2);
        g.restore();
      }
      if (now - start < 6000) raf = requestAnimationFrame(draw);
      else g.clearRect(0, 0, w, h);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="confetti" />;
}
