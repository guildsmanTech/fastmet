import * as SecureStore from "expo-secure-store";
import { PersistStorage, StorageValue } from "zustand/middleware";
import { clearKeychainOnFreshInstall } from "./reinstallGuard";

/**
 * zustand persist storage on SecureStore. SecureStore warns above 2048 bytes
 * per value, so the state is saved as two entries: `<name>.auth` holds the
 * `secretKeys` (tokens) and `<name>.data` holds the rest plus the version.
 */
export const createSecureStorage = <T extends object>(
  secretKeys: readonly (keyof T)[],
): PersistStorage<T> => {
  const authKey = (name: string) => `${name}.auth`;
  const dataKey = (name: string) => `${name}.data`;

  // persist calls setItem on every store update; skip entries that didn't change.
  const lastWritten = new Map<string, string>();

  const read = async (key: string) => {
    const value = await SecureStore.getItemAsync(key);
    return value ? JSON.parse(value) : null;
  };

  const write = async (key: string, json: string): Promise<boolean> => {
    if (lastWritten.get(key) === json) return true;
    lastWritten.set(key, json);
    try {
      await SecureStore.setItemAsync(key, json);
      return true;
    } catch (error) {
      if (lastWritten.get(key) === json) lastWritten.delete(key);
      console.error("SecureStore setItem error:", error);
      return false;
    }
  };

  const save = async (name: string, value: StorageValue<T>) => {
    const auth: Record<string, unknown> = {};
    const rest: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value.state)) {
      (secretKeys.includes(key as keyof T) ? auth : rest)[key] = v;
    }
    const results = await Promise.all([
      write(authKey(name), JSON.stringify(auth)),
      write(
        dataKey(name),
        JSON.stringify({ state: rest, version: value.version }),
      ),
    ]);
    return results.every(Boolean);
  };

  return {
    getItem: async (name) => {
      try {
        // iOS: drop Keychain entries a deleted install left behind before
        // reading them (no-op on Android).
        await clearKeychainOnFreshInstall();
        const [auth, data] = await Promise.all([
          read(authKey(name)),
          read(dataKey(name)),
        ]);
        if (auth || data) {
          return { state: { ...data?.state, ...auth }, version: data?.version };
        }

        // Builds before the split saved everything under `name`. Move it to
        // the split keys, and drop it only once they are written. Safe to
        // remove when no install predates the split.
        const legacy: StorageValue<T> | null = await read(name);
        if (legacy && (await save(name, legacy))) {
          await SecureStore.deleteItemAsync(name).catch(() => {});
        }
        return legacy;
      } catch (error) {
        console.error("SecureStore getItem error:", error);
        return null;
      }
    },
    setItem: async (name, value) => {
      // Never write before that cleanup, or it could delete the write.
      await clearKeychainOnFreshInstall();
      await save(name, value);
    },
    removeItem: async (name) => {
      const keys = [authKey(name), dataKey(name), name];
      keys.forEach((key) => lastWritten.delete(key));
      try {
        await Promise.all(keys.map((key) => SecureStore.deleteItemAsync(key)));
      } catch (error) {
        console.error("SecureStore removeItem error:", error);
      }
    },
  };
};
