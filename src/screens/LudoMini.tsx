import { HOME_PATHS, LUDO_COLORS, YARD_ORIGIN, yardSpot } from '../game/ludo';

/** A small decorative board for the menu and the home page. */
export function MiniBoard({ size = 150 }: { size?: number }) {
  return (
    <svg className="ludo-mini" width={size} height={size} viewBox="0 0 15 15" aria-hidden="true">
      <rect width={15} height={15} rx={1} fill="#fffdf5" />
      {YARD_ORIGIN.map(([x, y], c) => (
        <g key={c}>
          <rect x={x} y={y} width={6} height={6} rx={0.6} fill={LUDO_COLORS[c].hex} />
          <rect x={x + 1} y={y + 1} width={4} height={4} rx={0.6} fill="#fff" />
          {[0, 1, 2, 3].map((i) => {
            const [sx, sy] = yardSpot(c, i);
            return <circle key={i} cx={sx} cy={sy} r={0.6} fill={LUDO_COLORS[c].hex} />;
          })}
        </g>
      ))}
      {HOME_PATHS.map((path, c) => path.map(([x, y], i) => <rect key={`${c}-${i}`} x={x + 0.08} y={y + 0.08} width={0.84} height={0.84} fill={LUDO_COLORS[c].hex} />))}
      <polygon points="6,6 6,9 7.5,7.5" fill={LUDO_COLORS[0].hex} />
      <polygon points="6,6 9,6 7.5,7.5" fill={LUDO_COLORS[1].hex} />
      <polygon points="9,6 9,9 7.5,7.5" fill={LUDO_COLORS[2].hex} />
      <polygon points="6,9 9,9 7.5,7.5" fill={LUDO_COLORS[3].hex} />
    </svg>
  );
}
