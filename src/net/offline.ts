import type { PresenceEntry, RealtimeChannel } from '../backend/types';

/** A channel with nobody else on it: used for solo practice and test-playing in the Studio. */
export class OfflineChannel implements RealtimeChannel {
  readonly topic = 'offline';
  private mine: Record<string, unknown> | null = null;
  private cbs = new Set<() => void>();
  async subscribe() {}
  send() {}
  on() {
    return () => {};
  }
  track(state: Record<string, unknown>) {
    this.mine = state;
    this.cbs.forEach((cb) => cb());
  }
  untrack() {
    this.mine = null;
  }
  presence(): PresenceEntry[] {
    return this.mine ? [{ key: 'me', state: this.mine }] : [];
  }
  onPresence(cb: () => void) {
    this.cbs.add(cb);
    return () => this.cbs.delete(cb);
  }
  leave() {
    this.cbs.clear();
  }
}
