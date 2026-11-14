// Tiny synchronous event bus used to decouple simulation, UI and audio.
export class EventBus {
  constructor() { this.listeners = new Map(); this.history = []; }
  on(type, fn, owner = null) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    const entry = { fn, owner };
    this.listeners.get(type).add(entry);
    return () => this.listeners.get(type)?.delete(entry);
  }
  once(type, fn, owner = null) {
    const off = this.on(type, (payload) => { off(); fn(payload); }, owner);
    return off;
  }
  offOwner(owner) {
    for (const set of this.listeners.values()) for (const e of set) if (e.owner === owner) set.delete(e);
  }
  emit(type, payload = {}) {
    this.history.push({ type, payload, t: performance.now() });
    if (this.history.length > 200) this.history.shift();
    const set = this.listeners.get(type);
    if (set) for (const { fn } of [...set]) { try { fn(payload); } catch (err) { console.error(`[event:${type}]`, err); } }
    const any = this.listeners.get('*');
    if (any) for (const { fn } of [...any]) { try { fn({ type, ...payload }); } catch (err) { console.error('[event:*]', err); } }
  }
}
export const bus = new EventBus();
