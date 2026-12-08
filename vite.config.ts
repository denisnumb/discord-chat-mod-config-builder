import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: process.env.VITE_BASE ?? '/discord-chat-mod-config-builder/',
  plugins: [react()],
});
