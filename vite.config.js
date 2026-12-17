import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  assetsInclude: ['**/*.stl', '**/*.STL'],
  envPrefix: [
    'VITE_',
    'NHAP',
    'XUAT',
    'DATA',
    'MVT_MOI',
  ],
  server: {
    port: 5173,
    open: false,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'vendor-three';
          if (id.includes('node_modules/xlsx')) return 'vendor-xlsx';
          if (id.includes('node_modules/chart.js') || id.includes('chartjs-plugin-datalabels')) {
            return 'vendor-charts';
          }
          if (id.includes('node_modules/papaparse')) return 'vendor-csv';
          if (id.includes('node_modules/react')) return 'vendor-react';
        },
      },
    },
  },
});
