// Falling snow on a canvas. About 120 flakes, very light on the CPU.
import { useEffect, useRef } from 'react';

export function Snow({ count = 120 }: { count?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = ref.current!;
    const g = c.getContext('2d')!;
    let w = 0, h = 0, raf = 0;
    const resize = () => {
      w = c.width = window.innerWidth;
      h = c.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);
    const flakes = Array.from({ length: count }, () => ({
      x: Math.random() * w, y: Math.random() * h, r: 1 + Math.random() * 3,
      vy: 0.3 + Math.random() * 1, vx: Math.random() * 0.6 - 0.3, ph: Math.random() * 6.28,
    }));
    let last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(50, now - last) / 16;
      last = now;
      g.clearRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,0.8)';
      g.beginPath();
      for (const f of flakes) {
        f.ph += 0.01 * dt;
        f.y += f.vy * dt;
        f.x += (f.vx + Math.sin(f.ph) * 0.3) * dt;
        if (f.y > h + 5) { f.y = -5; f.x = Math.random() * w; }
        if (f.x > w + 5) f.x = -5;
        if (f.x < -5) f.x = w + 5;
        g.moveTo(f.x + f.r, f.y);
        g.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      }
      g.fill();
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [count]);
  return <canvas ref={ref} className="snow" />;
}
