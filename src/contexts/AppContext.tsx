import { invoke } from "@tauri-apps/api/core";
import * as SecureStore from "@/platform/secureStore";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ActivationData, getActivationData, getEnabledFeatures, getPartnerDetails, isAppActivated, PartnerDetails } from "../utils/database";
import { getInstitutionLogo } from "../utils/institutionLogo";
import { logger } from "../utils/logger";

type AppContextType = {
  isLoading: boolean;
  isActivated: boolean;
  isExpired: boolean;
  isLoggedIn: boolean;
  isOnline: boolean;
  toggleOnlineStatus: (value: boolean) => void;
  setIsLoggedIn: (loggedIn: boolean) => Promise<void>;
  deviceInfo: ActivationData | null;
  deviceId: string;
  partnerDetails: PartnerDetails | null;
  /** null = never synced (treat as "show everything"); otherwise the resolved enabled feature keys. */
  enabledFeatures: string[] | null;
  checkActivationStatus: () => Promise<void>;
  /** The logo picked in Settings → Profile; null shows the default header. */
  institutionLogo: string | null;
  setInstitutionLogo: (uri: string | null) => void;
};

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider = ({ children }: { children: React.ReactNode }) => {
  const [isLoading, setIsLoading] = useState(true);
  const [isActivated, setIsActivated] = useState(false);
  const [isExpired, setIsExpired] = useState(false);
  const [isLoggedIn, setIsLoggedInState] = useState(false);
  const [isOnline, setIsOnline] = useState(() => localStorage.getItem('secure:online_mode') === 'true');
  const [deviceInfo, setDeviceInfo] = useState<ActivationData | null>(null);
  const [deviceId, setDeviceId] = useState('');
  const [partnerDetails, setPartnerDetails] = useState<PartnerDetails | null>(null);
  const [enabledFeatures, setEnabledFeatures] = useState<string[] | null>(null);
  const [institutionLogo, setInstitutionLogo] = useState<string | null>(null);

  useEffect(() => {
    getInstitutionLogo()
      .then(setInstitutionLogo)
      .catch((error) => logger.warn('Failed to load institution logo', { message: String(error) }));
  }, []);

  useEffect(() => {
    const initDeviceId = async () => {
      try {
        let id = await SecureStore.getItemAsync('device_id');
        
        if (!id) {
          // Desktop hardware identity: the MAC address (mobile uses the Android ID).
          const macId = await invoke<string>('get_mac_address').catch(() => '');
          id = macId || `device-${Date.now()}`;
          if (id) {
            await SecureStore.setItemAsync('device_id', id);
          } else {
            id = `device-${Date.now()}`;
            await SecureStore.setItemAsync('device_id', id);
          }
        }
        
        if (id) {
          setDeviceId(id);
        } else {
          const fallbackId = `fallback-${Math.random().toString(36).substring(7)}`;
          setDeviceId(fallbackId);
        }
      } catch (error) {
        logger.error('Error initializing device ID', { message: error instanceof Error ? error.message : String(error) });
        setDeviceId(`fallback-${Math.random().toString(36).substring(7)}`);
      }
    };

    initDeviceId();
  }, []);

  const toggleOnlineStatus = useCallback((value: boolean) => {
    setIsOnline(value);
    void SecureStore.setItemAsync('online_mode', String(value));
  }, []);

  const checkActivationStatus = useCallback(async () => {
    try {
      setIsLoading(true);

      const activated = await isAppActivated();
      setIsActivated(activated);
      logger.debug('checkActivationStatus', { activated });

      if (activated) {
        const activationData = await getActivationData();

        if (activationData) {
          setDeviceInfo(activationData);
          setPartnerDetails(await getPartnerDetails());
          setEnabledFeatures(await getEnabledFeatures());

          if (activationData.expiresAt) {
            const expiryDate = new Date(activationData.expiresAt);
            const now = new Date();
            const isExpired = expiryDate < now;
            setIsExpired(isExpired);

            if (isExpired) {
              logger.warn('Activation expired — logging out locally', { expiresAt: activationData.expiresAt });
              await SecureStore.deleteItemAsync('user_logged_in');
              setIsLoggedInState(false);
              return;
            }
          }

          const isUserLoggedIn = await SecureStore.getItemAsync('user_logged_in');
          setIsLoggedInState(isUserLoggedIn === 'true');
        }
      } else {
        setIsExpired(false);
        setIsLoggedInState(false);
        await SecureStore.deleteItemAsync('user_logged_in');
      }
    } catch (error) {
      logger.error('Error checking activation status', { message: error instanceof Error ? error.message : String(error) });
    } finally {
      setIsLoading(false);
    }
  }, []);

  const setIsLoggedIn = useCallback(async (loggedIn: boolean) => {
    logger.info(loggedIn ? 'User logged in' : 'User logged out');
    setIsLoggedInState(loggedIn);

    if (loggedIn) {
      await SecureStore.setItemAsync('user_logged_in', 'true');
    } else {
      await SecureStore.deleteItemAsync('user_logged_in');
    }
  }, []);
  
  const contextValue = useMemo(() => ({
    isLoading,
    isActivated,
    isExpired,
    isLoggedIn,
    isOnline,
    toggleOnlineStatus,
    setIsLoggedIn,
    deviceInfo,
    deviceId,
    partnerDetails,
    enabledFeatures,
    checkActivationStatus,
    institutionLogo,
    setInstitutionLogo,
  }), [
    isLoading,
    isActivated,
    isExpired,
    isLoggedIn,
    isOnline,
    toggleOnlineStatus,
    setIsLoggedIn,
    deviceInfo,
    deviceId,
    partnerDetails,
    enabledFeatures,
    checkActivationStatus,
    institutionLogo,
  ]);

  useEffect(() => {
    if (deviceId) {
      checkActivationStatus();
    }
  }, [deviceId, checkActivationStatus]);

  return (
    <AppContext.Provider value={contextValue}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = (): AppContextType => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};

export default AppContext;
