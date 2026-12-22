import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  build: {
    chunkSizeWarningLimit: 550,
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          'pdf-lib': ['pdf-lib'],
          pdfjs: ['pdfjs-dist'],
          icons: ['lucide-react'],
        },
      },
    },
  },
  server: {
    watch: {
      ignored: ['**/share/**', '**/build/**'],
    },
  },
});
