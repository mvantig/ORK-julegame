import { memo } from 'react';

// Fixed geometry keeps the shoreline and reflections still between game ticks.
export const Fjord = memo(function Fjord() {
  return <svg className="fjord" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden>
    <defs>
      <linearGradient id="night" x2="0" y2="1">
        <stop stopColor="#030f2d"/><stop offset=".46" stopColor="#12437a"/><stop offset=".73" stopColor="#829cd4"/><stop offset="1" stopColor="#162755"/>
      </linearGradient>
      <linearGradient id="sea" x2="0" y2="1">
        <stop stopColor="#46659a"/><stop offset="1" stopColor="#071736"/>
      </linearGradient>
      <linearGradient id="northern" x2="0" y2="1">
        <stop stopColor="#30cecf" stopOpacity="0"/><stop offset=".75" stopColor="#41ffdc" stopOpacity=".25"/><stop offset="1" stopColor="#6affc0" stopOpacity=".8"/>
      </linearGradient>
      <filter id="mist"><feGaussianBlur stdDeviation="16"/></filter>
      <g id="spruce">
        <path fill="#061831" d="M0 0L-17 52H-10L-28 85H-18L-40 127H40L18 85H28L10 52H17Z"/>
        <path fill="#b7dcf7" d="M0 0L-16 50L0 31L15 46ZM-8 54L-27 85L-5 71L18 77ZM-14 88L-38 124L-9 105L15 111Z"/>
      </g>
      <g id="house">
        <path fill="#9c2342" d="M0 0L101 -76L202 0V99H0Z"/>
        <path fill="#5c1531" d="M202 0H322V99H202Z"/>
        <path fill="#bfdcf6" d="M101 -76H236L334 4H198Z"/>
        <path fill="none" stroke="#fff" strokeWidth="11" strokeLinejoin="round" d="M-10 6L101 -79L211 6H335"/>
        <path stroke="#ffc15a" strokeWidth="6" strokeDasharray="3 10" d="M-10 14L101 -71L211 14H329"/>
        <text x="101" y="-5" textAnchor="middle" fontSize="30" fill="white" fontWeight="900">ORK</text>
        {[14,76,138,216,274].map(x => <g key={x}>
          <rect x={x} y="21" width="46" height="76" rx="2" fill="#351737" stroke="#efaf85" strokeWidth="3"/>
          <rect x={x+5} y="28" width="36" height="27" fill="#ffd481"/>
          <path stroke="#77363d" strokeWidth="3" d={`M${x+23} 28v27M${x+4} 41h38`}/>
        </g>)}
      </g>
    </defs>
    <rect width="1600" height="900" fill="url(#night)"/>
    <g className="aurora" filter="url(#mist)">
      <path fill="url(#northern)" d="M-100 0H1730V300C1220 -100 970 380 600 266Q260 110 -100 426Z"/>
      <path fill="url(#northern)" d="M-100 0H1730V420Q1440 72 985 306T-100 230Z"/>
    </g>
    <circle cx="1325" cy="190" r="75" fill="#c5e7ff" filter="url(#mist)" opacity=".38"/>
    <circle cx="1325" cy="190" r="54" fill="#fff6d9"/>
    <path fill="#6684bc" d="M0 400L211 310 526 513 705 434 950 525 1326 348 1600 460V690H0Z"/>
    <path fill="#bad6fa" d="M0 400L211 310 389 427 244 371 263 402 177 357ZM950 525L1326 348 1600 460 1350 394 1260 436 1294 392Z"/>
    <path fill="#223e70" d="M0 401Q375 461 668 601L1090 548 1600 379V690H0Z"/>
    {Array.from({length:120},(_,i) => <use key={i} href="#spruce" transform={`translate(${i*14} ${590-Math.abs(i-58)*2-i*17%32}) scale(.42 .94)`}/>)}
    <rect y="649" width="1600" height="251" fill="url(#sea)"/>
    {Array.from({length:85},(_,i) => <path key={i} d={`M${i*373%1600} ${654+i*43%243}h${12+i*71%99}`} stroke="#cbebff" opacity=".24" strokeWidth="3"/>)}
    <use href="#house" transform="translate(115 551)"/>
    <use href="#house" transform="translate(115 759) scale(1 -.98)" opacity=".18"/>
    <path stroke="#e4f3ff" strokeWidth="14" d="M0 654H493"/>
    {[0,1].map(side => <g key={side} transform={side ? 'translate(1600 0) scale(-1 1)' : ''}>
      <path d="M0 708Q223 790 540 876L650 900H0Z" fill="#94bce8"/>
      <path d="M0 742Q233 827 470 900H0Z" fill="#e2f2ff"/>
      {[0,1,2,3,4].map(i => <use key={i} href="#spruce" transform={`translate(${i*66} ${420+i*90}) scale(${3-i*.56})`}/>)}
    </g>)}
  </svg>;
});
