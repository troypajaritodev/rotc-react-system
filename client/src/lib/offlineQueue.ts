import { openDB } from 'idb';

export interface OfflineAttendanceDraft {
  id?: number;
  dutyDate: string;
  timeIn: string;
  timeOut: string | null;
  reason: string;
  queuedAt: string;
}

const DB_NAME = 'minsu-rotc-offline';
const STORE_NAME = 'attendance-drafts';

async function getDb() {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
      }
    },
  });
}

export async function queueOfflineAttendance(
  draft: Omit<OfflineAttendanceDraft, 'id' | 'queuedAt'>
): Promise<void> {
  const db = await getDb();
  await db.add(STORE_NAME, { ...draft, queuedAt: new Date().toISOString() });
}

export async function getOfflineDrafts(): Promise<OfflineAttendanceDraft[]> {
  const db = await getDb();
  return db.getAll(STORE_NAME);
}

export async function clearOfflineDrafts(): Promise<void> {
  const db = await getDb();
  await db.clear(STORE_NAME);
}
