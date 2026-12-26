import { STORED_ITEMS, NOT_OFFERED_KEYS } from './privacy-inventory';

/** Set only when somebody asked for the pages and searches they opened to be remembered. */
export const RECENT_ON_KEY = 'universe.recent.on';

function browserStorage(): Storage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

/** Off until somebody turns it on. */
export function remembersRecent(storage: Storage | null = browserStorage()): boolean {
  try { return storage?.getItem(RECENT_ON_KEY) === '1'; } catch { return false; }
}

/** Forgets the list. Whether to remember from here on is a separate choice. */
export function forgetRecent(storage: Storage | null = browserStorage()): void {
  try { STORED_ITEMS.find(item => item.id === 'recent')!.keys.filter(key => key !== RECENT_ON_KEY).forEach(key => storage?.removeItem(key)); } catch { /* storage is off, so nothing is remembered */ }
}

/** Turning it off also removes what is already remembered. */
export function setRemembersRecent(on: boolean, storage: Storage | null = browserStorage()): void {
  try {
    if (on) { storage?.setItem(RECENT_ON_KEY, '1'); return; }
    storage?.removeItem(RECENT_ON_KEY);
  } catch { /* storage is off, so nothing is remembered anyway */ }
  forgetRecent(storage);
}

/**
 * Removes everything the inventory names except the encrypted portfolio, which
 * has its own delete with its own warning.
 */
export function clearStoredData(storage: Storage | null = browserStorage()): void {
  const names = STORED_ITEMS.filter(item => item.place === 'browser').flatMap(item => item.keys).concat(NOT_OFFERED_KEYS);
  try {
    if (storage) {
      const found = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter((key): key is string => key !== null);
      found.filter(key => names.some(name => name.endsWith('*') ? key.startsWith(name.slice(0, -1)) : key === name))
        .forEach(key => storage.removeItem(key));
    }
  } catch { /* storage is off, so nothing is kept */ }
  if (typeof document !== 'undefined') { document.cookie = 'lang=; max-age=0; path=/; SameSite=Lax'; }
}
