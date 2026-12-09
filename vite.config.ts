import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { roomApi } from './server/roomApi';

export default defineConfig({
  plugins: [react(), roomApi()],
});
