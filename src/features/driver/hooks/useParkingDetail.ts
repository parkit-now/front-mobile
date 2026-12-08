import { useCallback, useEffect, useState } from 'react';
import type { ParkingLot } from '../mock';
import { fetchParkingDetail } from '../services/driver';
import { useDriverData } from './useDriverData';

export function useParkingDetail(parkingId: string, accessToken: string) {
  const { activeVehicle } = useDriverData();
  const activeVehicleId = activeVehicle?.id;
  const key = JSON.stringify([parkingId, accessToken, activeVehicleId]);
  const [resultKey, setResultKey] = useState('');
  const [parking, setParking] = useState<ParkingLot | null>(null);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let active = true;
    setStatus('loading');
    void fetchParkingDetail(parkingId, accessToken, activeVehicleId)
      .then((row) => {
        if (!active) return;
        setParking(row);
        setResultKey(key);
        setStatus('success');
      })
      .catch(() => {
        if (!active) return;
        setStatus('error');
      });
    return () => {
      active = false;
    };
  }, [accessToken, parkingId, retryKey, activeVehicleId, key]);

  const retry = useCallback(() => {
    setRetryKey((current) => current + 1);
  }, []);

  return {
    parking: resultKey === key ? parking : null,
    status:
      resultKey === key ? status : status === 'error' ? 'error' : 'loading',
    retry,
  };
}
