/**
 * Players you blocked, kept in memory so chat, emotes, invites and friend
 * requests from them can be hidden instantly everywhere in the app.
 */
let ids: ReadonlySet<string> = new Set();
const subs = new Set<() => void>();
const emit = () => subs.forEach((s) => s());

export const blocked = {
  has(userId: string | null | undefined): boolean {
    return !!userId && ids.has(userId);
  },
  set(list: Iterable<string>) {
    ids = new Set(list);
    emit();
  },
  add(userId: string) {
    if (ids.has(userId)) return;
    ids = new Set([...ids, userId]);
    emit();
  },
  remove(userId: string) {
    if (!ids.has(userId)) return;
    const next = new Set(ids);
    next.delete(userId);
    ids = next;
    emit();
  },
  subscribe(cb: () => void) {
    subs.add(cb);
    return () => {
      subs.delete(cb);
    };
  },
  snapshot(): ReadonlySet<string> {
    return ids;
  },
};
