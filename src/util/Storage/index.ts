import { getAirStorageEncryptionKey } from 'Modules/air-lan-bridge';
import { Platform } from 'react-native';
import { createMMKV, MMKV } from 'react-native-mmkv';

/**
 * Fail-closed хранилище в памяти: используется ТОЛЬКО при отказе Android Keystore,
 * чтобы секреты (API-ключи, хэш PIN) никогда не записывались на диск в открытом виде.
 */
class FailClosedMemoryStore {
  private readonly mem = new Map<string, string>();
  readonly isFailClosed = true;

  loadString(key: string): string | null {
    return this.mem.get(key) ?? null;
  }

  saveString(_key: string, _value: string): boolean {
    // Запрет постоянного сохранения секретов без аппаратного шифрования Keystore
    return false;
  }

  load<T>(key: string): T | null {
    const raw = this.mem.get(key);
    if (!raw) {
      return null;
    }
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  save(_key: string, _value: unknown): boolean {
    return false;
  }

  remove(key: string): void {
    this.mem.delete(key);
  }

  clear(): void {
    this.mem.clear();
  }
}

class StorageWrapper {
  private mmkvStorage: MMKV;

  constructor(store: MMKV) {
    this.mmkvStorage = store;
  }

  getMMKVInstance(): MMKV {
    return this.mmkvStorage;
  }

  /**
   * Loads a string from storage.
   *
   * @param key The key to fetch.
   */
  loadString(key: string): string | null {
    try {
      return this.mmkvStorage.getString(key) ?? null;
    } catch {
      // not sure why this would fail... even reading the RN docs I'm unclear
      return null;
    }
  }

  /**
   * Saves a string to storage.
   *
   * @param key The key to fetch.
   * @param value The value to store.
   */
  saveString(key: string, value: string): boolean {
    try {
      this.mmkvStorage.set(key, value);

      return true;
    } catch {
      return false;
    }
  }

  /**
   * Loads something from storage and runs it thru JSON.parse.
   *
   * @param key The key to fetch.
   */
  load<T>(key: string): T | null {
    let almostThere: string | null = null;
    try {
      almostThere = this.loadString(key);

      return JSON.parse(almostThere ?? '') as T;
    } catch {
      return (almostThere as T) ?? null;
    }
  }

  /**
   * Saves an object to storage.
   *
   * @param key The key to fetch.
   * @param value The value to store.
   */
  save(key: string, value: unknown): boolean {
    try {
      return this.saveString(key, JSON.stringify(value));
    } catch {
      return false;
    }
  }

  /**
   * Removes something from storage.
   *
   * @param key The key to kill.
   */
  remove(key: string): void {
    try {
      this.mmkvStorage.remove(key);
    } catch {}
  }

  /**
   * Burn it all to the ground.
   */
  clear(): void {
    try {
      this.mmkvStorage.clearAll();
    } catch {}
  }
}

function encryptedStore(id: string, key: string): MMKV {
  // Existing installations use MMKV's default mode. Never reopen those files in another mode.
  if (!key.startsWith('v2:')) {
    return createMMKV({ id, encryptionKey: key });
  }
  const encryptionKey = key.slice(3);
  if (!/^[0-9a-f]{32}$/.test(encryptionKey)) {
    throw new Error('Invalid storage key');
  }

  return createMMKV({ id, encryptionKey, encryptionType: 'AES-256' });
}

const COOKIE_RESET = 'air_cookie_reset_pending';

class Storage {
  private configStorage: StorageWrapper|null = null;
  private cookiesStorage: StorageWrapper | FailClosedMemoryStore | null = null;
  private secureStorage: StorageWrapper | FailClosedMemoryStore | null = null;
  private playerStorage: StorageWrapper|null = null;
  private miscStorage: StorageWrapper|null = null;
  private downloadsStorage: StorageWrapper|null = null;
  private localLibraryStorage: StorageWrapper|null = null;
  private commentsStorage: StorageWrapper|null = null;

  private acquireEncryptionKeyWithRetry(): string | undefined {
    const first = getAirStorageEncryptionKey();
    if (first) {
      return first;
    }

    return getAirStorageEncryptionKey();
  }

  getConfigStorage() {
    if (!this.configStorage) {
      this.configStorage = new StorageWrapper(createMMKV({ id: 'config' }));
    }

    return this.configStorage;
  }

