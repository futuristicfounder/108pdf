/* Passes files from one page to another (home drop zone -> tool page) via IndexedDB. Files stay on the device. */

const DB = '108pdf';
const STORE = 'handoff';

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export async function putHandoff(files: File[]) {
  const db = await open();
  await new Promise<void>((res, rej) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({ files, at: Date.now() }, 'pending');
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
  db.close();
}

export async function takeHandoff(): Promise<File[]> {
  try {
    const db = await open();
    const val = await new Promise<{ files: File[]; at: number } | undefined>((res, rej) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const g = store.get('pending');
      g.onsuccess = () => {
        store.delete('pending');
        res(g.result);
      };
      g.onerror = () => rej(g.error);
    });
    db.close();
    if (!val || Date.now() - val.at > 10 * 60 * 1000) return [];
    return val.files;
  } catch {
    return [];
  }
}
