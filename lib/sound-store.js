// Your own alarm sound, kept in the extension's IndexedDB.
//
// Why IndexedDB and not chrome.storage? chrome.storage only stores JSON (text),
// so an MP3 would have to be converted to a much bigger text string, and it's
// capped at about 10 MB in total. IndexedDB stores the file (a Blob) as-is, and
// every page of the extension (dashboard, offscreen alarm) can read it.

const DB_NAME = 'screen-time';
const STORE = 'sounds';
const KEY = 'alarm';
export const MAX_SOUND_BYTES = 20 * 1024 * 1024;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE); // first time only
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run(mode, action) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const req = action(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

/** { name, blob } or null when the default chime is used. */
export async function getSound() {
  return (await run('readonly', (s) => s.get(KEY))) || null;
}

/** Save a File picked by the user. Throws a readable message if it's not usable. */
export async function saveSound(file) {
  if (!file.type.startsWith('audio/')) throw new Error('That isn’t an audio file.');
  if (file.size > MAX_SOUND_BYTES) throw new Error('That file is bigger than 20 MB.');
  await run('readwrite', (s) => s.put({ name: file.name, blob: file }, KEY));
}

export async function clearSound() {
  await run('readwrite', (s) => s.delete(KEY));
}
