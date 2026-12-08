import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeParking } from '../testFixtures';
import { useParkingDetail } from './useParkingDetail';

const state = vi.hoisted(() => ({
  focused: true,
  foreground: true,
  vehicleId: 'v1',
}));
const fetchDetail = vi.hoisted(() => vi.fn());
vi.mock('@react-navigation/native', () => ({
  useIsFocused: () => state.focused,
}));
vi.mock('./useForeground', () => ({ useForeground: () => state.foreground }));
vi.mock('./useDriverData', () => ({
  useDriverData: () => ({ activeVehicle: { id: state.vehicleId } }),
}));
vi.mock('../services/driver', () => ({ fetchParkingDetail: fetchDetail }));

const flush = () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
describe('refresco del detalle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.assign(state, { focused: true, foreground: true, vehicleId: 'v1' });
    fetchDetail.mockReset().mockResolvedValue(makeParking());
  });
  afterEach(() => vi.useRealTimers());

  it('refresca a los 30 s sin vaciar datos y conserva la hora ante errores', async () => {
    const { result } = renderHook(() => useParkingDetail('p1', 'token'));
    await flush();
    const updatedAt = result.current.updatedAt;
    expect(result.current.fresh).toBe(true);
    fetchDetail.mockRejectedValueOnce(new Error('offline'));
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(result.current.status).toBe('error');
    expect(result.current.parking?.availableSpots).toBe(12);
    expect(result.current.updatedAt).toBe(updatedAt);
    expect(result.current.fresh).toBe(false);
    act(() => result.current.retry());
    await flush();
    expect(result.current.status).toBe('success');
    expect(result.current.fresh).toBe(true);
  });

  it('pausa fuera de foco y en segundo plano y refresca al volver', async () => {
    const { result, rerender, unmount } = renderHook(() =>
      useParkingDetail('p1', 'token'),
    );
    await flush();
    state.focused = false;
    rerender();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(fetchDetail).toHaveBeenCalledTimes(1);
    expect(result.current.fresh).toBe(false);
    state.focused = true;
    rerender();
    await flush();
    expect(fetchDetail).toHaveBeenCalledTimes(2);
    state.foreground = false;
    rerender();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(fetchDetail).toHaveBeenCalledTimes(2);
    state.foreground = true;
    rerender();
    await flush();
    expect(fetchDetail).toHaveBeenCalledTimes(3);
    unmount();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(fetchDetail).toHaveBeenCalledTimes(3);
  });

  it('no superpone solicitudes y descarta la respuesta del vehículo anterior', async () => {
    let resolveOld!: (parking: ReturnType<typeof makeParking>) => void;
    fetchDetail.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveOld = resolve;
      }),
    );
    const { result, rerender } = renderHook(() =>
      useParkingDetail('p1', 'token'),
    );
    act(() => result.current.retry());
    state.vehicleId = 'v2';
    rerender();
    await act(() => vi.advanceTimersByTimeAsync(90_000));
    expect(fetchDetail).toHaveBeenCalledTimes(1);
    expect(result.current.parking).toBeNull();
    fetchDetail.mockResolvedValueOnce(makeParking({ hourlyPriceArs: 5000 }));
    await act(async () => {
      resolveOld(makeParking());
      await Promise.resolve();
    });
    expect(fetchDetail).toHaveBeenCalledTimes(2);
    expect(fetchDetail).toHaveBeenLastCalledWith('p1', 'token', 'v2');
    expect(result.current.parking?.hourlyPriceArs).toBe(5000);
  });

  it('no inventa un dato inicial si la primera consulta falla', async () => {
    fetchDetail.mockRejectedValueOnce(new Error('offline'));
    const { result } = renderHook(() => useParkingDetail('p1', 'token'));
    await flush();
    expect(result.current.parking).toBeNull();
    expect(result.current.updatedAt).toBeNull();
    expect(result.current.fresh).toBe(false);
  });
});
