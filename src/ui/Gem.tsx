export function Gem({ n, big }: { n: number | string; big?: boolean }) {
  return (
    <span className={`gem-amount ${big ? 'big' : ''}`}>
      <span className="gem-icon" aria-hidden>
        💎
      </span>
      {typeof n === 'number' ? n.toLocaleString() : n}
    </span>
  );
}
