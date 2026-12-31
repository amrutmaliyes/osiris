import { useEffect, useState } from 'react';
import { appAlert } from '@/platform/alert';

const CHECK_URL = 'https://www.google.com/generate_204';
const CHECK_TIMEOUT = 5000;
const CHECK_INTERVAL = 15000;

function useInternetStatus() {
  const [isOnline, setIsOnline] = useState<boolean | null>(null);

  useEffect(() => {
    let isMounted = true;
    let timeoutId: ReturnType<typeof setTimeout>;

    const checkConnection = async () => {
      try {
        const controller = new AbortController();
        timeoutId = setTimeout(() => controller.abort(), CHECK_TIMEOUT);

        const response = await fetch(CHECK_URL, {
          method: 'HEAD',
          cache: 'no-store' as RequestCache,
          // Webview CORS: an opaque response still proves the network is reachable.
          mode: 'no-cors',
          signal: controller.signal,
        });

        if (!isMounted) return;
        
        const online = response.ok || response.status === 204 || response.type === 'opaque';
        setIsOnline(online);
        
        if (!online) {
          appAlert.warning(
            'No Internet Connection',
            'Please check your internet connection and try again.',
            [{ text: 'OK' }],
            { cancelable: false }
          );
        }
      } catch (error: unknown) {
        if (isMounted) {
          console.log('Connection check failed:', error instanceof Error ? error.message : 'Unknown error');
          setIsOnline(false);
        }
      } finally {
        clearTimeout(timeoutId);
      }
    };

    checkConnection();
    const intervalId = setInterval(checkConnection, CHECK_INTERVAL);

    return () => {
      isMounted = false;
      clearInterval(intervalId);
      clearTimeout(timeoutId);
    };
  }, []);

  return isOnline;
}

export default useInternetStatus;
