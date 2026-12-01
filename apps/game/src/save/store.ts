// M5: one save slot and its backup in IndexedDB, gzipped when the browser has CompressionStream.
// The sim makes and checks the save text; this file only keeps it.
// The gzip is kept as plain bytes, not a Blob: Safari can't put Blobs in IndexedDB on a file:// page
// (the single-file hearthfall.html). Where IndexedDB fails outright, localStorage holds the save instead.
import { peekSave, verifySave } from '@hearthfall/sim';

const DB = 'hearthfall';
const STORE = 'saves';
type Key = 'slot' | 'backup';
interface Record {
  /** gzip bytes (a Blob in saves from before the single-file build), or the plain text where there is no CompressionStream. */
  gz?: ArrayBuffer | Blob;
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
  // Bytes, not Blob.stream(): Safari reads a Blob through a blob: URL, which a file:// page may not load.
  const gz = await new Response(new Response(text).body!.pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  return { gz, day };
}

async function unpack(rec: Record | undefined): Promise<string | null> {
  if (!rec) return null;
  if (typeof rec.text === 'string') return rec.text;
  if (!rec.gz || typeof DecompressionStream === 'undefined') return null;
  try {
    const bytes = rec.gz instanceof Blob ? await rec.gz.arrayBuffer() : rec.gz;
    return await new Response(new Response(bytes).body!.pipeThrough(new DecompressionStream('gzip'))).text();
  } catch {
    return null;
  }
}

// The localStorage fallback: the record as JSON, gzip bytes as base64.
const LS = (key: Key): string => `hearthfall:${key}`;
const toB64 = (buf: ArrayBuffer): string => {
  let bin = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const fromB64 = (b64: string): ArrayBuffer => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
function lsGet(key: Key): Record | undefined {
  try {
    const raw = localStorage.getItem(LS(key));
    if (!raw) return undefined;
    const j = JSON.parse(raw) as { gz64?: string; text?: string; day: number };
    return { day: j.day, text: j.text, gz: j.gz64 === undefined ? undefined : fromB64(j.gz64) };
  } catch {
    return undefined;
  }
}
async function lsPut(key: Key, rec: Record): Promise<void> {
  const gz = rec.gz instanceof Blob ? await rec.gz.arrayBuffer() : rec.gz;
  localStorage.setItem(LS(key), JSON.stringify({ day: rec.day, text: rec.text, gz64: gz && toB64(gz) }));
}
function lsClear(): void {
  try {
    localStorage.removeItem(LS('slot'));
    localStorage.removeItem(LS('backup'));
  } catch {
    /* no localStorage either */
  }
}

const get = (key: Key): Promise<Record | undefined> =>
  ask<Record | undefined>('readonly', (s) => s.get(key) as IDBRequest<Record | undefined>).then(
    (rec) => rec ?? lsGet(key),
    () => lsGet(key),
  );
const put = (key: Key, rec: Record): Promise<unknown> =>
  ask('readwrite', (s) => s.put(rec, key)).catch(() => lsPut(key, rec));

/** Writes the slot; a good save already there moves to the backup first. */
export async function writeSave(text: string): Promise<number> {
  const day = peekSave(text)?.day ?? 1;
  const rec = await pack(text, day);
  const old = await get('slot');
  const oldText = await unpack(old);
  if (old && oldText && verifySave(oldText)) await put('backup', old);
  await put('slot', rec);
  return rec.gz instanceof ArrayBuffer ? rec.gz.byteLength : (rec.text?.length ?? 0);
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
  lsClear();
}
