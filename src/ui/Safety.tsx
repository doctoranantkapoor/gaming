import { useState, type ReactNode } from 'react';
import { backend, blockPlayer, toast, unblockPlayer, useBlocked } from '../app';
import type { ReportReason } from '../backend/types';
import { blocked } from '../net/blocked';
import { Modal } from './common';

export const REPORT_REASONS: { id: ReportReason; icon: string; label: string }[] = [
  { id: 'bad-words', icon: '🤬', label: 'Bad words or rude chat' },
  { id: 'bullying', icon: '😢', label: 'Bullying or being mean' },
  { id: 'unsafe', icon: '⚠️', label: 'Asked for my number, address or to meet' },
  { id: 'cheating', icon: '🕹️', label: 'Cheating' },
  { id: 'bad-name', icon: '🏷️', label: 'Bad name or picture' },
  { id: 'other', icon: '💬', label: 'Something else' },
];

export interface MenuAction {
  label: string;
  run: () => void;
}

/** "⋯" button next to another player: block, report and any extra actions. */
export function PlayerMore({ userId, name, context, actions = [], className = '' }: { userId: string; name: string; context: string; actions?: MenuAction[]; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`btn small ghost more-btn ${className}`} onClick={() => setOpen(true)} aria-label={`More options for ${name}`} title="Block or report">
        ⋯
      </button>
      {open && <PlayerMenu userId={userId} name={name} context={context} actions={actions} onClose={() => setOpen(false)} />}
    </>
  );
}

export function PlayerMenu({ userId, name, context, actions = [], onClose }: { userId: string; name: string; context: string; actions?: MenuAction[]; onClose: () => void }) {
  const list = useBlocked();
  const isBlocked = list.has(userId);
  const [view, setView] = useState<'menu' | 'report'>('menu');
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch {
      toast('Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };
  const block = () =>
    run(async () => {
      await blockPlayer(userId);
      toast(`🚫 ${name} is blocked. You won’t see their chat or get requests from them.`);
      onClose();
    });
  const unblock = () =>
    run(async () => {
      await unblockPlayer(userId);
      toast(`${name} is unblocked`);
      onClose();
    });

  if (view === 'report') return <ReportForm userId={userId} name={name} context={context} onBack={() => setView('menu')} onClose={onClose} />;
  return (
    <Modal title={name} onClose={onClose}>
      <div className="safety-menu">
        {actions.map((a) => (
          <button
            key={a.label}
            className="btn"
            onClick={() => {
              a.run();
              onClose();
            }}
          >
            {a.label}
          </button>
        ))}
        {isBlocked ? (
          <button className="btn" disabled={busy} onClick={() => void unblock()}>
            {`✅ Unblock ${name}`}
          </button>
        ) : (
          <button className="btn danger" disabled={busy} onClick={() => void block()}>
            {`🚫 Block ${name}`}
          </button>
        )}
        <button className="btn danger" disabled={busy} onClick={() => setView('report')}>
          {`🚩 Report ${name}`}
        </button>
        <p className="muted small">Blocking hides their chat and emotes, ends your friendship and stops their friend requests. They are not told.</p>
        <SafetyTip />
      </div>
    </Modal>
  );
}

function ReportForm({ userId, name, context, onBack, onClose }: { userId: string; name: string; context: string; onBack: () => void; onClose: () => void }) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!reason || busy) return;
    setBusy(true);
    try {
      const r = await backend.reportPlayer(userId, reason, details, context);
      blocked.add(userId);
      toast(
        r === 'limit'
          ? `🚫 ${name} is blocked. You’ve sent a lot of reports today — we’ll look at them first.`
          : r === 'already'
            ? `🚫 ${name} is blocked. You already reported them today — thank you.`
            : `🚩 Thanks for telling us. ${name} is reported and blocked.`,
        undefined,
        6000,
      );
      onClose();
    } catch {
      toast('Could not send the report. Check your internet and try again.');
      setBusy(false);
    }
  };
  return (
    <Modal title={`Report ${name}`} onClose={onClose}>
      <div className="report-form">
        <p className="muted small">What happened?</p>
        <div className="report-reasons" role="radiogroup" aria-label="Reason">
          {REPORT_REASONS.map((r) => (
            <button key={r.id} type="button" role="radio" aria-checked={reason === r.id} className={`report-reason ${reason === r.id ? 'on' : ''}`} onClick={() => setReason(r.id)}>
              <span aria-hidden>{r.icon}</span> {r.label}
            </button>
          ))}
        </div>
        <textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={500} rows={3} placeholder="Tell us more (optional)" aria-label="More details" />
        <p className="muted small">{`The PlayForge team checks every report. We’ll also block ${name} for you.`}</p>
        <div className="btn-row">
          <button className="btn" onClick={onBack} disabled={busy}>
            ← Back
          </button>
          <button className="btn danger" onClick={() => void send()} disabled={!reason || busy}>
            {busy ? 'Sending…' : 'Send report'}
          </button>
        </div>
        <SafetyTip />
      </div>
    </Modal>
  );
}

export function SafetyTip({ children }: { children?: ReactNode }) {
  return <p className="safety-tip">💛 {children ?? 'If anyone makes you feel scared or unsafe, tell a parent or an adult you trust.'}</p>;
}
