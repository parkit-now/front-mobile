import { afterEach, describe, expect, it, vi } from 'vitest';
import { Platform } from 'react-native';
import { createPhotonSearch } from './photon';
import { searchGeorefAddresses } from './georef';
const originalPlatform = Platform.OS;

afterEach(() => {
  Platform.OS = originalPlatform;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
describe('destination provider requests', () => {
  it.each([() => createPhotonSearch(), () => searchGeorefAddresses])(
    'aborta solicitudes que exceden seis segundos',
    async (createSearch) => {
      const search = createSearch();
      vi.useFakeTimers();
      const fetchMock = vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () =>
              reject(
                Object.assign(new Error('timeout'), { name: 'AbortError' }),
              ),
            );
          }),
      );
      vi.stubGlobal('fetch', fetchMock);
      const pending = search('Obelisco');
      const rejection = expect(pending).rejects.toMatchObject({
        name: 'AbortError',
      });
      await vi.advanceTimersByTimeAsync(6000);
      await rejection;
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it.each([() => createPhotonSearch(), () => searchGeorefAddresses])(
    'no trata un error HTTP como resultados vacios',
    async (createSearch) => {
      const search = createSearch();
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({ ok: false, status: 503 }),
      );
      await expect(search('Obelisco')).rejects.toThrow('503');
    },
  );

  it('busca Obelisco por nombre y conserva sus coordenadas', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          features: [
            {
              geometry: { coordinates: [-58.3816296, -34.6037093] },
              properties: {
                name: 'Obelisco',
                osm_type: 'W',
                osm_id: 1332861812,
                state: 'Ciudad Autónoma de Buenos Aires',
                district: 'San Nicolás',
              },
            },
          ],
        }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const [place] = await createPhotonSearch()('Obelisco');
    const url = new URL(fetchMock.mock.calls[0][0] as string);
    expect(url.searchParams.get('q')).toBe('Obelisco');
    expect(url.searchParams.get('lang')).toBe('default');
    expect(url.searchParams.has('bbox')).toBe(false);
    expect(url.searchParams.get('lat')).toBe('-34.6037');
    expect(url.searchParams.get('lon')).toBe('-58.3816');
    expect(place).toMatchObject({
      name: 'Obelisco',
      kind: 'place',
      coordinate: { latitude: -34.6037093, longitude: -58.3816296 },
    });
  });

  it.each(['android', 'ios', 'web'] as const)(
    'identifica Parkit en %s sin suplantar navegadores',
    async (os) => {
      Platform.OS = os;
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ features: [] }),
      });
      vi.stubGlobal('fetch', fetchMock);
      await createPhotonSearch()('Obelisco');
      const init = fetchMock.mock.calls[0][1] as RequestInit;
      expect(init.headers).toEqual(
        os === 'web'
          ? undefined
          : {
              'User-Agent':
                'Parkit-Mobile (com.parkit.mobile; +https://parkit-now.vercel.app/; https://github.com/parkit-now/front-mobile/issues)',
            },
      );
    },
  );

  it('consulta direcciones de todo el pais e incluye la localidad real', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          direcciones: [
            {
              nomenclatura: 'LIBERTAD 2968, San Fernando, Buenos Aires',
              ubicacion: { lat: -34.4499, lon: -58.5352 },
              departamento: { nombre: 'San Fernando' },
              localidad_censal: { nombre: 'San Fernando' },
              provincia: { id: '06', nombre: 'Buenos Aires' },
            },
          ],
        }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const [result] = await searchGeorefAddresses('Libertad 2968');
    const url = new URL(fetchMock.mock.calls[0][0] as string);
    expect(url.searchParams.has('provincia')).toBe(false);
    expect(url.searchParams.get('campos')).toContain('localidad_censal');
    expect(result.address).toBe('San Fernando, Buenos Aires');
  });
});
