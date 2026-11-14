// Versioned save system: IndexedDB primary, localStorage fallback, migration
// hooks, and a small metadata record for the title screen.
const DB_NAME = 'golden_age';
const STORE = 'saves';
const META_KEY = 'ga_save_meta';
export const CURRENT_VERSION = 5;

function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('no indexeddb'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbPut(key, value) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}
async function idbGet(key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbDelete(key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export class SaveSystem {
  async save(data, slot = 'current') {
    data.version = CURRENT_VERSION;
    data.savedAt = Date.now();
    const json = JSON.stringify(data);
    let method = 'idb';
    try { await idbPut(slot, json); }
    catch { method = 'local'; localStorage.setItem(`ga_save_${slot}`, json); }
    const meta = { name: data.playerName || data.world?.player?.name, fame: data.world?.player?.fame, year: data.world?.clockData?.startYear, date: data.savedAt, slot };
    localStorage.setItem(META_KEY, JSON.stringify(meta));
    return { ok: true, method, bytes: json.length };
  }
  async load(slot = 'current') {
    let json = null;
    try { json = await idbGet(slot); } catch { /* fall through */ }
    if (!json) json = localStorage.getItem(`ga_save_${slot}`);
    if (!json) return null;
    try {
      const data = typeof json === 'string' ? JSON.parse(json) : json;
      return migrate(data);
    } catch (e) { console.error('Save corrupt', e); return null; }
  }
  async delete(slot = 'current') {
    try { await idbDelete(slot); } catch { /* ignore */ }
    localStorage.removeItem(`ga_save_${slot}`);
    localStorage.removeItem(META_KEY);
  }
  meta() {
    try { return JSON.parse(localStorage.getItem(META_KEY) || 'null'); } catch { return null; }
  }
}

export function migrate(data) {
  if (!data || typeof data !== 'object') return null;
  let v = data.version || 1;
  if (v < 2) { data.world = data.world || data; v = 2; }
  if (v < 3) {
    if (data.world) {
      data.world.treasure = data.world.treasure || { ownedMaps: [], dug: [], fragments: [], citiesFound: [], mapsForSale: [] };
      data.world.quests = data.world.quests || { offers: [], active: [], completed: [] };
    }
    v = 3;
  }
  if (v < 4) { data.cameraRig = data.cameraRig || { yaw: 0, pitch: 0.2, distance: 34 }; v = 4; }
  if (v < 5) { data.savedSettings = data.savedSettings || {}; v = 5; }
  data.version = CURRENT_VERSION;
  return data;
}
