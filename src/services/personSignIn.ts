import * as SecureStore from '@/platform/secureStore';
import { getApiErrorCode, progressService, type Person } from '@/services/api';
import { setCurrentPerson } from '@/utils/currentUser';
import { getActivationData } from '@/utils/database';

export type SignInResult = 'ok' | 'wrong' | 'locked' | 'needs-internet' | 'failed';

// Whoever signed in online here before can do so again offline. The PIN sits in the system's
// app-private store, like the remembered login. SecureStore names allow only letters, digits, ". - _".
const storeKey = (productKey: string, id: string) =>
  `person_${productKey}_${Array.from(id.toLowerCase(), (c) => c.codePointAt(0)!.toString(16)).join('-')}`;

const MAX_WRONG = 5;
const LOCK_MS = 15 * 60 * 1000;
// ponytail: the offline limit resets when the app restarts; the server's own limit doesn't.
const wrong = new Map<string, number[]>();

export const signInPerson = async (id: string, pin: string): Promise<SignInResult> => {
  const activation = await getActivationData();
  if (!activation?.deviceId) return 'failed';
  const key = storeKey(activation.activationCode, id);
  const result = await progressService.signInPerson({ device_id: activation.deviceId, product_key: activation.activationCode, id, pin });

  let person: Person | undefined = result.data;
  if (person) {
    await SecureStore.setItemAsync(key, JSON.stringify({ pin, person }));
  } else {
    // An error code means the server answered, and its answer stands.
    const code = getApiErrorCode(result.error);
    if (code === 'INVALID_SIGN_IN') {
      await SecureStore.deleteItemAsync(key); // removed, or the PIN was changed
      return 'wrong';
    }
    if (code === 'TOO_MANY_ATTEMPTS') return 'locked';
    if (code) return 'failed';

    const saved = await SecureStore.getItemAsync(key);
    if (!saved) return 'needs-internet';
    const recent = (wrong.get(key) ?? []).filter((t) => Date.now() - t < LOCK_MS);
    if (recent.length >= MAX_WRONG) return 'locked';
    const known: { pin: string; person: Person } = JSON.parse(saved);
    if (known.pin !== pin) {
      wrong.set(key, [...recent, Date.now()]);
      return 'wrong';
    }
    person = known.person;
  }
  wrong.delete(key);
  await setCurrentPerson(person);
  return 'ok';
};
