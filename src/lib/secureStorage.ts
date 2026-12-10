import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * OS Keychain / Keystore の 2KB 制限（特に iOS Keychain・一部 Android 環境）を安全に回避するため、
 * UTF-8 バイト長 1,800B 単位でチャンク分割＋世代管理して暗号化保存するアダプター。
 * - ネイティブ（Android / iOS）: expo-secure-store で暗号化保存し、既存 AsyncStorage 平文データは初回読込時に透過移行＆削除
 * - Web: expo-secure-store 非対応のため AsyncStorage（ブラウザ localStorage / SSR時は no-op）を使用
 */
export const SECURE_STORE_CHUNK_MAX_BYTES = 1800;

interface SecureStoreManifest {
  v: 1;
  /** 0 = インライン保存（d に値あり）、1以上 = チャンク数 */
  n: number;
  /** インライン保存時の本体データ */
  d?: string;
  /** チャンク保存時の世代番号（アトミック切替用） */
  g?: number;
}

const isWebSSR = Platform.OS === 'web' && typeof window === 'undefined';

function getSecureStoreOptions(): SecureStore.SecureStoreOptions {
  return {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  };
}

/**
 * expo-secure-store が許可するキー文字（[A-Za-z0-9._-]）へ可逆・衝突なしで変換する。
 */
export function toSecureStoreKey(rawKey: string): string {
  const encoded = rawKey.replace(/[^A-Za-z0-9.-]/g, (ch) => {
    if (ch === '_') return '__';
    const cp = ch.codePointAt(0) ?? 0;
    return `_x${cp.toString(16)}_`;
  });
  return `kotaeai.v1.${encoded}`;
}

export function utf8ByteLength(str: string): number {
  let bytes = 0;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      // サロゲートペア（4バイト UTF-8）
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

/**
 * サロゲートペアを分断せずに指定 UTF-8 バイト上限以下のチャンク配列へ分割する。
 */
export function splitStringByUtf8Bytes(
  value: string,
  maxBytes = SECURE_STORE_CHUNK_MAX_BYTES
): string[] {
  const limit = Math.max(16, maxBytes);
  if (value.length === 0) return [''];

  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;

  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    let charStr = value[i];
    let charBytes = 3;

    if (code <= 0x7f) {
      charBytes = 1;
    } else if (code <= 0x7ff) {
      charBytes = 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < value.length) {
      const next = value.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        charStr = value.slice(i, i + 2);
        charBytes = 4;
        i += 1;
      }
    }

    if (current.length > 0 && currentBytes + charBytes > limit) {
      chunks.push(current);
      current = charStr;
      currentBytes = charBytes;
    } else {
      current += charStr;
      currentBytes += charBytes;
    }
  }

  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks;
}

function makeChunkKey(baseKey: string, gen: number, index: number): string {
  return `${baseKey}.g${gen}.c${index}`;
}

function parseManifest(raw: string | null): SecureStoreManifest | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SecureStoreManifest>;
    if (parsed && parsed.v === 1 && typeof parsed.n === 'number' && Number.isInteger(parsed.n)) {
      if (parsed.n === 0 && typeof parsed.d === 'string') {
        return { v: 1, n: 0, d: parsed.d };
      }
      if (parsed.n > 0 && typeof parsed.g === 'number' && Number.isInteger(parsed.g)) {
        return { v: 1, n: parsed.n, g: parsed.g };
      }
    }
  } catch {
    // 破損データ・旧形式の場合は null
  }
  return null;
}

export interface SecureStorageBackend {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  deleteItem: (key: string) => Promise<void>;
}

export interface LegacyPlainStorage {
  getItem: (key: string) => Promise<string | null>;
  removeItem: (key: string) => Promise<void>;
}

/**
 * テスト容易性のため純粋なバックエンド注入で暗号化チャンク保存＋透過移行を提供するファクトリ。
 */
