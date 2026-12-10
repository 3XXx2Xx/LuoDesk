export interface CustomWallpaperRecord {
  kind: "image" | "video";
  name: string;
  mimeType: string;
  objectUrl: string;
  savedAtMs: number;
}

const DB_NAME = "luodesk-ambient-media";
const STORE_NAME = "wallpapers";
const ACTIVE_KEY = "active-wallpaper";

interface StoredEntry {
  kind: "image" | "video";
  name: string;
  mimeType: string;
  blob: Blob;
  savedAtMs: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open error"));
  });
}

export async function saveLocalWallpaper(file: File): Promise<CustomWallpaperRecord> {
  const kind: "image" | "video" = file.type.startsWith("video/") ? "video" : "image";
  const entry: StoredEntry = {
    kind,
    name: file.name,
    mimeType: file.type,
    blob: file,
    savedAtMs: Date.now(),
  };

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(entry, ACTIVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
    });
    db.close();
  } catch {
    // Fallback to session-only ObjectURL when IndexedDB is restricted
  }

  return {
    kind,
    name: entry.name,
    mimeType: entry.mimeType,
    objectUrl: URL.createObjectURL(file),
    savedAtMs: entry.savedAtMs,
  };
}

export async function loadLocalWallpaper(): Promise<CustomWallpaperRecord | null> {
  try {
    const db = await openDb();
    const entry = await new Promise<StoredEntry | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(ACTIVE_KEY);
      req.onsuccess = () => resolve(req.result as StoredEntry | undefined);
      req.onerror = () => reject(req.error ?? new Error("IndexedDB read failed"));
    });
    db.close();
    if (!entry?.blob) return null;
    return {
      kind: entry.kind,
      name: entry.name,
      mimeType: entry.mimeType,
      objectUrl: URL.createObjectURL(entry.blob),
      savedAtMs: entry.savedAtMs,
    };
  } catch {
    return null;
  }
}

export async function clearLocalWallpaper(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(ACTIVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB clear failed"));
    });
    db.close();
  } catch {
    // ignore
  }
}
