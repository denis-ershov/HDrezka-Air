/**
 * No-op заглушка для `@react-native-firebase/firestore`.
 * В HDrezka Air Firebase и Google Play Services исключены из сборки для снижения
 * размера APK, потребления RAM и отказа от внешних облачных зависимостей.
 * Заглушка сохраняет 100% совместимость с upstream Lumen без конфликтов при merge.
 */

export interface CollectionReference<T = Record<string, unknown>> {
  readonly path: string;
  readonly _type?: T;
}

export interface DocumentReference<T = Record<string, unknown>> {
  readonly id: string;
  readonly path: string;
  readonly _type?: T;
}

export interface DocumentSnapshot<T = Record<string, unknown>> {
  readonly id: string;
  exists: () => boolean;
  data: () => T | undefined;
}

export function getFirestore(): Record<string, never> {
  return {};
}

export function collection<T = Record<string, unknown>>(
  _db: unknown,
  path: string
): CollectionReference<T> {
  return { path };
}

export function doc<T = Record<string, unknown>>(
  col: CollectionReference<T>,
  id: string
): DocumentReference<T> {
  return { id, path: `${col.path}/${id}` };
}

export async function getDoc<T = Record<string, unknown>>(
  ref: DocumentReference<T>
): Promise<DocumentSnapshot<T>> {
  return {
    id: ref.id,
    exists: () => false,
    data: () => undefined,
  };
}

export async function setDoc<T = Record<string, unknown>>(
  _ref: DocumentReference<T>,
  _data: T,
  _options?: Record<string, unknown>
): Promise<void> {
  // No-op: Firebase sync отключён в HDrezka Air.
}
