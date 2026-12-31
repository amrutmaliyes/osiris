import * as SecureStore from "@/platform/secureStore";
import { useEffect, useState } from "react";
import type { Person } from "@/services/api";
import { getActivationData, getSetting, getUserByUsername, personUsername, saveUser, setSetting, type UserData } from "./database";

export interface CurrentUserInfo {
  userId: number;
  username: string;
  name: string;
  role: string;
}

let cachedUser: CurrentUserInfo | null = null;
let cacheExpiry = 0;
const CACHE_TTL_MS = 30_000;

// ── The teacher or student using this shared device, on top of the device's own login ──
const PERSON_KEY = "current_person";
const PEOPLE_SIGN_IN_KEY = "people_sign_in";
const listeners = new Set<() => void>();
const changed = () => {
  cachedUser = null;
  cacheExpiry = 0;
  listeners.forEach((l) => l());
};
const today = () => new Date().toDateString();

/** Lasts until sign-out, the end of the day or a new activation key, so nobody's lessons are recorded under yesterday's class. */
export const getCurrentPerson = async (): Promise<Person | null> => {
  const saved = await getSetting(PERSON_KEY);
  if (!saved) return null;
  const { day, productKey, ...person } = JSON.parse(saved);
  return day === today() && productKey === (await getActivationData())?.activationCode ? person : null;
};

export const setCurrentPerson = async (person: Person | null): Promise<void> => {
  if (person) {
    // Never used to log in: the password is random and is not kept anywhere else.
    const password = `${Math.random()}${Math.random()}`;
    if (!(await saveUser({ username: personUsername(person.person_id), name: person.name, role: "Person", password })))
      throw new Error("Could not save the person on this device");
  }
  const productKey = (await getActivationData())?.activationCode;
  await setSetting(PERSON_KEY, person ? JSON.stringify({ ...person, day: today(), productKey }) : "");
  changed();
};

/** Whether this school has set up people; the server says so on every sync. */
export const isPeopleSignInOn = async () => (await getSetting(PEOPLE_SIGN_IN_KEY)) === "1";
export const setPeopleSignIn = async (on: boolean): Promise<void> => {
  if ((await isPeopleSignInOn()) === on) return;
  await setSetting(PEOPLE_SIGN_IN_KEY, on ? "1" : "0");
  changed();
};

/** Runs `load` now, whenever someone signs in or out, and when the app comes back (maybe on another day). */
export function useOnUserChange<T>(load: () => Promise<T>): T | null {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    let current = true;
    const run = () => { load().then((v) => { if (current) setValue(v); }).catch(() => undefined); };
    run();
    listeners.add(run);
    const onVisibility = () => { if (document.visibilityState === "visible") changed(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      current = false;
      listeners.delete(run);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [load]);
  return value;
}

export const getCurrentUserInfo = async (): Promise<CurrentUserInfo | null> => {
  const now = Date.now();
  if (cachedUser && now < cacheExpiry) {
    return cachedUser;
  }

  const person = await getCurrentPerson();
  const username = person ? personUsername(person.person_id) : await SecureStore.getItemAsync("username");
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

/** Whose progress is being recorded right now. Follows sign-ins without remounting the screen. */
export const useCurrentUserId = (): number | null => useOnUserChange(getCurrentUserId);