export function createMigratingSecureStorage(
  secure: SecureStorageBackend,
  legacy: LegacyPlainStorage,
  chunkMaxBytes = SECURE_STORE_CHUNK_MAX_BYTES
) {
  const safeSetRaw = async (storageKey: string, val: string): Promise<void> => {
    try {
      await secure.setItem(storageKey, val);
    } catch {
      // Android Keystore 鍵失効等からの1回限りの自動復旧リトライ
      try {
        await secure.deleteItem(storageKey);
      } catch {
        // ignore
      }
      await secure.setItem(storageKey, val);
    }
  };

  const deleteChunks = async (baseKey: string, gen: number, count: number): Promise<void> => {
    const tasks: Promise<void>[] = [];
    for (let i = 0; i < count; i++) {
      tasks.push(
        secure.deleteItem(makeChunkKey(baseKey, gen, i)).catch(() => {
          // 既に削除済みでも継続
        })
      );
    }
    await Promise.all(tasks);
  };

  const readFromSecure = async (key: string): Promise<string | null> => {
    const baseKey = toSecureStoreKey(key);
    let rawManifest: string | null = null;
    try {
      rawManifest = await secure.getItem(baseKey);
    } catch {
      return null;
    }

    const manifest = parseManifest(rawManifest);
    if (!manifest) return null;

    if (manifest.n === 0) {
      return manifest.d ?? null;
    }

    const gen = manifest.g ?? 0;
    try {
      const indices = Array.from({ length: manifest.n }, (_, i) => i);
      const parts = await Promise.all(
        indices.map((i) => secure.getItem(makeChunkKey(baseKey, gen, i)))
      );
      if (parts.some((p) => typeof p !== 'string')) {
        return null;
      }
      return (parts as string[]).join('');
    } catch {
      return null;
    }
  };

  const writeToSecure = async (key: string, value: string): Promise<void> => {
    const baseKey = toSecureStoreKey(key);
    let prevManifest: SecureStoreManifest | null = null;
    try {
      prevManifest = parseManifest(await secure.getItem(baseKey));
    } catch {
      prevManifest = null;
    }

    const inlinePayload = JSON.stringify({ v: 1, n: 0, d: value } satisfies SecureStoreManifest);
    if (utf8ByteLength(inlinePayload) <= chunkMaxBytes) {
      await safeSetRaw(baseKey, inlinePayload);
      if (prevManifest && prevManifest.n > 0 && typeof prevManifest.g === 'number') {
        await deleteChunks(baseKey, prevManifest.g, prevManifest.n);
      }
      return;
    }

    const chunks = splitStringByUtf8Bytes(value, chunkMaxBytes);
    const prevGen = prevManifest?.g ?? 0;
    const nextGen = (prevGen + 1) % 1_000_000;

    // 先に新世代の全チャンクを書き込み、完了後にマニフェストをアトミック切替する
    for (let i = 0; i < chunks.length; i++) {
      await safeSetRaw(makeChunkKey(baseKey, nextGen, i), chunks[i]);
    }

    const nextManifest = JSON.stringify({
      v: 1,
      n: chunks.length,
      g: nextGen,
    } satisfies SecureStoreManifest);
    await safeSetRaw(baseKey, nextManifest);

    if (prevManifest && prevManifest.n > 0 && typeof prevManifest.g === 'number') {
      await deleteChunks(baseKey, prevManifest.g, prevManifest.n);
    }
  };

  const removeFromSecure = async (key: string): Promise<void> => {
    const baseKey = toSecureStoreKey(key);
    let prevManifest: SecureStoreManifest | null = null;
    try {
      prevManifest = parseManifest(await secure.getItem(baseKey));
    } catch {
      prevManifest = null;
    }

    try {
      await secure.deleteItem(baseKey);
    } catch {
      // ignore
    }
    if (prevManifest && prevManifest.n > 0 && typeof prevManifest.g === 'number') {
      await deleteChunks(baseKey, prevManifest.g, prevManifest.n);
    }
  };

  return {
    async getItem(key: string): Promise<string | null> {
      const fromSecure = await readFromSecure(key);
      if (fromSecure !== null) {
        return fromSecure;
      }

      // 既存 AsyncStorage 平文データがあれば SecureStore へ透過移行し、成功後に平文を削除
      let legacyVal: string | null = null;
      try {
        legacyVal = await legacy.getItem(key);
      } catch {
        return null;
      }

      if (legacyVal === null) return null;

      try {
        await writeToSecure(key, legacyVal);
        await legacy.removeItem(key).catch(() => {});
      } catch {
        // 移行失敗時は平文を残したまま既存セッションを維持する
      }
      return legacyVal;
    },

    async setItem(key: string, value: string): Promise<void> {
      await writeToSecure(key, value);
      await legacy.removeItem(key).catch(() => {});
    },

    async removeItem(key: string): Promise<void> {
      await Promise.all([
        removeFromSecure(key),
        legacy.removeItem(key).catch(() => {}),
      ]);
    },
  };
}

const nativeSecureAdapter = createMigratingSecureStorage(
  {
    getItem: (key) => SecureStore.getItemAsync(key, getSecureStoreOptions()),
    setItem: (key, value) => SecureStore.setItemAsync(key, value, getSecureStoreOptions()),
    deleteItem: (key) => SecureStore.deleteItemAsync(key, getSecureStoreOptions()),
  },
  {
    getItem: (key) => AsyncStorage.getItem(key),
    removeItem: (key) => AsyncStorage.removeItem(key),
  }
);

export const secureStorageAdapter = {
  async getItem(key: string): Promise<string | null> {
    if (isWebSSR) return null;
    if (Platform.OS === 'web') {
      return AsyncStorage.getItem(key);
    }
    return nativeSecureAdapter.getItem(key);
  },

  async setItem(key: string, value: string): Promise<void> {
    if (isWebSSR) return;
    if (Platform.OS === 'web') {
      await AsyncStorage.setItem(key, value);
      return;
    }
    await nativeSecureAdapter.setItem(key, value);
  },

  async removeItem(key: string): Promise<void> {
    if (isWebSSR) return;
    if (Platform.OS === 'web') {
      await AsyncStorage.removeItem(key);
      return;
    }
    await nativeSecureAdapter.removeItem(key);
  },
};
