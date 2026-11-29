/**
 * The home page's picture: a table on fire with the pot stacked on it, chips and cards in the
 * air, smoke rolling in. Drawn here, so it costs a few kilobytes and works offline. Decorative.
 */
import { SHAPE } from './cards/suits';

const CREAM = '#f4f1e8';
const BRASS = '#d8b45f';
const CORAL = '#f08a7c';
const RED = '#c8102e';
const BLUE = '#3a6fe0';
const INK = '#17171a';

/** A chip seen at an angle: `tilt` turns it, `flat` squashes it. */
function Chip(p: { x: number; y: number; r: number; fill: string; tilt?: number; flat?: number }) {
  const { x, y, r, fill, tilt = 0, flat = 0.7 } = p;
  return (
    <g transform={`translate(${x} ${y}) rotate(${tilt}) scale(1 ${flat})`}>
      <circle cy={r * 0.28} r={r} fill="#07140f" />
      <circle r={r} fill={fill} />
      <circle
        r={r * 0.82}
        fill="none"
        stroke={CREAM}
        strokeWidth={r * 0.32}
        strokeDasharray={`${r * 0.38} ${r * 0.48}`}
      />
      <circle r={r * 0.48} fill={fill} stroke={CREAM} strokeOpacity=".6" strokeWidth={r * 0.07} />
    </g>
  );
}

function Stack({ x, y, count, fill }: { x: number; y: number; count: number; fill: string }) {
  return (
    <g>
      {Array.from({ length: count }, (_, i) => (
        <Chip key={i} x={x + (i % 3) - 1} y={y - i * 6} r={17} fill={fill} flat={0.42} />
      ))}
    </g>
  );
}

function Card(p: { x: number; y: number; turn: number; suit: 's' | 'h' | 'd' | 'c' }) {
  const colour = p.suit === 'h' ? RED : p.suit === 'd' ? '#1257c9' : INK;
  return (
    <g transform={`translate(${p.x} ${p.y}) rotate(${p.turn})`}>
      <rect x="-13" y="-18" width="26" height="36" rx="4" fill={CREAM} />
      <path transform="translate(-8.4 -8.4) scale(.7)" d={SHAPE[p.suit]} fill={colour} />
    </g>
  );
}

/**
 * Puffs of smoke as [x, y, radius]. Each bank shares one gradient, so its circles read as a
 * single billowing shape; the near bank sits over the far one.
 */
type Puff = readonly [number, number, number];
const FAR: readonly Puff[] = [
  [-4, 172, 30],
  [24, 168, 18],
  [30, 196, 30],
  [54, 222, 24],
  [8, 222, 48],
  [78, 248, 22],
  [404, 156, 32],
  [374, 160, 17],
  [370, 190, 30],
  [348, 218, 23],
  [394, 214, 50],
  [322, 246, 22],
];
const NEAR: readonly Puff[] = [
  [-10, 262, 52],
  [34, 252, 27],
  [58, 274, 31],
  [92, 292, 30],
  [28, 300, 48],
  [128, 304, 26],
  [410, 250, 52],
  [368, 246, 27],
  [342, 268, 32],
  [310, 290, 30],
  [372, 298, 48],
  [274, 302, 27],
  [164, 322, 34],
  [204, 318, 28],
  [240, 322, 36],
];

function Smoke({ puffs, fill }: { puffs: readonly Puff[]; fill: string }) {
  return (
    <g fill={fill}>
      {puffs.map(([x, y, r]) => (
        <circle key={`${x},${y}`} cx={x} cy={y} r={r} />
      ))}
    </g>
  );
}

/** Gentle bobbing, each piece out of step with the others. */
const float = (seconds: number) => ({
  animation: `felt-float ${seconds}s ease-in-out ${-seconds / 3}s infinite alternate`,
});

