import { useCallback, useRef } from 'react';
import { appAlert } from '@/platform/alert';
import { useNavigate } from 'react-router-dom';
import { useApp } from '@/contexts/AppContext';
import { getActivationData, saveActivationData } from '@/utils/database';
import { logger } from '@/utils/logger';

const RESET_REASONS: Record<string, string> = {
  DEVICE_INACTIVE: 'This device has been deactivated by your administrator.',
  DEVICE_NOT_FOUND: 'This device is no longer recognized by the server.',
  PRODUCT_KEY_INACTIVE: 'This activation key has been reset by your administrator.',
  PRODUCT_KEY_EXPIRED: 'Your product key has expired.',
};

// Shared handler for server-side Reset or expiry (device- or key-level): clears local activation, alerts, redirects to re-activation. Returns whether it handled the code.
export function useDeviceResetGuard() {
  const navigate = useNavigate();
  const app = useApp();
  // Stable identity: callers list this in effect deps, and navigate/context callbacks change
  // on unrelated renders, which made the online browser reload (and lose its place).
  const latest = useRef({ navigate, ...app });
  latest.current = { navigate, ...app };

  return useCallback(async (code: string | undefined): Promise<boolean> => {
    const { navigate, deviceId, checkActivationStatus, setIsLoggedIn } = latest.current;
    const reason = code ? RESET_REASONS[code] : undefined;
    if (!reason) return false;

    logger.warn('Device reset detected, clearing local activation', { deviceId, code });

    const current = await getActivationData();
    if (current) {
      await saveActivationData({ ...current, isActive: false });
    }
    await setIsLoggedIn(false);
    await checkActivationStatus();

    const title = code === 'PRODUCT_KEY_EXPIRED' ? 'Product Key Expired' : 'Device Reset';
    appAlert.warning(title, `${reason} Please reactivate this device.`, [
      { text: 'OK', onPress: () => navigate('/activation-choice', { replace: true }) },
    ]);
    return true;
  }, []);
}
