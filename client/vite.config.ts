import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Portlar kökteki .env dosyasından okunur (PORT, CLIENT_PORT)
export default defineConfig(({ mode }) => {
  const rootEnv = loadEnv(mode, path.resolve(__dirname, '..'), '');
  const serverPort = rootEnv.PORT || process.env.PORT || '3001';
  const clientPort = Number(rootEnv.CLIENT_PORT || process.env.CLIENT_PORT || '5173');

  return {
    plugins: [react(), tailwindcss()],
    envDir: path.resolve(__dirname, '..'),
    server: {
      port: clientPort,
      proxy: {
        '/api': { target: `http://localhost:${serverPort}`, changeOrigin: true },
      },
    },
  };
});
