import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, ApiTimeoutError } from '../../../lib/api/client';
import { diagnoseSearch } from './searchDiagnostics';

afterEach(() => vi.restoreAllMocks());
describe('search diagnostics', () => {
  it('informa solo metadatos de una respuesta en desarrollo', async () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => {});
    const result = [{ name: 'private destination', token: 'private-token' }];
    expect(
      await diagnoseSearch(
        'places',
        (status) => {
          status(200);
          return Promise.resolve(result);
        },
        true,
      ),
    ).toBe(result);
    expect(log).toHaveBeenCalledWith('[destination-search]', {
      provider: 'places',
      status: 200,
      count: 1,
      durationMs: expect.any(Number) as unknown,
      outcome: 'success',
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain('private');
  });
  it.each([
    [new ApiError(503, 'private response', null), 'error', 503],
    [new ApiTimeoutError(6000), 'timeout', null],
    [
      Object.assign(new Error('private query'), { name: 'AbortError' }),
      'timeout',
      null,
    ],
    [new TypeError('private URL'), 'error', null],
  ])(
    'clasifica el fallo sin registrar su mensaje',
    async (error, outcome, status) => {
      const log = vi.spyOn(console, 'info').mockImplementation(() => {});
      await expect(
        diagnoseSearch('places', () => Promise.reject(error), true),
      ).rejects.toBe(error);
      expect(log).toHaveBeenCalledWith(
        '[destination-search]',
        expect.objectContaining({ outcome, status }),
      );
      expect(JSON.stringify(log.mock.calls)).not.toContain('private');
    },
  );
  it('no registra nada en release', async () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => {});
    await diagnoseSearch('places', () => Promise.resolve([]), false);
    expect(log).not.toHaveBeenCalled();
  });
});
