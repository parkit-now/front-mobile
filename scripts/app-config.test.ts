import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(`${process.cwd()}/package.json`);
type Config = {
  name: string;
  scheme: string;
  android: { package: string; config?: { googleMaps: { apiKey: string } } };
  ios: { bundleIdentifier: string };
  plugins?: unknown[];
};
const configure = require('./app.config.js') as (input: {
  config: Config;
}) => Config;
const base: Config = {
  name: 'Parkit',
  scheme: 'parkit',
  android: { package: 'com.parkit.mobile' },
  ios: { bundleIdentifier: 'com.parkit.mobile' },
};
afterEach(() => vi.unstubAllEnvs());
describe('app variants', () => {
  it('preserva identidad y clave de release por defecto', () => {
    vi.stubEnv('APP_VARIANT', '');
    vi.stubEnv('GOOGLE_MAPS_ANDROID_API_KEY', 'release');
    vi.stubEnv('GOOGLE_MAPS_ANDROID_DEV_API_KEY', 'development');
    expect(configure({ config: base })).toMatchObject({
      name: 'Parkit',
      scheme: 'parkit',
      android: {
        package: 'com.parkit.mobile',
        config: { googleMaps: { apiKey: 'release' } },
      },
    });
  });
  it('separa nombre, paquete, esquema y clave de desarrollo', () => {
    vi.stubEnv('APP_VARIANT', 'development');
    vi.stubEnv('GOOGLE_MAPS_ANDROID_API_KEY', 'release');
    vi.stubEnv('GOOGLE_MAPS_ANDROID_DEV_API_KEY', 'development');
    expect(configure({ config: base })).toMatchObject({
      name: 'Parkit Dev',
      scheme: 'parkit-dev',
      android: {
        package: 'com.parkit.mobile.dev',
        config: { googleMaps: { apiKey: 'development' } },
      },
      plugins: [['expo-dev-client', { addGeneratedScheme: false }]],
    });
  });
  it('no toma la clave release si falta la de desarrollo', () => {
    vi.stubEnv('APP_VARIANT', 'development');
    vi.stubEnv('GOOGLE_MAPS_ANDROID_API_KEY', 'release');
    vi.stubEnv('GOOGLE_MAPS_ANDROID_DEV_API_KEY', '');
    expect(configure({ config: base }).android.config).toBeUndefined();
  });
});
