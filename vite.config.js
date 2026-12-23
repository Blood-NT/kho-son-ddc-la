import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fetchAndBuildMsdsCatalog } from './api/msds.js';

function localMsdsApiPlugin() {
  return {
    name: 'local-msds-api',
    configureServer(server) {
      server.middlewares.use('/api/msds', async (req, res) => {
        try {
          const env = loadEnv(server.config.mode, process.cwd(), '');
          const force = (req.url || '').includes('force=true');
          const data = await fetchAndBuildMsdsCatalog({ force, env: { ...process.env, ...env } });
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(data));
        } catch (err) {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ status: 'error', message: String(err), msdsDict: {} }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localMsdsApiPlugin()],
  assetsInclude: ['**/*.stl', '**/*.STL'],
  envPrefix: [
    'VITE_',
    'NHAP',
    'XUAT',
    'DATA',
    'MVT_MOI',
    'API_APPSCRIPT',
    'MSDS_FOLDER_ID',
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
