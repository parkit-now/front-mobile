import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toCurrentLocationDestination } from '../discovery';
import { DeviceLocationProvider, useDeviceLocation } from './useDeviceLocation';

const state = vi.hoisted(() => ({ foreground: true, focused: true }));
const service = vi.hoisted(() => ({
  watchDeviceLocation: vi.fn(),
  requestCurrentLocation: vi.fn(),
}));
vi.mock('./useForeground', () => ({ useForeground: () => state.foreground }));
vi.mock('@react-navigation/native', () => ({
  useIsFocused: () => state.focused,
}));
vi.mock('../services/location', () => service);
const here = toCurrentLocationDestination({
  latitude: -34.6,
  longitude: -58.4,
});
const wrapper = ({ children }: { children: ReactNode }) => (
  <DeviceLocationProvider>{children}</DeviceLocationProvider>
);

describe('ubicación compartida', () => {
  beforeEach(() => {
    Object.assign(state, { foreground: true, focused: true });
    vi.resetAllMocks();
    service.watchDeviceLocation.mockResolvedValue(() => {});
  });
  it('comparte un solo seguimiento entre consumidores y lo detiene al salir', async () => {
    const stop = vi.fn();
    service.watchDeviceLocation.mockResolvedValue(stop);
    const { result, unmount } = renderHook(
      () => [useDeviceLocation(), useDeviceLocation()],
      { wrapper },
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(service.watchDeviceLocation).toHaveBeenCalledTimes(1);
    const publish = service.watchDeviceLocation.mock.calls[0][0] as (
      value: typeof here,
    ) => void;
    act(() => publish(here));
    expect(result.current[0].location).toEqual(here);
    expect(result.current[1].location).toEqual(here);
    unmount();
    expect(stop).toHaveBeenCalledTimes(1);
  });
  it('no pide permiso por sí solo y descarta ubicaciones tras salir de primer plano', async () => {
    const stop = vi.fn();
    service.watchDeviceLocation.mockResolvedValue(stop);
    const { result, rerender } = renderHook(() => useDeviceLocation(), {
      wrapper,
    });
    await act(async () => {
      await Promise.resolve();
    });
    const publish = service.watchDeviceLocation.mock.calls[0][0] as (
      value: typeof here,
    ) => void;
    act(() => publish(here));
    expect(service.requestCurrentLocation).not.toHaveBeenCalled();
    state.foreground = false;
    rerender();
    expect(result.current.location).toBeNull();
    expect(stop).toHaveBeenCalled();
    act(() => publish(here));
    state.foreground = true;
    rerender();
    expect(result.current.location).toBeNull();
    await act(async () => {
      await Promise.resolve();
    });
    expect(service.watchDeviceLocation).toHaveBeenCalledTimes(2);
  });
  it('solicita permiso solo al activar y conserva el motivo del rechazo', async () => {
    service.requestCurrentLocation.mockResolvedValue({
      destination: null,
      issue: { kind: 'permission-denied', canAskAgain: false },
    });
    const { result } = renderHook(() => useDeviceLocation(), { wrapper });
    await act(async () => {
      await result.current.request();
    });
    expect(result.current.location).toBeNull();
    expect(result.current.issue?.kind).toBe('permission-denied');
    act(() => result.current.clearIssue());
    expect(result.current.issue).toBeNull();
  });
});
