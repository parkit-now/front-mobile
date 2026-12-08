import { useCallback, useEffect, useState } from 'react';
import type { Coordinate } from '../geo';
import type { SearchDestination } from '../discovery';
import type { ParkingLot } from '../mock';
import { searchDestinationSuggestions } from '../services/destinations';
import type { SearchProvider } from '../services/searchDiagnostics';
import { useDriverData } from './useDriverData';

type SearchStatus = 'idle' | 'loading' | 'success' | 'error';

type DestinationSearchState = {
  status: SearchStatus;
  places: SearchDestination[];
  results: SearchDestination[];
  parkings: ParkingLot[];
  failedProviders: SearchProvider[];
  retry: () => void;
};

const SEARCH_DEBOUNCE_MS = 300;

export function useDestinationSearch(
  query: string,
  accessToken: string,
  coords?: Coordinate,
): DestinationSearchState {
  const { activeVehicle } = useDriverData();
  const activeVehicleId = activeVehicle?.id;
  const [status, setStatus] = useState<SearchStatus>('idle');
  const [places, setPlaces] = useState<SearchDestination[]>([]);
  const [results, setResults] = useState<SearchDestination[]>([]);
  const [parkings, setParkings] = useState<ParkingLot[]>([]);
  const [failedProviders, setFailedProviders] = useState<SearchProvider[]>([]);
  const [resultKey, setResultKey] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const latitude = coords?.latitude;
  const longitude = coords?.longitude;
  const searchKey = JSON.stringify([
    query,
    accessToken,
    latitude,
    longitude,
    activeVehicleId,
  ]);

  useEffect(() => {
    if (query.trim().length < 3) {
      setStatus('idle');
      setPlaces([]);
      setResults([]);
      setParkings([]);
      setFailedProviders([]);
      return;
    }

    let active = true;
    setStatus('loading');
    const timeout = setTimeout(() => {
      const point =
        latitude !== undefined && longitude !== undefined
          ? { latitude, longitude }
          : undefined;
      void searchDestinationSuggestions(
        query,
        accessToken,
        point,
        activeVehicleId,
      )
        .then((suggestions) => {
          if (!active) return;
          setPlaces(suggestions.places);
          setFailedProviders(suggestions.failedProviders ?? []);
          setResultKey(searchKey);
          setResults(suggestions.addresses);
          setParkings(suggestions.parkings);
          setStatus('success');
        })
        .catch(() => {
          if (!active) return;
          setPlaces([]);
          setResults([]);
          setParkings([]);
          setFailedProviders([]);
          setResultKey(searchKey);
          setStatus('error');
        });
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [
    query,
    accessToken,
    latitude,
    longitude,
    retryKey,
    searchKey,
    activeVehicleId,
  ]);

  const retry = useCallback(() => {
    setRetryKey((current) => current + 1);
  }, []);

  const current = resultKey === searchKey;
  return {
    status,
    places: current ? places : [],
    results: current ? results : [],
    parkings: current ? parkings : [],
    failedProviders: current ? failedProviders : [],
    retry,
  };
}
