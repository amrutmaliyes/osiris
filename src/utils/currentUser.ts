import * as SecureStore from "@/platform/secureStore";
import { getUserByUsername, type UserData } from "./database";

export interface CurrentUserInfo {
  userId: number;
  username: string;
  name: string;
  role: string;
}

let cachedUser: CurrentUserInfo | null = null;
let cacheExpiry = 0;
const CACHE_TTL_MS = 30_000;

export const getCurrentUserInfo = async (): Promise<CurrentUserInfo | null> => {
  const now = Date.now();
  if (cachedUser && now < cacheExpiry) {
    return cachedUser;
  }

  const username = await SecureStore.getItemAsync("username");
  if (!username) {
    return null;
  }

  const user = (await getUserByUsername(username)) as UserData | null;
  if (!user?.id) {
    return null;
  }

  cachedUser = {
    userId: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
  };
  cacheExpiry = now + CACHE_TTL_MS;
  return cachedUser;
};

export const getCurrentUserId = async (): Promise<number | null> => {
  const user = await getCurrentUserInfo();
  return user?.userId ?? null;
};

export const clearCurrentUserCache = (): void => {
  cachedUser = null;
  cacheExpiry = 0;
};
