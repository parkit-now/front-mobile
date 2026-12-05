import type { SearchDestination } from '../discovery';
import { displayAddress } from './driver';
import { diagnoseSearch } from './searchDiagnostics';

// API de normalización de direcciones del Estado (datos.gob.ar): gratuita y sin
// clave. Busca en todo el pais y prioriza CABA entre las coincidencias recibidas.
const GEOREF_URL = 'https://apis.datos.gob.ar/georef/api/direcciones';
const CABA = 'Ciudad Autónoma de Buenos Aires';
const MAX_RESULTS = 6;
const TIMEOUT_MS = 6000;

type GeorefAddress = {
  nomenclatura: string;
  ubicacion: { lat: number | null; lon: number | null };
  departamento?: { nombre?: string | null } | null;
  provincia?: { id?: string | null; nombre?: string | null } | null;
  localidad_censal?: { nombre?: string | null } | null;
};

export async function searchGeorefAddresses(
  query: string,
): Promise<SearchDestination[]> {
  return diagnoseSearch('addresses', async (httpStatus) => {
    const params = new URLSearchParams({
      direccion: normalizeGeorefQuery(query),
      max: '50',
      campos: 'nomenclatura,ubicacion,departamento,provincia,localidad_censal',
    });
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      controller.abort();
    }, TIMEOUT_MS);
    try {
      const response = await fetch(`${GEOREF_URL}?${params.toString()}`, {
        signal: controller.signal,
      });
      httpStatus(response.status);
      if (!response.ok) throw new Error(`Georef ${response.status}`);
      const body = (await response.json()) as { direcciones?: GeorefAddress[] };
      return mapGeorefAddresses(body.direcciones ?? []);
    } finally {
      clearTimeout(timeout);
    }
  });
}

// Georef guarda los títulos abreviados ("AV PTE FIGUEROA ALCORTA") y no
// encuentra la calle escrita completa ni con otra abreviatura ("Pres.").
const TITLE_ABBREVIATIONS: [RegExp, string][] = [
  [/\b(presidente|pres\.?)(?=\s)/gi, 'pte'],
  [/\b(general|grl\.?)(?=\s)/gi, 'gral'],
  [/\b(teniente)(?=\s)/gi, 'tte'],
  [/\b(doctor)(?=\s)/gi, 'dr'],
  [/\b(ingeniero)(?=\s)/gi, 'ing'],
];

/** "Av. Presidente Figueroa Alcorta 7597" → "Av. pte Figueroa Alcorta 7597". */
export function normalizeGeorefQuery(query: string): string {
  return TITLE_ABBREVIATIONS.reduce(
    (text, [pattern, abbreviation]) => text.replace(pattern, abbreviation),
    query.trim(),
  );
}

/**
 * Respuesta de Georef → destinos. Descarta los que no tienen coordenadas y
 * deduplica tramos dentro de la misma localidad, sin confundir calles homonimas
 * de otras ciudades. CABA se ordena primero, pero no excluye otras provincias.
 */
export function mapGeorefAddresses(
  addresses: GeorefAddress[],
): SearchDestination[] {
  const seen = new Set<string>();
  const destinations: SearchDestination[] = [];
  const prioritized = [...addresses].sort(
    (a, b) => Number(isCabaAddress(b)) - Number(isCabaAddress(a)),
  );
  for (const address of prioritized) {
    const { lat, lon } = address.ubicacion;
    if (
      lat === null ||
      lon === null ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon)
    )
      continue;
    const name = georefName(address.nomenclatura);
    const context = georefContext(address);
    const key = `${name}|${context}`;
    if (seen.has(key)) continue;
    seen.add(key);
    destinations.push({
      id: `georef:${key}`,
      name,
      address: context,
      kind: isWholeStreet(address.nomenclatura) ? 'street' : 'address',
      coordinate: { latitude: lat, longitude: lon },
    });
    if (destinations.length === MAX_RESULTS) break;
  }
  return destinations;
}

function isCabaAddress(address: GeorefAddress): boolean {
  return (
    address.provincia?.id === '02' ||
    address.provincia?.nombre === CABA ||
    address.nomenclatura.endsWith(CABA)
  );
}

function georefContext(address: GeorefAddress): string {
  const locality = address.localidad_censal?.nombre;
  const parts = [
    locality === CABA ? null : locality,
    address.departamento?.nombre,
    isCabaAddress(address) ? 'CABA' : address.provincia?.nombre,
  ].filter((part): part is string => Boolean(part));
  if (parts.length === 0)
    return address.nomenclatura
      .split(',')
      .slice(1)
      .map((part) => part.trim())
      .join(', ');
  return [...new Set(parts)].join(', ');
}

/**
 * "AV SANTA FE, Comuna 2, …" es la calle entera: Georef la devuelve con la
 * coordenada de un tramo cualquiera, que no sirve como destino. Con altura
 * ("AV SANTA FE 3200") o esquina ("… (ESQUINA AV CALLAO)") es un punto.
 */
export function isWholeStreet(nomenclatura: string): boolean {
  const [street] = nomenclatura.split(',');
  // La altura es el número del final: "9 DE JULIO" tiene un número y es una
  // calle entera.
  return !/\s\d+$/.test(street.trim()) && !/\(ESQUINA\s/i.test(street);
}

/**
 * "AV CALLAO (ESQUINA AV GRAL LAS HERAS), Comuna 2, …" →
 * "Av. Callao y Av. Gral. Las Heras".
 */
export function georefName(nomenclatura: string): string {
  const [street] = nomenclatura.split(',');
  return displayAddress(
    street.replace(/\s*\(ESQUINA\s+/i, ' Y ').replace(/\)\s*$/, ''),
  );
}
