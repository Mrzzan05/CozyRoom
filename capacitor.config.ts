import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.cozyroom.diorama',
  appName: 'Cozy Room',
  webDir: 'dist',
  backgroundColor: '#1c1917',
  server: {
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#1c1917',
    allowMixedContent: false,
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
      style: 'DARK',
      hidden: false,
    },
  },
};

export default config;
