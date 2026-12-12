import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Stateless static build configured for GitHub Pages (works on any subpath)
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    host: '0.0.0.0',
  },
});
