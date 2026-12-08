import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useIsFocused } from '@react-navigation/native';
import type { SearchDestination } from '../discovery';
import {
  requestCurrentLocation,
  watchDeviceLocation,
  type LocationIssue,
} from '../services/location';
import { useForeground } from './useForeground';

type Value = {
  location: SearchDestination | null;
  pending: boolean;
  issue: LocationIssue | null;
  request: () => Promise<SearchDestination | null>;
  adopt: (location: SearchDestination) => void;
  clearIssue: () => void;
  subscribe: () => () => void;
};
const noop = () => {};
const Context = createContext<Value>({
  location: null,
  pending: false,
  issue: null,
  request: () => Promise.resolve(null),
  adopt: noop,
  clearIssue: noop,
  subscribe: () => noop,
});

export function DeviceLocationProvider({ children }: { children: ReactNode }) {
  const foreground = useForeground();
  const [consumers, setConsumers] = useState(0);
  const [location, setLocation] = useState<SearchDestination | null>(null);
  const [issue, setIssue] = useState<LocationIssue | null>(null);
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  const mounted = useRef(true);
  const requesting = useRef<Promise<SearchDestination | null> | null>(null);
  const subscribe = useCallback(() => {
    setConsumers((count) => count + 1);
    return () => setConsumers((count) => count - 1);
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const adopt = useCallback((position: SearchDestination) => {
    setLocation(position);
    setIssue(null);
    setRevision((value) => value + 1);
  }, []);
  const request = useCallback(() => {
    if (requesting.current) return requesting.current;
    setPending(true);
    const promise = requestCurrentLocation()
      .then((result) => {
        if (mounted.current) {
          setIssue(result.issue);
          if (result.destination) adopt(result.destination);
          else setLocation(null);
        }
        return result.destination;
      })
      .finally(() => {
        requesting.current = null;
        if (mounted.current) setPending(false);
      });
    requesting.current = promise;
    return promise;
  }, [adopt]);
  const observing = consumers > 0;
  useEffect(() => {
    if (!foreground || !observing) {
      setLocation(null);
      return;
    }
    let active = true;
    let stop: (() => void) | undefined;
    void watchDeviceLocation(
      (position) => {
        if (active) {
          setLocation(position);
          setIssue(null);
        }
      },
      () => {
        if (active) setLocation(null);
      },
    ).then((cleanup) => {
      if (active) stop = cleanup;
      else cleanup();
    });
    return () => {
      active = false;
      stop?.();
    };
  }, [foreground, observing, revision]);
  const clearIssue = useCallback(() => setIssue(null), []);
  const value = useMemo(
    () => ({
      location: foreground ? location : null,
      pending,
      issue,
      request,
      adopt,
      clearIssue,
      subscribe,
    }),
    [
      location,
      foreground,
      pending,
      issue,
      request,
      adopt,
      clearIssue,
      subscribe,
    ],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useDeviceLocation() {
  const value = useContext(Context);
  const focused = useIsFocused();
  useEffect(
    () => (focused ? value.subscribe() : undefined),
    [focused, value.subscribe],
  );
  return value;
}
