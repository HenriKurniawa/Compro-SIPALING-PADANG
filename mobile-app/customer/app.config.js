const fs = require('node:fs');

// Melengkapi app.json dengan nilai yang berbeda di tiap komputer / build. Penjelasan: docs/PANDUAN_HP.md
module.exports = ({ config }) => {
  const mapsKey = process.env.GOOGLE_MAPS_API_KEY;
  const firebase = process.env.GOOGLE_SERVICES_JSON || './google-services.json';
  return {
    ...config,
    android: {
      ...config.android,
      ...(mapsKey ? { config: { ...config.android.config, googleMaps: { apiKey: mapsKey } } } : {}),
      ...(fs.existsSync(firebase) ? { googleServicesFile: firebase } : {}),
    },
  };
};
