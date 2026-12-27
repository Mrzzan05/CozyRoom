import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const R3F_DREI_PACKAGES = new Set([
  '@react-three/fiber',
  '@react-three/drei',
  '@monogrid/gainmap-js',
  'three-stdlib',
  'three-mesh-bvh',
  'meshline',
  'maath',
  'camera-controls',
  'troika-three-text',
  'troika-three-utils',
  'troika-worker-utils',
  'webgl-sdf-generator',
  'bidi-js',
  'suspend-react',
  'its-fine',
  'react-reconciler',
  'react-use-measure',
  '@use-gesture/core',
  '@use-gesture/react',
  'meshoptimizer',
  'fflate',
  'potpack',
  'detect-gpu',
  'stats.js',
  'stats-gl',
  'tunnel-rat',
]);

function getNodeModulePackageName(moduleId: string): string | null {
  const normalized = moduleId.replace(/\\/g, '/');
  const idx = normalized.lastIndexOf('/node_modules/');
  if (idx === -1) return null;
  const rest = normalized.slice(idx + '/node_modules/'.length);
  if (rest.startsWith('@')) {
    const parts = rest.split('/');
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : null;
  }
  return rest.split('/')[0] ?? null;
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // Three.js 0.188 core alone is ~760 kB minified (~192 kB gzip) when isolated;
    // app, vendor, and r3f-drei chunks stay ~290-330 kB each.
    chunkSizeWarningLimit: 800,
    rolldownOptions: {
      output: {
        // Rolldown's native equivalent of Rollup's manualChunks: isolates three, r3f-drei, and vendor
        // so app code stays tiny and WebView startup/caching stays fast.
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            {
              name: 'three',
              test: (id: string) => getNodeModulePackageName(id) === 'three',
              priority: 30,
            },
            {
              name: 'r3f-drei',
              test: (id: string) => {
                const pkg = getNodeModulePackageName(id);
                return pkg !== null && R3F_DREI_PACKAGES.has(pkg);
              },
              priority: 20,
            },
            {
              name: 'vendor',
              test: (id: string) =>
                getNodeModulePackageName(id) !== null ||
                id.includes('vite/preload-helper'),
              priority: 10,
            },
          ],
        },
      },
    },
  },
});
