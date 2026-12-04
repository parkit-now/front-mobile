import { ApiError, ApiTimeoutError } from '../../../lib/api/client';

export type SearchProvider = 'places' | 'addresses' | 'parkings';

/** Solo metadatos: nunca queries, coordenadas, respuestas ni errores crudos. */
export async function diagnoseSearch<T>(
  provider: SearchProvider,
  request: (httpStatus: (status: number) => void) => Promise<T[]>,
  development = __DEV__,
): Promise<T[]> {
  const startedAt = Date.now();
  let status: number | null = null;
  let count = 0;
  let outcome: 'success' | 'timeout' | 'error' = 'success';
  try {
    const results = await request((value) => {
      status = value;
    });
    count = results.length;
    return results;
  } catch (error) {
    if (error instanceof ApiError) status = error.status;
    outcome =
      error instanceof ApiTimeoutError ||
      (error instanceof Error && error.name === 'AbortError')
        ? 'timeout'
        : 'error';
    throw error;
  } finally {
    if (development) {
      console.info('[destination-search]', {
        provider,
        status,
        outcome,
        count,
        durationMs: Date.now() - startedAt,
      });
    }
  }
}
