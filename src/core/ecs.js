// Minimal archetype-free ECS. Entities are integer ids; components are plain
// objects stored per-component-type. Systems are functions or objects with an
// update(world, dt) method. Designed for thousands of simulated entities.
export class ECS {
  constructor() {
    this.nextId = 1;
    this.entities = new Set();
    this.stores = new Map(); // component name -> Map(entityId -> data)
    this.systems = [];
    this.tags = new Map(); // tag -> Set<entityId>
    this._dirtyQueries = true;
    this._queryCache = new Map();
  }
  create(components = {}) {
    const id = this.nextId++;
    this.entities.add(id);
    for (const [name, data] of Object.entries(components)) this.add(id, name, data);
    return id;
  }
  destroy(id) {
    this.entities.delete(id);
    for (const store of this.stores.values()) store.delete(id);
    for (const set of this.tags.values()) set.delete(id);
    this._dirtyQueries = true;
  }
  add(id, name, data = {}) {
    if (!this.stores.has(name)) this.stores.set(name, new Map());
    const store = this.stores.get(name);
    const existing = store.get(id);
    if (existing) Object.assign(existing, data);
    else store.set(id, { ...data });
    this._dirtyQueries = true;
    return store.get(id);
  }
  get(id, name) { return this.stores.get(name)?.get(id); }
  has(id, name) { return this.stores.get(name)?.has(id) ?? false; }
  remove(id, name) { this.stores.get(name)?.delete(id); this._dirtyQueries = true; }
  tag(id, t) {
    if (!this.tags.has(t)) this.tags.set(t, new Set());
    this.tags.get(t).add(id);
  }
  untag(id, t) { this.tags.get(t)?.delete(id); }
  tagged(t) { return [...(this.tags.get(t) || [])]; }
  query(...names) {
    const key = names.join('|');
    if (!this._dirtyQueries) {
      const cached = this._queryCache.get(key);
      if (cached) return cached;
    }
    let result = [];
    if (names.length === 0) result = [...this.entities];
    else {
      const stores = names.map((n) => this.stores.get(n));
      if (stores.some((s) => !s)) return [];
      const [smallest, ...rest] = stores.slice().sort((a, b) => a.size - b.size);
      for (const id of smallest.keys()) {
        if (rest.every((s) => s.has(id))) result.push(id);
      }
    }
    this._queryCache.set(key, result);
    if (this._dirtyQueries) {
      // Invalidate all caches once per structural change, after computing.
      this._dirtyQueries = false;
      queueMicrotask(() => { this._queryCache.clear(); });
    }
    return result;
  }
  addSystem(system) { this.systems.push(system); return system; }
  update(dt) {
    for (const s of this.systems) {
      if (typeof s === 'function') s(this, dt);
      else if (s.update) s.update(this, dt);
    }
  }
  serialize() {
    const comps = {};
    for (const [name, store] of this.stores) comps[name] = [...store.entries()];
    return { nextId: this.nextId, comps, tags: [...this.tags.entries()].map(([t, s]) => [t, [...s]]) };
  }
  static deserialize(data) {
    const ecs = new ECS();
    ecs.nextId = data.nextId;
    for (const [name, entries] of Object.entries(data.comps)) ecs.stores.set(name, new Map(entries));
    for (const [t, ids] of data.tags) ecs.tags.set(t, new Set(ids));
    for (const store of ecs.stores.values()) for (const id of store.keys()) ecs.entities.add(id);
    return ecs;
  }
}