export function HeroArt({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`pointer-events-none relative ${className}`}>
      <svg
        viewBox="0 0 400 320"
        focusable="false"
        className="block h-auto w-full [mask-image:linear-gradient(black_78%,transparent)]"
      >
        <defs>
          <linearGradient id="hero-flame" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={CORAL} />
            <stop offset=".75" stopColor="#c4553f" />
            <stop offset="1" stopColor="#7d2f2a" />
          </linearGradient>
          <linearGradient id="hero-core" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f6d98c" />
            <stop offset="1" stopColor={CORAL} />
          </linearGradient>
          <radialGradient id="hero-felt" cx=".5" cy=".4" r=".65">
            <stop offset="0" stopColor="#23865f" />
            <stop offset="1" stopColor="#0b3d2e" />
          </radialGradient>
          {/* In picture units, not per circle: one light falls on the whole bank. */}
          <linearGradient
            id="hero-far"
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1="145"
            x2="0"
            y2="270"
          >
            <stop offset="0" stopColor="#2f8f84" />
            <stop offset="1" stopColor="#0b3438" />
          </linearGradient>
          <linearGradient
            id="hero-near"
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1="215"
            x2="0"
            y2="320"
          >
            <stop offset="0" stopColor="#1d6a66" />
            <stop offset="1" stopColor="#04191a" />
          </linearGradient>
          <radialGradient id="hero-glow">
            <stop offset="0" stopColor={CORAL} stopOpacity=".5" />
            <stop offset="1" stopColor={CORAL} stopOpacity="0" />
          </radialGradient>
        </defs>

        <ellipse cx="200" cy="180" rx="190" ry="130" fill="url(#hero-glow)" />
        <path
          fill="url(#hero-flame)"
          d="M40 250C20 205 34 168 62 140c-4 26 6 38 18 44-10-44 14-70 40-88-12 32 2 52 20 66-8-52 26-92 66-134-14 48 8 70 26 96 6-22 18-34 34-44-12 30-2 50 12 66 6-34 30-52 52-66-16 36-4 58 6 80 8-14 18-20 30-24-14 32 14 62-6 114Z"
        />
        <path
          fill="url(#hero-core)"
          d="M88 240c-14-30-6-52 14-68-2 20 8 30 18 34-6-34 12-54 32-68-6 28 6 44 20 54-2-36 14-60 34-82-6 34 12 52 24 72 6-16 14-26 28-34-8 28 4 44 14 58 6-18 18-28 34-36-12 30 14 44-4 70Z"
        />

        {/* The table: its side, the rail, the felt and the betting line. */}
        <ellipse cx="200" cy="248" rx="168" ry="60" fill="#190b09" />
        <ellipse cx="200" cy="234" rx="168" ry="60" fill="#3a1b16" />
        <ellipse
          cx="200"
          cy="234"
          rx="160"
          ry="55"
          fill="none"
          stroke={BRASS}
          strokeWidth="2.500"
        />
        <ellipse cx="200" cy="233" rx="146" ry="47" fill="url(#hero-felt)" />
        <ellipse
          cx="200"
          cy="233"
          rx="112"
          ry="33"
          fill="none"
          stroke={BRASS}
          strokeOpacity=".55"
          strokeDasharray="3 5"
        />

        <Stack x={156} y={233} count={5} fill="#7d2f2a" />
        <Stack x={244} y={231} count={7} fill={BLUE} />
        <Stack x={200} y={228} count={13} fill={INK} />
        <Stack x={222} y={250} count={4} fill={BRASS} />
        <Stack x={177} y={252} count={2} fill="#1b6a50" />
        <Card x={124} y={246} turn={-22} suit="s" />
        <Card x={278} y={246} turn={18} suit="h" />

        <g style={float(5)}>
          <Chip x={70} y={116} r={22} fill={INK} tilt={-28} />
          <Chip x={322} y={66} r={19} fill={BLUE} tilt={24} flat={0.55} />
        </g>
        <g style={float(6.5)}>
          <Chip x={112} y={64} r={12} fill="#1b6a50" tilt={18} flat={0.8} />
          <Chip x={342} y={150} r={22} fill="#7d2f2a" tilt={-14} />
          <Card x={278} y={108} turn={26} suit="d" />
        </g>
        <g style={float(4.2)}>
          <Card x={108} y={150} turn={-30} suit="c" />
          <Chip x={52} y={188} r={15} fill={BRASS} tilt={34} flat={0.5} />
          <Chip x={296} y={176} r={11} fill={INK} tilt={-36} />
        </g>

        <Smoke puffs={FAR} fill="url(#hero-far)" />
        <Smoke puffs={NEAR} fill="url(#hero-near)" />
      </svg>
      <span className="grain absolute inset-0 opacity-60 mix-blend-overlay [mask-image:radial-gradient(closest-side,black_55%,transparent)]" />
    </div>
  );
}
