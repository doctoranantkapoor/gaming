import type { Avatar } from '../game/avatar';
import type { Backend, Profile, RealtimeChannel } from '../backend/types';
import type { RoomInfo } from './room';

export interface OnlineEntry {
  userId: string;
  name: string;
  avatar: Avatar;
  room: RoomInfo | null;
}

/** Who is online right now, which server they are in, and which public servers exist. */
export class OnlineService {
  private ch: RealtimeChannel | null = null;
  private me: Profile | null = null;
  private room: RoomInfo | null = null;
  private listeners = new Set<() => void>();
  private snap: OnlineEntry[] = [];

  constructor(private be: Backend) {}

  async start(me: Profile) {
    this.stop();
    this.me = me;
    const ch = this.be.channel('online');
    this.ch = ch;
    ch.onPresence(() => this.refresh());
    await ch.subscribe();
    this.track();
  }

  stop() {
    this.ch?.leave();
    this.ch = null;
  }

  setMe(me: Profile) {
    this.me = me;
    this.track();
  }

  setRoom(info: RoomInfo | null) {
    this.room = info;
    this.track();
  }

  private track() {
    if (!this.ch || !this.me) return;
    this.ch.track({ userId: this.me.id, name: this.me.name, avatar: this.me.avatar, room: this.room });
  }

  private refresh() {
    const by = new Map<string, OnlineEntry>();
    for (const { state } of this.ch?.presence() ?? []) {
      const e = state as unknown as OnlineEntry;
      if (!e?.userId) continue;
      const prev = by.get(e.userId);
      if (!prev || (!prev.room && e.room)) by.set(e.userId, e);
    }
    this.snap = [...by.values()];
    this.listeners.forEach((l) => l());
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };

  getSnapshot = () => this.snap;
}

/** Public servers anyone can join, from everyone's presence. */
export function publicRooms(list: OnlineEntry[]): (RoomInfo & { hostName: string })[] {
  const seen = new Map<string, RoomInfo & { hostName: string }>();
  for (const e of list) if (e.room?.isPublic && !seen.has(e.room.code)) seen.set(e.room.code, { ...e.room, hostName: e.name });
  return [...seen.values()];
}
