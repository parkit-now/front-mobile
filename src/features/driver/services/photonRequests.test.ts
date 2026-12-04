import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPhotonSearch } from './photon';
import type { SearchDestination } from '../discovery';

afterEach(() => vi.useRealTimers());

describe('Photon request budget', () => {
  it('reutiliza solicitudes en curso y cachea durante cinco minutos', async () => {
    vi.useFakeTimers();
    const request = vi.fn<(query: string) => Promise<SearchDestination[]>>(() =>
      Promise.resolve([]),
    );
    const search = createPhotonSearch(request);
    const first = search(' Obelisco ');
    expect(search('obelisco')).toBe(first);
    await first;
    await search('OBELISCO');
    expect(request).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(300000);
    await search('Obelisco');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('espacia solicitudes y omite consultas intermedias mientras se escribe', async () => {
    vi.useFakeTimers();
    const request = vi.fn<(query: string) => Promise<SearchDestination[]>>(() =>
      Promise.resolve([]),
    );
    const search = createPhotonSearch(request);
    await search('obe');
    const stale = search('obelis');
    const current = search('obelisco');
    expect(search('OBELISCO')).toBe(current);
    await vi.advanceTimersByTimeAsync(999);
    expect(request).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await Promise.all([stale, current]);
    expect(request.mock.calls.map(([query]) => query)).toEqual([
      'obe',
      'obelisco',
    ]);
  });

  it('una consulta cacheada invalida otra que todavia esperaba enviar', async () => {
    vi.useFakeTimers();
    const request = vi.fn<(query: string) => Promise<SearchDestination[]>>(() =>
      Promise.resolve([]),
    );
    const search = createPhotonSearch(request);
    await search('Obelisco');
    const stale = search('Colon');
    await search('Obelisco');
    await vi.advanceTimersByTimeAsync(1000);
    await stale;
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('no cachea fallos y permite reintentar respetando el intervalo', async () => {
    vi.useFakeTimers();
    const request = vi
      .fn()
      .mockRejectedValueOnce(new Error('403'))
      .mockResolvedValue([]);
    const search = createPhotonSearch(request);
    await expect(search('Obelisco')).rejects.toThrow('403');
    const retry = search('Obelisco');
    await vi.advanceTimersByTimeAsync(1000);
    await expect(retry).resolves.toEqual([]);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('limita a treinta consultas en memoria', async () => {
    vi.useFakeTimers();
    const request = vi.fn<(query: string) => Promise<SearchDestination[]>>(() =>
      Promise.resolve([]),
    );
    const search = createPhotonSearch(request);
    for (let i = 0; i < 31; i++) {
      const result = search(`Lugar ${i}`);
      await vi.advanceTimersByTimeAsync(1000);
      await result;
    }
    await search('Lugar 0');
    expect(request).toHaveBeenCalledTimes(32);
  });
});
