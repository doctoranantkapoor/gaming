import { lazy, Suspense, useEffect, useState } from 'react';
import { backend, dismissToast, loadBlocked, nav, online, toast, useDataVersion, useMe, useRoute, useToasts, useWallet } from './app';
import { blocked } from './net/blocked';
import { isPlus } from './game/shop';
import type { Profile } from './backend/types';
import { sfx } from './game/sfx';
import Friends from './screens/Friends';
const GamePage = lazy(() => import('./screens/GamePage'));
const Practice = lazy(() => import('./screens/GamePage').then((m) => ({ default: m.Practice })));
import Home from './screens/Home';
import Onboarding from './screens/Onboarding';
import ProfileScreen from './screens/Profile';
const Room = lazy(() => import('./screens/Room'));
const Shop = lazy(() => import('./screens/Shop'));
const Plus = lazy(() => import('./screens/Plus'));
const Pass = lazy(() => import('./screens/Pass'));
const Ludo = lazy(() => import('./screens/Ludo'));
const Puzzle = lazy(() => import('./screens/Puzzle'));
const Cricket = lazy(() => import('./screens/Cricket'));
const Carrom = lazy(() => import('./screens/Carrom'));
const Sports = lazy(() => import('./screens/Sports'));
const SportPlay = lazy(() => import('./screens/Sports').then((m) => ({ default: m.SportPlay })));
const Classics = lazy(() => import('./screens/Classics'));
const ClassicPlay = lazy(() => import('./screens/Classics').then((m) => ({ default: m.ClassicPlay })));
import League from './screens/League';
import { Gem } from './ui/Gem';
const Studio = lazy(() => import('./screens/Studio'));
const Titan = lazy(() => import('./screens/Titan'));
import { AvatarIcon } from './ui/common';
import { Logo } from './ui/Logo';

