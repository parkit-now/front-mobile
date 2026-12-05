import { Platform } from 'react-native';
import type { SearchDestination } from '../discovery';
import { diagnoseSearch } from './searchDiagnostics';

// Photon (komoot): búsqueda de lugares por nombre sobre OpenStreetMap. Gratuita
// y sin clave; complementa a Georef, que sólo entiende calles y alturas. Es
// el servidor público, pensado para uso moderado: alcanza para el MVP.
const PHOTON_URL = 'https://photon.komoot.io/api/';
// Punto de preferencia, no limite geografico: Photon puede devolver otros lugares.
const CABA_FOCUS = { lat: '-34.6037', lon: '-58.3816' };
const MAX_RESULTS = 5;
// Se piden mas de los que se muestran para ordenar y deduplicar coincidencias.
const REQUEST_LIMIT = 12;
const TIMEOUT_MS = 6000;
const CABA = 'Ciudad Autónoma de Buenos Aires';

// Ruido que no es un destino: paradas, andenes y bicicleteros con el nombre
// del lugar ("Hospital Garrahan" es también una parada de colectivo), y
// tumbas y placas conmemorativas ("Juan Pedro Garrahan" en la Recoleta).
const EXCLUDED_TAGS = [
  '!highway',
  '!public_transport',
  '!railway:stop',
  '!railway:platform',
  '!amenity:bicycle_rental',
  '!historic:tomb',
  '!historic:memorial',
];

export type PhotonFeature = {
  geometry: { coordinates: [number, number] };
  properties: {
    osm_id?: number;
    osm_type?: string;
    osm_key?: string;
    osm_value?: string;
    name?: string;
    street?: string;
    housenumber?: string;
    district?: string;
    county?: string;
    city?: string;
    state?: string;
    country?: string;
  };
};

// Identificacion propia solicitada por el mantenedor del servidor publico.
// No usar el agente generico de OkHttp ni suplantar un navegador.
const USER_AGENT =
  'Parkit-Mobile (com.parkit.mobile; +https://parkit-now.vercel.app/; https://github.com/parkit-now/front-mobile/issues)';
const REQUEST_INTERVAL_MS = 1000;
const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_LIMIT = 30;

/** Una instancia por app: no acumula consultas obsoletas mientras se escribe. */
export function createPhotonSearch(request = requestPhotonPlaces) {
  const cache = new Map<
    string,
    { expiresAt: number; results: SearchDestination[] }
  >();
  const pending = new Map<string, Promise<SearchDestination[]>>();
  let lastStartedAt = Number.NEGATIVE_INFINITY;
  let latestKey = '';

  return (query: string): Promise<SearchDestination[]> => {
    const normalized = query.trim().replace(/\s+/g, ' ');
    const key = normalized.toLocaleLowerCase('es-AR');
    latestKey = key;
    const cached = cache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return Promise.resolve(cached.results);
    }
    cache.delete(key);
    const existing = pending.get(key);
    if (existing) return existing;

    const run = async () => {
      const wait = Math.max(
        0,
        REQUEST_INTERVAL_MS - (Date.now() - lastStartedAt),
      );
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      if (key !== latestKey) return [];
      lastStartedAt = Date.now();
      const results = await request(normalized);
      cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, results });
      if (cache.size > CACHE_LIMIT) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
      }
      return results;
    };
    const result = run().finally(() => pending.delete(key));
    pending.set(key, result);
    return result;
  };
}

export const searchPhotonPlaces = createPhotonSearch();

async function requestPhotonPlaces(
  query: string,
): Promise<SearchDestination[]> {
  return diagnoseSearch('places', async (httpStatus) => {
    const params = new URLSearchParams({
      q: query,
      // El servidor publico no admite lang=es; default conserva nombres locales.
      // Mantiene nombres locales y estable la prioridad de CABA.
      lang: 'default',
      ...CABA_FOCUS,
      limit: String(REQUEST_LIMIT),
    });
    EXCLUDED_TAGS.forEach((tag) => {
      params.append('osm_tag', tag);
    });
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      controller.abort();
    }, TIMEOUT_MS);
    try {
      const response = await fetch(`${PHOTON_URL}?${params.toString()}`, {
        signal: controller.signal,
        // En web el navegador gestiona User-Agent; no intentar sobreescribirlo.
        headers:
          Platform.OS === 'web' ? undefined : { 'User-Agent': USER_AGENT },
      });
      httpStatus(response.status);
      if (!response.ok) throw new Error(`Photon ${response.status}`);
      const body = (await response.json()) as { features?: PhotonFeature[] };
      return mapPhotonFeatures(body.features ?? [], query);
    } finally {
      clearTimeout(timeout);
    }
  });
}

