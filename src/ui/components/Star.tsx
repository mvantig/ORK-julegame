// The ORK star, used as the "Christmas tree star" on the title and podium.
// Drawn in SVG so it is sharp at any size and needs no file.
export function Star({ className }: { className?: string }) {
  // 8-point star: long points alternate with short ones.
  const pts: string[] = [];
  for (let i = 0; i < 16; i++) {
    const a = (Math.PI / 8) * i - Math.PI / 2;
    const r = i % 2 === 0 ? (i % 4 === 0 ? 50 : 38) : 16;
    pts.push(`${50 + r * Math.cos(a)},${50 + r * Math.sin(a)}`);
  }
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden>
      <defs>
        <radialGradient id="sg" cx="50%" cy="45%" r="60%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="35%" stopColor="#6f8fe0" />
          <stop offset="100%" stopColor="#2a4b9b" />
        </radialGradient>
      </defs>
      <polygon points={pts.join(' ')} fill="url(#sg)" stroke="#e8b923" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}
