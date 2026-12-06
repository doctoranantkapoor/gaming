import { useEffect, useState } from 'react';
import { backend, useOnline } from '../app';
import type { Profile } from '../backend/types';
import { AvatarIcon, Modal } from './common';

/** Send a game invite to friends (it pops up on their screen with a Join button), or share the link. */
export function InviteModal({
  code,
  gameTitle,
  me,
  link,
  path,
  onClose,
}: {
  code: string;
  gameTitle: string;
  me: Profile;
  link: string;
  /** Where the invite takes them (defaults to the 3D game room). */
  path?: string;
  onClose: () => void;
}) {
  const [friends, setFriends] = useState<Profile[]>([]);
  const onlineList = useOnline();
  const [sent, setSent] = useState<Set<string>>(new Set());
  useEffect(() => {
    void backend.listFriends().then(setFriends);
  }, []);
  const isOn = (id: string) => onlineList.some((o) => o.userId === id);
  const sorted = [...friends].sort((a, b) => Number(isOn(b.id)) - Number(isOn(a.id)));
  return (
    <Modal title="Invite friends" onClose={onClose}>
      <a className="btn whatsapp" href={whatsappLink(`Play ${gameTitle || 'a game'} with me on PlayForge! Tap to join:`, link)} target="_blank" rel="noreferrer">
        Share on WhatsApp
      </a>
      {friends.length === 0 && <p className="muted">No friends yet. Add people you play with on the Friends page, or share the link.</p>}
      <ul className="player-list">
        {sorted.map((f) => (
          <li key={f.id}>
            <AvatarIcon avatar={f.avatar} size={34} />
            <span className="name">
              {f.name} <span className={`dot ${isOn(f.id) ? 'on' : ''}`} />
            </span>
            <button
              className="btn small primary"
              disabled={sent.has(f.id)}
              onClick={() => {
                backend.notify(f.id, 'invite', { code, from: me.name, fromId: me.id, gameTitle, path });
                setSent(new Set([...sent, f.id]));
              }}
            >
              {sent.has(f.id) ? 'Sent ✓' : 'Invite'}
            </button>
          </li>
        ))}
      </ul>
      <p className="muted small">
        Or share this link: <code>{link}</code>
      </p>
    </Modal>
  );
}

export function whatsappLink(text: string, url: string) {
  return `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;
}
