import { STORED_ITEMS, NOT_OFFERED_KEYS } from './privacy-inventory';

/** Set when somebody does not want the pages and searches they opened to be remembered. */
export const RECENT_OFF_KEY = 'universe.recent.off';

function browserStorage(): Storage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

export function remembersRecent(storage: Storage | null = browserStorage()): boolean {
  try { return storage?.getItem(RECENT_OFF_KEY) !== '1'; } catch { return true; }
}

/** Turning it off also removes what is already remembered. */
export function setRemembersRecent(on: boolean, storage: Storage | null = browserStorage()): void {
  try {
    if (on) { storage?.removeItem(RECENT_OFF_KEY); return; }
    storage?.setItem(RECENT_OFF_KEY, '1');
    STORED_ITEMS.find(item => item.id === 'recent')!.keys.forEach(key => storage?.removeItem(key));
  } catch { /* storage is off, so nothing is remembered anyway */ }
}

/**
 * Removes everything the inventory names except the encrypted portfolio, which
 * has its own delete with its own warning, and the wish not to be remembered.
 */
export function clearStoredData(storage: Storage | null = browserStorage()): void {
  const names = STORED_ITEMS.filter(item => item.place === 'browser').flatMap(item => item.keys).concat(NOT_OFFERED_KEYS);
  try {
    if (storage) {
      const found = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter((key): key is string => key !== null);
      found.filter(key => key !== RECENT_OFF_KEY && names.some(name => name.endsWith('*') ? key.startsWith(name.slice(0, -1)) : key === name))
        .forEach(key => storage.removeItem(key));
    }
  } catch { /* storage is off, so nothing is kept */ }
  if (typeof document !== 'undefined') { document.cookie = 'lang=; max-age=0; path=/; SameSite=Lax'; }
}
