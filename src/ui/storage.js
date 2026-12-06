// Save slots and settings in localStorage.
const PREFIX = 'providence.';
export const SLOTS = ['auto', '1', '2', '3'];

function ls() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function listSaves() {
  const store = ls();
  if (!store) return [];
  return SLOTS.map((slot) => {
    const meta = store.getItem(PREFIX + 'meta.' + slot);
    return meta ? { slot, ...JSON.parse(meta) } : { slot, empty: true };
  });
}

export function saveToSlot(slot, sim) {
  const store = ls();
  if (!store) throw new Error('Storage unavailable');
  const data = sim.save();
  const alive = sim.world.colonists().filter((p) => !p.dead).length;
  store.setItem(PREFIX + 'save.' + slot, data);
  store.setItem(PREFIX + 'meta.' + slot, JSON.stringify({
    colony: sim.colonyName, date: sim.dateString(), pop: alive, savedAt: Date.now(), size: data.length,
  }));
}

export function loadFromSlot(slot) {
  const store = ls();
  return store?.getItem(PREFIX + 'save.' + slot) ?? null;
}

export function deleteSlot(slot) {
  const store = ls();
  store?.removeItem(PREFIX + 'save.' + slot);
  store?.removeItem(PREFIX + 'meta.' + slot);
}

const DEFAULT_SETTINGS = { autosave: true, pauseOnEvents: true, eventCards: true, sound: true, volume: 0.6, tutorial: true };
export function getSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(ls()?.getItem(PREFIX + 'settings') ?? '{}') };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}
export function setSettings(s) {
  ls()?.setItem(PREFIX + 'settings', JSON.stringify(s));
}

export function getAchievements() {
  try {
    return JSON.parse(ls()?.getItem(PREFIX + 'achievements') ?? '[]');
  } catch {
    return [];
  }
}
export function setAchievements(list) {
  ls()?.setItem(PREFIX + 'achievements', JSON.stringify(list));
}

// Installed mods ([{ mod, enabled }]) and scenarios made in the editor ([{ id, …def }]).
function getList(key) {
  try {
    const v = JSON.parse(ls()?.getItem(PREFIX + key) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
export const getMods = () => getList('mods');
export const setMods = (list) => ls()?.setItem(PREFIX + 'mods', JSON.stringify(list));
export const getCustomScenarios = () => getList('scenarios');
export const setCustomScenarios = (list) => ls()?.setItem(PREFIX + 'scenarios', JSON.stringify(list));

/** Maps drawn in the editor: [{id, name, w, h, cells, start}]. */
export function getMaps() {
  try {
    return JSON.parse(ls()?.getItem(PREFIX + 'maps') ?? '[]');
  } catch {
    return [];
  }
}
export function setMaps(list) {
  ls()?.setItem(PREFIX + 'maps', JSON.stringify(list));
}
