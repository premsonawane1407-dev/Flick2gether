import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { roomApi } from './server/roomApi';

export default defineConfig(({ mode }) => {
  const serverEnvironment = {
    ...loadEnv(mode, '.', 'LIVEKIT_'),
    ...loadEnv(mode, '.', 'SUPABASE_'),
  };
  return {
    plugins: [react(), roomApi(serverEnvironment)],
  };
});
