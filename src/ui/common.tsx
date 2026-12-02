import { useEffect, useRef, type ReactNode } from 'react';
import { drawAvatar, type Avatar } from '../game/avatar';
import { MODE_INFO, type GameDef } from '../game/types';

import { nav } from '../app';

export function AvatarIcon({ avatar, size = 40, className }: { avatar: Avatar; size?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    c.width = size * dpr;
    c.height = size * dpr;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    const s = size * 0.66;
    drawAvatar(ctx, avatar, (size - s) / 2, size * 0.27, s);
  }, [avatar, size]);
  return <canvas ref={ref} className={`avatar-icon ${className ?? ''}`} style={{ width: size, height: size }} aria-hidden />;
}

export function Thumb({ game, className }: { game: GameDef; className?: string }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    let cancelled = false;
    const run = () => {
      if (cancelled || !ref.current) return;
      void import('../three/world').then(({ gameThumbnail }) => {
        if (cancelled || !ref.current) return;
        const url = gameThumbnail(game);
        if (url) ref.current.src = url;
      });
    };
    const id = 'requestIdleCallback' in window ? (window as any).requestIdleCallback(run, { timeout: 800 }) : setTimeout(run, 30);
    return () => {
      cancelled = true;
      if ('cancelIdleCallback' in window) (window as any).cancelIdleCallback(id);
      else clearTimeout(id);
    };
  }, [game]);
  return <img ref={ref} className={`thumb ${className ?? ''}`} alt="" />;
}

export function GameCard({ game, liked, live }: { game: GameDef & { plays?: number; likes?: number }; liked?: boolean; live?: number }) {
  const m = MODE_INFO[game.mode];
  return (
    <button className="game-card" onClick={() => nav(`/game/${game.id}`)}>
      <div className="thumb-wrap">
        <Thumb game={game} />
        <span className="mode-chip">
          {m.icon} {m.name}
        </span>
        {live ? <span className="live-chip">● {live} playing</span> : null}
        {game.id.startsWith('mfy-') && <span className="mfy-chip">✨ Made for you</span>}
      </div>
      <div className="game-card-body">
        <div className="game-title">{game.title}</div>
        <div className="game-meta">
          <span>by {game.ownerName}</span>
          <span>
            {liked ? '💖' : '👍'} {game.likes ?? 0} · ▶ {game.plays ?? 0}
          </span>
        </div>
      </div>
    </button>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-back" onClick={onClose}>
      <div className={`modal ${wide ? 'wide' : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Row({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="row">
      <div className="row-head">
        <h2>{title}</h2>
        {action}
      </div>
      <div className="row-scroll">{children}</div>
    </section>
  );
}
