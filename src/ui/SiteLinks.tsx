import { SITE_LINKS } from '../site/links';

/** Links to the public Prices / Contact / Terms / Refunds / Privacy pages. */
export function SiteLinks({ className = '' }: { className?: string }) {
  return (
    <nav className={`site-links ${className}`} aria-label="PlayForge information">
      {SITE_LINKS.map((l) => (
        <a key={l.slug} href={`/${l.slug}`}>
          {l.label}
        </a>
      ))}
    </nav>
  );
}