  resetCookies(): void {
    // Отметка должна пережить остановку процесса, даже если Keystore сейчас недоступен.
    const misc = this.getMiscStorage();
    const marked = misc.saveString(COOKIE_RESET, '1');
    this.cookiesStorage = null;
    try {
      const legacy = createMMKV({ id: 'cookies' });
      legacy.clearAll();
      const encryptionKey = this.acquireEncryptionKeyWithRetry();
      if (encryptionKey) {
        const encrypted = encryptedStore('cookies_enc', encryptionKey);
        encrypted.clearAll();
        if (!legacy.getAllKeys().length && !encrypted.getAllKeys().length) {
          misc.remove(COOKIE_RESET);

          return;
        }
      }
    } catch {
      // Повторяем очистку до чтения cookies при следующем запуске.
    }
    this.cookiesStorage = new FailClosedMemoryStore();
    if (!marked) {
      throw new Error('Unable to persist logout');
    }
  }

  getCookiesStorage() {
    if (!this.cookiesStorage && this.getMiscStorage().loadString(COOKIE_RESET)) {
      this.resetCookies();
    }
    if (!this.cookiesStorage) {
      const encryptionKey = this.acquireEncryptionKeyWithRetry();
      if (encryptionKey) {
        let encrypted: MMKV;
        try {
          encrypted = encryptedStore('cookies_enc', encryptionKey);
        } catch {
          this.cookiesStorage = new FailClosedMemoryStore();

          return this.cookiesStorage;
        }
        // Бесшовная одноразовая миграция сессии со старого незашифрованного MMKV ('cookies').
        // Старое хранилище очищается ТОЛЬКО после подтверждённой записи всех ключей.
        try {
          const legacy = createMMKV({ id: 'cookies' });
          const legacyKeys = legacy.getAllKeys();
          if (legacyKeys.length > 0) {
            let allMigrated = true;
            for (const key of legacyKeys) {
              if (!encrypted.contains(key)) {
                const value = legacy.getString(key);
                if (value === undefined) {
                  allMigrated = false;
                } else {
                  encrypted.set(key, value);
                  if (encrypted.getString(key) !== value) {
                    allMigrated = false;
                  }
                }
              }
            }
            if (allMigrated) {
              legacy.clearAll();
            }
          }
        } catch {
          // Сохраняем исходные данные в legacy при ошибке миграции
        }
        this.cookiesStorage = new StorageWrapper(encrypted);
      } else {
        this.cookiesStorage = new FailClosedMemoryStore();
      }
    }

    return this.cookiesStorage;
  }

  getSecureStorage(): StorageWrapper | FailClosedMemoryStore {
    if (!this.secureStorage) {
      const encryptionKey = this.acquireEncryptionKeyWithRetry();
      if (encryptionKey) {
        try {
          this.secureStorage = new StorageWrapper(encryptedStore('air_secure', encryptionKey));
        } catch {
          this.secureStorage = new FailClosedMemoryStore();
        }
      } else if (Platform.OS === 'android') {
        // Fail-closed: на Android без ключа Keystore секреты не пишутся на диск в открытом виде
        this.secureStorage = new FailClosedMemoryStore();
      } else {
        this.secureStorage = new StorageWrapper(createMMKV({ id: 'air_secure' }));
      }
    }

    return this.secureStorage;
  }

  // null означает отсутствие значения, undefined — ошибку доступа.
  readSecret(key: string): string | null | undefined {
    const store = this.getSecureStorage();
    if (store instanceof FailClosedMemoryStore) {
      return undefined;
    }

    try {
      return store.getMMKVInstance().getString(key) ?? null;
    } catch {
      return undefined;
    }
  }

  isSecureStorageAvailable(): boolean {
    const store = this.getSecureStorage();

    return !(store instanceof FailClosedMemoryStore);
  }

  getPlayerStorage() {
    if (!this.playerStorage) {
      this.playerStorage = new StorageWrapper(createMMKV({ id: 'player' }));
    }

    return this.playerStorage;
  }

  getMiscStorage() {
    if (!this.miscStorage) {
      this.miscStorage = new StorageWrapper(createMMKV({ id: 'misc' }));
    }

    return this.miscStorage;
  }

  getDownloadsStorage() {
    if (!this.downloadsStorage) {
      this.downloadsStorage = new StorageWrapper(createMMKV({ id: 'downloads' }));
    }

    return this.downloadsStorage;
  }

  getLocalLibraryStorage() {
    if (!this.localLibraryStorage) {
      this.localLibraryStorage = new StorageWrapper(createMMKV({ id: 'localLibrary' }));
    }

    return this.localLibraryStorage;
  }

  getCommentsStorage() {
    if (!this.commentsStorage) {
      this.commentsStorage = new StorageWrapper(createMMKV({ id: 'comments' }));
    }

    return this.commentsStorage;
  }
}

export const storage = new Storage();