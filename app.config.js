module.exports = ({ config }) => {
  const development = process.env.APP_VARIANT === 'development';
  const androidApiKey = development
    ? process.env.GOOGLE_MAPS_ANDROID_DEV_API_KEY
    : process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  const iosApiKey = process.env.GOOGLE_MAPS_IOS_API_KEY;
  // El pipeline de release fija la versión (semantic-release) y un versionCode
  // creciente; en local quedan los de app.json.
  const appVersion = process.env.APP_VERSION;
  const versionCode = Number.parseInt(
    process.env.ANDROID_VERSION_CODE ?? '',
    10,
  );

  return {
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      ['expo-dev-client', { addGeneratedScheme: false }],
    ],
    ...(development ? { name: 'Parkit Dev', scheme: 'parkit-dev' } : {}),
    ...(appVersion ? { version: appVersion } : {}),
    android: {
      ...config.android,
      ...(development ? { package: 'com.parkit.mobile.dev' } : {}),
      ...(Number.isInteger(versionCode) ? { versionCode } : {}),
      ...(androidApiKey
        ? {
            config: {
              ...config.android?.config,
              googleMaps: { apiKey: androidApiKey },
            },
          }
        : {}),
    },
    ios: {
      ...config.ios,
      ...(development ? { bundleIdentifier: 'com.parkit.mobile.dev' } : {}),
      ...(iosApiKey
        ? {
            config: {
              ...config.ios?.config,
              googleMapsApiKey: iosApiKey,
            },
          }
        : {}),
    },
  };
};
