// M5: one save slot and its backup in IndexedDB, gzipped when the browser has CompressionStream.
// The sim makes and checks the save text; this file only keeps it.
import { peekSave, verifySave } from '@hearthfall/sim';

const DB = 'hearthfall';
const STORE = 'saves';
type Key = 'slot' | 'backup';
interface Record {
  /** gzip bytes, or the plain text where there is no CompressionStream. */
  gz?: Blob;
  text?: string;
  day: number;
}

let opened: Promise<IDBDatabase> | null = null;
const db = (): Promise<IDBDatabase> =>
  (opened ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));

const ask = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
  db().then((d) => new Promise<T>((resolve, reject) => {
    const req = fn(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));

async function pack(text: string, day: number): Promise<Record> {
  if (typeof CompressionStream === 'undefined') return { text, day };
  const gz = await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
  return { gz, day };
}

async function unpack(rec: Record | undefined): Promise<string | null> {
  if (!rec) return null;
  if (typeof rec.text === 'string') return rec.text;
  if (!rec.gz || typeof DecompressionStream === 'undefined') return null;
  try {
    return await new Response(rec.gz.stream().pipeThrough(new DecompressionStream('gzip'))).text();
  } catch {
    return null;
  }
}

const get = (key: Key): Promise<Record | undefined> => ask<Record | undefined>('readonly', (s) => s.get(key) as IDBRequest<Record | undefined>).catch(() => undefined);

/** Writes the slot; a good save already there moves to the backup first. */
export async function writeSave(text: string): Promise<number> {
  const day = peekSave(text)?.day ?? 1;
  const rec = await pack(text, day);
  const old = await get('slot');
  const oldText = await unpack(old);
  if (old && oldText && verifySave(oldText)) await ask('readwrite', (s) => s.put(old, 'backup'));
  await ask('readwrite', (s) => s.put(rec, 'slot'));
  return (rec.gz?.size ?? rec.text?.length ?? 0);
}

/** The newest whole save: the slot, or the backup when the slot is damaged. */
export async function readSave(): Promise<{ text: string; from: Key } | null> {
  for (const key of ['slot', 'backup'] as const) {
    const text = await unpack(await get(key));
    if (text && verifySave(text)) return { text, from: key };
  }
  return null;
}

/** For the start card: is there anything to continue, and from which day. */
export async function peekSlot(): Promise<{ day: number } | null> {
  try {
    for (const key of ['slot', 'backup'] as const) {
      const rec = await get(key);
      if (rec) return { day: rec.day };
    }
  } catch {
    /* no IndexedDB (private mode): no continue */
  }
  return null;
}

/** Permadeath: the run is over, so there is nothing to continue. */
export async function clearSaves(): Promise<void> {
  await ask('readwrite', (s) => s.clear()).catch(() => undefined);
}
