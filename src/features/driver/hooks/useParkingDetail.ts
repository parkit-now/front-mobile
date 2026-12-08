import { useCallback, useEffect, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import type { ParkingLot } from '../mock';
import { fetchParkingDetail } from '../services/driver';
import { useDriverData } from './useDriverData';
import { useForeground } from './useForeground';

export const PARKING_REFRESH_MS = 30_000;

export function useParkingDetail(parkingId: string, accessToken: string) {
  const { activeVehicle } = useDriverData();
  const focused = useIsFocused();
  const foreground = useForeground();
  const enabled = focused && foreground;
  const activeVehicleId = activeVehicle?.id;
  const key = JSON.stringify([parkingId, accessToken, activeVehicleId]);
  const [result, setResult] = useState<{
    key: string;
    parking: ParkingLot;
    updatedAt: number;
  } | null>(null);
  const [failureKey, setFailureKey] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [fresh, setFresh] = useState(false);
  const inFlight = useRef<Promise<void> | null>(null);

  useEffect(() => {
    setFresh(false);
    if (!enabled) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async () => {
      // Refocus and vehicle changes wait for the preceding request to settle.
      if (inFlight.current) await inFlight.current;
      if (!active) return;
      const operation = (async () => {
        try {
          const parking = await fetchParkingDetail(
            parkingId,
            accessToken,
            activeVehicleId,
          );
          if (!active) return;
          setResult({ key, parking, updatedAt: Date.now() });
          setFailureKey(null);
          setFresh(true);
        } catch {
          if (!active) return;
          setFailureKey(key);
          setFresh(false);
        }
      })();
      inFlight.current = operation;
      await operation;
      if (inFlight.current === operation) inFlight.current = null;
      if (active)
        timer = setTimeout(() => {
          setFresh(false);
          void run();
        }, PARKING_REFRESH_MS);
    };
    void run();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [accessToken, parkingId, retryKey, activeVehicleId, key, enabled]);

  const retry = useCallback(() => setRetryKey((current) => current + 1), []);
  const current = result?.key === key ? result : null;
  return {
    parking: current?.parking ?? null,
    status:
      failureKey === key
        ? ('error' as const)
        : current
          ? ('success' as const)
          : ('loading' as const),
    updatedAt: current?.updatedAt ?? null,
    fresh: enabled && fresh && !!current,
    retry,
  };
}