/**
 * Respuesta de Photon → destinos. Conserva lugares fuera de CABA y distingue
 * homonimos por su ubicacion. Prioriza coincidencia textual, luego CABA y el
 * orden del proveedor. Las direcciones sin nombre las resuelve Georef.
 */
export function mapPhotonFeatures(
  features: PhotonFeature[],
  query = '',
): SearchDestination[] {
  const seen = new Set<string>();
  const destinations: SearchDestination[] = [];
  const prioritized = [...features].sort(
    (a, b) => Number(isInCaba(b.properties)) - Number(isInCaba(a.properties)),
  );
  for (const { geometry, properties } of prioritized) {
    const name = properties.name?.trim();
    const [longitude, latitude] = geometry.coordinates;
    if (!name || !Number.isFinite(latitude) || !Number.isFinite(longitude))
      continue;
    const address = placeAddress(properties);
    const key = `${name}|${address}`.toLocaleLowerCase('es-AR');
    if (seen.has(key)) continue;
    seen.add(key);
    destinations.push({
      id: `photon:${properties.osm_type ?? ''}${properties.osm_id ?? key}`,
      name,
      address,
      kind: 'place',
      coordinate: { latitude, longitude },
    });
  }
  return rankByQuery(destinations, query).slice(0, MAX_RESULTS);
}

/**
 * Photon prioriza nombres parecidos: para "teatro colon" pone "Teatro
 * Colonial" antes que "Teatro Colón". Se reordena (sin descartar nada) por
 * cuántas palabras de la búsqueda aparecen en el nombre, sin importar
 * mayúsculas ni tildes. Una palabra entera vale el doble que un comienzo de
 * palabra, que sólo cuenta para la última (el conductor puede estar
 * escribiéndola): "colon" es entera en "Colón" pero sólo comienzo en
 * "Colonial". Con empate queda el orden de Photon.
 */
export function rankByQuery(
  destinations: SearchDestination[],
  query: string,
): SearchDestination[] {
  const queryWords = words(query);
  if (queryWords.length === 0) return destinations;
  const last = queryWords.length - 1;
  const score = (name: string) => {
    const nameWords = words(name);
    return queryWords.reduce((total, word, index) => {
      if (nameWords.includes(word)) return total + 2;
      const prefix =
        index === last &&
        nameWords.some((nameWord) => nameWord.startsWith(word));
      return total + (prefix ? 1 : 0);
    }, 0);
  };
  return destinations
    .map((destination, index) => ({
      destination,
      index,
      score: score(destination.name),
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ destination }) => destination);
}

function words(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es-AR')
    .split(/[^a-z0-9ñ]+/)
    .filter(Boolean);
}

function isInCaba(properties: PhotonFeature['properties']): boolean {
  if (properties.state) return properties.state === CABA;
  return (
    properties.city === CABA ||
    (properties.county?.startsWith('Comuna ') ?? false)
  );
}

function isBarrio(properties: PhotonFeature['properties']): boolean {
  return (
    properties.osm_key === 'place' &&
    (properties.osm_value === 'suburb' ||
      properties.osm_value === 'neighbourhood')
  );
}

/** Incluye ciudad/provincia para distinguir lugares con el mismo nombre. */
function placeAddress(properties: PhotonFeature['properties']): string {
  const street = [properties.street, properties.housenumber]
    .filter(Boolean)
    .join(' ');
  const context = isInCaba(properties)
    ? [isBarrio(properties) ? null : properties.district, 'CABA']
    : [
        properties.district,
        properties.city ?? properties.county,
        properties.state,
        properties.country,
      ];
  return [
    ...new Set(
      [isBarrio(properties) ? 'Barrio' : street, ...context].filter(Boolean),
    ),
  ].join(' · ');
}
