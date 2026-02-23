import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  writeBatch,
} from "firebase/firestore";
import type { Firestore } from "firebase/firestore";

export type FirestoreRow = Record<string, unknown> & { id: string };

/** Firestore 컬렉션 전체를 가져와서 { id, ...data } 배열로 반환 */
export async function fetchCollection(
  db: Firestore,
  collectionName: string
): Promise<FirestoreRow[]> {
  const snapshot = await getDocs(collection(db, collectionName));
  return snapshot.docs.map((doc) => ({
    id: doc.id,
    ...doc.data(),
  })) as FirestoreRow[];
}

/** 컬렉션을 가져오되, 비어 있으면 대체 이름들로 순서대로 시도 (Firestore는 대소문자 구분) */
export async function fetchCollectionWithFallback(
  db: Firestore,
  primaryName: string,
  fallbackNames: string[] = ["Survey", "survey"]
): Promise<FirestoreRow[]> {
  let rows = await fetchCollection(db, primaryName);
  for (const name of fallbackNames) {
    if (rows.length > 0) break;
    rows = await fetchCollection(db, name);
  }
  return rows;
}

/** users 컬렉션을 document id 기준 맵으로 반환 (survey에서 userId 등으로 연결용) */
export async function fetchUsersMap(
  db: Firestore
): Promise<Map<string, Record<string, unknown>>> {
  const rows = await fetchCollection(db, "users");
  const map = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    const id = row.id as string;
    const { id: _docId, ...data } = row;
    map.set(id, data as Record<string, unknown>);
    const uid = row.uid as string | undefined;
    if (uid && !map.has(uid)) map.set(uid, data as Record<string, unknown>);
    const userId = row.userId as string | undefined;
    if (userId && !map.has(userId)) map.set(userId, data as Record<string, unknown>);
  }
  return map;
}

/** survey 또는 survey2 행에 users 데이터 연결. userId / uid / user 필드로 매칭 */
export function joinUsers(
  rows: FirestoreRow[],
  usersMap: Map<string, Record<string, unknown>>,
  userKeyPrefix = "user_"
): FirestoreRow[] {
  return rows.map((row) => {
    const linkKey =
      (row.userId as string) ?? (row.uid as string) ?? (row.user as string);
    const userData = linkKey ? usersMap.get(linkKey) : undefined;
    if (!userData) return row;
    const prefixed: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(userData)) {
      prefixed[`${userKeyPrefix}${k}`] = v;
    }
    return { ...row, ...prefixed };
  });
}

/** 모든 행에서 컬럼명 수집 (정렬) */
export function getAllColumns(rows: FirestoreRow[]): string[] {
  const set = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) set.add(key);
  }
  const idFirst = (a: string, b: string) => {
    if (a === "id") return -1;
    if (b === "id") return 1;
    return a.localeCompare(b);
  };
  return Array.from(set).sort(idFirst);
}

const BATCH_SIZE = 250;

/** 원본 컬렉션에서 문서를 읽어 *_bin 컬렉션으로 옮기고 원본에서 삭제 (휴지통으로 이동) */
export async function moveDocsToBin(
  db: Firestore,
  collectionName: string,
  docIds: string[]
): Promise<void> {
  const binName = `${collectionName}_bin`;
  for (let i = 0; i < docIds.length; i += BATCH_SIZE) {
    const chunk = docIds.slice(i, i + BATCH_SIZE);
    const batch = writeBatch(db);
    for (const id of chunk) {
      const ref = doc(db, collectionName, id);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        batch.set(doc(db, binName, id), snap.data());
        batch.delete(ref);
      }
    }
    await batch.commit();
  }
}

/** *_bin 컬렉션에서 문서를 원본 컬렉션으로 복원 (bin에서 삭제, 원본에 작성) */
export async function restoreDocsFromBin(
  db: Firestore,
  collectionName: string,
  docIds: string[]
): Promise<void> {
  const binName = `${collectionName}_bin`;
  for (let i = 0; i < docIds.length; i += BATCH_SIZE) {
    const chunk = docIds.slice(i, i + BATCH_SIZE);
    const batch = writeBatch(db);
    for (const id of chunk) {
      const binRef = doc(db, binName, id);
      const snap = await getDoc(binRef);
      if (snap.exists()) {
        batch.set(doc(db, collectionName, id), snap.data());
        batch.delete(binRef);
      }
    }
    await batch.commit();
  }
}

/** *_bin 컬렉션에서 문서를 영구 삭제 */
export async function permanentDeleteFromBin(
  db: Firestore,
  collectionName: string,
  docIds: string[]
): Promise<void> {
  const binName = `${collectionName}_bin`;
  for (let i = 0; i < docIds.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    for (const id of docIds.slice(i, i + BATCH_SIZE)) {
      batch.delete(doc(db, binName, id));
    }
    await batch.commit();
  }
}
