/** Small decorative boards for menus and the home page (kept apart so Home stays light). */
export const CELL_COLORS = ['#ffe9a8', '#c8ecc4', '#bfe0fb', '#fbcfe0', '#e2d3f7'];

/** Snakes & Ladders. */
export function SnakesMini({ size = 150 }: { size?: number }) {
  const cells = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) cells.push(<rect key={`${r}${c}`} x={c * 2} y={r * 2} width={2} height={2} fill={CELL_COLORS[(c + r * 2) % CELL_COLORS.length]} />);
  return (
    <svg className="ludo-mini snakes-mini" width={size} height={size} viewBox="0 0 10 10" aria-hidden="true">
      <clipPath id="snl-mini-clip">
        <rect width={10} height={10} rx={1} />
      </clipPath>
      <g clipPath="url(#snl-mini-clip)">
        {cells}
        <g stroke="#6d4320" strokeWidth={0.35} strokeLinecap="round">
          <line x1={1.6} y1={9} x2={4.4} y2={1.4} />
          <line x1={2.9} y1={9.4} x2={5.7} y2={1.8} />
        </g>
        <g stroke="#c58a4a" strokeWidth={0.28} strokeLinecap="round">
          {[0.15, 0.32, 0.49, 0.66, 0.83].map((f) => (
            <line key={f} x1={1.6 + 2.8 * f} y1={9 - 7.6 * f} x2={2.9 + 2.8 * f} y2={9.4 - 7.6 * f} />
          ))}
        </g>
        <path d="M8.3 1.6 C 5.8 2.6, 9.6 4.4, 7.2 5.6 S 8.6 8.2, 6.4 8.8" fill="none" stroke="#0007" strokeWidth={1} strokeLinecap="round" />
        <path d="M8.3 1.6 C 5.8 2.6, 9.6 4.4, 7.2 5.6 S 8.6 8.2, 6.4 8.8" fill="none" stroke="#2e7d32" strokeWidth={0.75} strokeLinecap="round" />
        <path d="M8.3 1.6 C 5.8 2.6, 9.6 4.4, 7.2 5.6 S 8.6 8.2, 6.4 8.8" fill="none" stroke="#a5d6a7" strokeWidth={0.25} strokeDasharray="0.3 0.5" strokeLinecap="round" />
        <ellipse cx={8.4} cy={1.5} rx={0.8} ry={0.6} fill="#2e7d32" stroke="#0007" strokeWidth={0.1} />
        <circle cx={8.2} cy={1.3} r={0.18} fill="#fff" />
        <circle cx={8.7} cy={1.3} r={0.18} fill="#fff" />
        <circle cx={8.2} cy={1.33} r={0.09} fill="#111" />
        <circle cx={8.7} cy={1.33} r={0.09} fill="#111" />
      </g>
    </svg>
  );
}

/** Carrom. */
export function CarromMini({ size = 150 }: { size?: number }) {
  return (
    <svg className="ludo-mini carrom-mini" width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <rect width={20} height={20} rx={1.6} fill="#6b3f1c" />
      <rect x={1.6} y={1.6} width={16.8} height={16.8} fill="#f3d6a0" />
      {[
        [2.5, 2.5],
        [17.5, 2.5],
        [2.5, 17.5],
        [17.5, 17.5],
      ].map(([x, y]) => (
        <circle key={`${x}${y}`} cx={x} cy={y} r={1.05} fill="#111" />
      ))}
      <circle cx={10} cy={10} r={3.4} fill="none" stroke="#3b230e" strokeWidth={0.12} />
      <g>
        <circle cx={10} cy={10} r={0.75} fill="#d32f2f" />
        {[0, 1, 2, 3, 4, 5].map((i) => {
          const a = (i * Math.PI) / 3;
          return <circle key={i} cx={10 + Math.cos(a) * 1.5} cy={10 + Math.sin(a) * 1.5} r={0.72} fill={i % 2 ? '#2b2b2b' : '#f7ecd6'} stroke="#0004" strokeWidth={0.08} />;
        })}
      </g>
      <line x1={5} y1={15.6} x2={15} y2={15.6} stroke="#3b230e" strokeWidth={0.12} />
      <circle cx={8.5} cy={15.6} r={1} fill="#4b3fd0" stroke="#fff" strokeWidth={0.15} />
    </svg>
  );
}
