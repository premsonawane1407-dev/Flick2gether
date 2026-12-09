import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { roomApi } from './server/roomApi';

export default defineConfig(({ mode }) => {
  const liveKitEnvironment = loadEnv(mode, '.', 'LIVEKIT_');
  return {
    plugins: [react(), roomApi(liveKitEnvironment)],
  };
});