export default function App() {
  const me = useMe();
  const route = useRoute();
  const toasts = useToasts();
  // Stay on the sign-up screens until they finish (e.g. the recovery-code step), even once logged in.
  const [onboarding, setOnboarding] = useState(!me);
  useEffect(() => {
    if (!me) setOnboarding(true);
  }, [me]);

  // Online presence + personal inbox (invites, friend requests).
  useEffect(() => {
    if (!me) return;
    void online.start(me);
    void loadBlocked();
    const inbox = backend.channel(`user:${me.id}`);
    inbox.on('invite', (p: { code: string; from: string; fromId?: string; gameTitle: string; path?: string }) => {
      if (blocked.has(p.fromId)) return;
      sfx.pop();
      const to = typeof p.path === 'string' && /^\/(ludo|snakes|room)\/[A-Za-z0-9-]{2,12}$/.test(p.path) ? p.path : `/room/${p.code}`;
      toast(`${p.from} invited you to play ${p.gameTitle || 'a game'}`, { label: 'Join', run: () => nav(to) });
    });
    inbox.on('friend', (p: { kind: string; name: string; fromId?: string }) => {
      if (blocked.has(p.fromId)) return;
      sfx.pop();
      backend.touch?.();
      toast(
        p.kind === 'request'
          ? `${p.name} sent you a friend request`
          : p.kind === 'joined'
            ? `🎁 ${p.name} joined with your invite! You’re now friends and both got 50 Gems`
            : `${p.name} accepted your friend request 🎉`,
        p.kind === 'request' || p.kind === 'joined' ? { label: 'View', run: () => nav('/friends') } : undefined,
      );
    });
    void inbox.subscribe();
    return () => {
      inbox.leave();
      online.stop();
    };
  }, [me?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!me || onboarding)
    return (
      <Onboarding
        onDone={() => {
          setOnboarding(false);
          nav(route.join('/') ? `/${route.join('/')}` : '/');
        }}
      />
    );

  const [page, arg] = route;
  const fullscreen = page === 'titans' || page === 'room' || page === 'practice' || page === 'studio' || page === 'sport' || page === 'classic' || ((page === 'ludo' || page === 'snakes' || page === 'carrom') && !!arg);
  return (
    <div className={`app ${fullscreen ? 'fullscreen' : ''}`}>
      {!fullscreen && <TopBar me={me} page={page ?? ''} />}
      <main>
        <Suspense fallback={<Loading />}>
          <Screen page={page} arg={arg} me={me} />
        </Suspense>
      </main>
      {!fullscreen && <BottomNav page={page ?? ''} />}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            <span>{t.text}</span>
            {t.action && (
              <button
                className="btn small primary"
                onClick={() => {
                  t.action!.run();
                  dismissToast(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button className="icon-btn" onClick={() => dismissToast(t.id)} aria-label="Dismiss">
              ✕
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function Screen({ page, arg, me }: { page?: string; arg?: string; me: Profile }) {
  switch (page) {
    case 'game':
      return <GamePage key={arg} id={arg!} me={me} />;
    case 'practice':
      return <Practice key={arg} id={arg!} me={me} />;
    case 'room':
      return <Room key={arg} code={arg!.toUpperCase()} me={me} />;
    case 'studio':
      return <Studio key={arg ?? 'new'} id={arg ?? 'new'} me={me} />;
    case 'friends':
      return <Friends me={me} />;
    case 'me':
      return <ProfileScreen me={me} />;
    case 'shop':
      return <Shop me={me} />;
    case 'plus':
      return <Plus me={me} />;
    case 'pass':
      return <Pass me={me} />;
    case 'puzzle':
      return <Puzzle me={me} />;
    case 'cricket':
      return <Cricket me={me} />;
    case 'ludo':
      return <Ludo key={arg ?? 'home'} code={arg} me={me} />;
    case 'league':
      return <League />;
    case 'titans':
      return <Titan me={me} />;
    case 'carrom':
      return <Carrom key={arg ?? 'home'} arg={arg} me={me} />;
    case 'sports':
      return <Sports key={arg ?? 'hub'} id={arg} me={me} />;
    case 'sport':
      return <SportPlay key={arg} id={arg ?? ''} me={me} />;
    case 'classics':
      return <Classics key={arg ?? 'hub'} id={arg} me={me} />;
    case 'classic':
      return <ClassicPlay key={arg} id={arg ?? ''} me={me} />;
    case 'snakes':
      return <Ludo kind="snakes" key={`snakes-${arg ?? 'home'}`} code={arg} me={me} />;
    default:
      return <Home me={me} />;
  }
}

const NAV = [
  { id: '', label: 'Play', icon: '🎮' },
  { id: 'studio', label: 'Create', icon: '🛠️' },
  { id: 'shop', label: 'Shop', icon: '💎' },
  { id: 'friends', label: 'Friends', icon: '👥' },
  { id: 'me', label: 'Me', icon: '😎' },
];

/** How many friend requests are waiting for you (shown as a red badge on Friends). */
function useIncomingRequests() {
  const v = useDataVersion();
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    const check = () =>
      backend
        .listFriendRequests()
        .then((r) => live && setN(r.incoming.length))
        .catch(() => {});
    void check();
    // Also check every so often, in case a live notification was missed.
    const t = setInterval(check, 15000);
    addEventListener('focus', check);
    return () => {
      live = false;
      clearInterval(t);
      removeEventListener('focus', check);
    };
  }, [v]);
  return n;
}

function NavBadge({ id }: { id: string }) {
  const n = useIncomingRequests();
  return id === 'friends' && n > 0 ? <span className="nav-badge">{n}</span> : null;
}

function TopBar({ me, page }: { me: Profile; page: string }) {
  const [installEvt, setInstallEvt] = useState<any>(null);
  useEffect(() => {
    const on = (e: Event) => {
      e.preventDefault();
      setInstallEvt(e);
    };
    addEventListener('beforeinstallprompt', on);
    return () => removeEventListener('beforeinstallprompt', on);
  }, []);
  return (
    <header className="topbar">
      <button className="brand" onClick={() => nav('/')} aria-label="PlayForge home">
        <Logo />
      </button>
      <nav className="top-nav">
        {NAV.map((n) => (
          <button key={n.id} className={page === n.id || (!page && !n.id) ? 'on' : ''} onClick={() => nav(n.id === 'studio' ? '/studio/new' : `/${n.id}`)}>
            {n.icon} {n.label}
            <NavBadge id={n.id} />
          </button>
        ))}
      </nav>
      <div className="top-right">
        <PlusButton />
        <GemPill />
        {installEvt && (
          <button className="btn small" onClick={() => installEvt.prompt()}>
            📲 Install
          </button>
        )}
        <button className="me-btn" onClick={() => nav('/me')} aria-label="Your profile">
          <AvatarIcon avatar={me.avatar} size={36} />
          <span>{me.name}</span>
        </button>
      </div>
    </header>
  );
}

function BottomNav({ page }: { page: string }) {
  return (
    <nav className="bottom-nav">
      {NAV.map((n) => (
        <button key={n.id} className={page === n.id || (!page && !n.id) ? 'on' : ''} onClick={() => nav(n.id === 'studio' ? '/studio/new' : `/${n.id}`)}>
          <span>{n.icon}</span>
          {n.label}
          <NavBadge id={n.id} />
        </button>
      ))}
    </nav>
  );
}

function GemPill() {
  const { wallet } = useWallet();
  return (
    <button className={`gem-pill ${wallet?.canSpin ? 'pulse' : ''}`} onClick={() => nav('/shop')} aria-label="Gems and shop">
      <Gem n={wallet?.gems ?? '…'} />
      {wallet?.canSpin && <span className="spin-dot" title="Free spin ready!" />}
    </button>
  );
}

function Loading() {
  return (
    <div className="page center">
      <div className="loader">
        <div className="spinner" />
        <span className="muted small">Loading…</span>
      </div>
    </div>
  );
}

/** Gold Plus button: an upsell for non-members, a badge for members. Also reminds members before Plus runs out. */
function PlusButton() {
  const { wallet } = useWallet();
  const member = isPlus(wallet);
  useEffect(() => {
    if (!member || !wallet?.plusUntil) return;
    const days = Math.ceil((wallet.plusUntil - Date.now()) / 86400000);
    const key = `pf:plusReminder:${new Date().toDateString()}`;
    try {
      if (days <= 3 && !localStorage.getItem(key)) {
        localStorage.setItem(key, '1');
        toast(`⭐ Your Plus ends in ${days} day${days === 1 ? '' : 's'} — keep your perks`, { label: 'Renew', run: () => nav('/plus') });
      }
    } catch {
      /* storage blocked */
    }
  }, [member, wallet?.plusUntil]);
  useEffect(() => {
    if (wallet?.canClaimPlus) toast('⭐ Your 450 monthly Plus Gems are ready!', { label: 'Claim', run: () => nav('/plus') });
  }, [wallet?.canClaimPlus]);
  return (
    <button className={`plus-pill ${member ? 'member' : ''}`} onClick={() => nav('/plus')} aria-label="PlayForge Plus">
      ⭐ {member ? 'Plus' : 'Get Plus'}
    </button>
  );
}
