import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeParking } from '../testFixtures';
import { useNearbyParkings } from './useNearbyParkings';
import { useParkingDetail } from './useParkingDetail';
const state = vi.hoisted(() => ({ category: 'car' }));
const api = vi.hoisted(() => ({
  fetchNearbyParkings: vi.fn(),
  fetchParkingDetail: vi.fn(),
}));
vi.mock('./useDriverData', () => ({
  useDriverData: () => ({ activeVehicle: { id: state.category } }),
}));
vi.mock('../services/driver', () => api);
const center = { latitude: -34.6, longitude: -58.4 };
describe('category-aware discovery', () => {
  beforeEach(() => {
    state.category = 'car';
    vi.resetAllMocks();
  });
  it('retains the destination and ignores an old category response', async () => {
    let old!: (rows: ReturnType<typeof makeParking>[]) => void;
    api.fetchNearbyParkings.mockReturnValueOnce(
      new Promise((resolve) => {
        old = resolve;
      }),
    );
    const { result, rerender } = renderHook(() =>
      useNearbyParkings(center, 'token'),
    );
    api.fetchNearbyParkings.mockResolvedValueOnce([
      makeParking({ id: 'suv-lot', hourlyPriceArs: 3000 }),
    ]);
    state.category = 'suv';
    rerender();
    expect(result.current.parkings).toEqual([]);
    await waitFor(() => expect(result.current.parkings[0]?.id).toBe('suv-lot'));
    await act(async () => {
      old([makeParking({ id: 'old-car-lot' })]);
      await Promise.resolve();
    });
    expect(result.current.parkings[0]?.id).toBe('suv-lot');
    expect(api.fetchNearbyParkings).toHaveBeenLastCalledWith(
      center,
      'token',
      'suv',
    );
  });
  it('clears the previous price immediately and does not expose it after a detail error', async () => {
    api.fetchParkingDetail.mockResolvedValueOnce(makeParking());
    const { result, rerender } = renderHook(() =>
      useParkingDetail('p-1', 'token'),
    );
    await waitFor(() =>
      expect(result.current.parking?.hourlyPriceArs).toBe(1500),
    );
    api.fetchParkingDetail.mockRejectedValueOnce(new Error('offline'));
    state.category = 'pickup';
    rerender();
    expect(result.current.parking).toBeNull();
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.parking).toBeNull();
  });
});
