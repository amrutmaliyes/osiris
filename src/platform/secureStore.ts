// expo-secure-store-shaped key/value store. The desktop webview's storage is
// private to this app, which matches how mobile uses it (session flags, prefs).
const KEY = (k: string) => `secure:${k}`;

export const getItemAsync = async (key: string): Promise<string | null> => {
  try { return localStorage.getItem(KEY(key)); } catch { return null; }
};
export const setItemAsync = async (key: string, value: string): Promise<void> => {
  localStorage.setItem(KEY(key), value);
};
export const deleteItemAsync = async (key: string): Promise<void> => {
  localStorage.removeItem(KEY(key));
};
