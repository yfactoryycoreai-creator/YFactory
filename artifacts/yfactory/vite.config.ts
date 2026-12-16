import path from 'path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

const port = Number(process.env.PORT || 3000);
const isCapacitorBuild = process.env.CAPACITOR_BUILD === '1';
// Capacitor serves bundled assets at https://localhost/ so root-relative '/' works cleanly with SPA routing.
const basePath = isCapacitorBuild ? '/' : process.env.BASE_PATH || '/';

const isReplitDev =
  process.env.NODE_ENV !== 'production' &&
  process.env.REPL_ID !== undefined;

const replitPlugins = isReplitDev
  ? [
      await import('@replit/vite-plugin-runtime-error-modal').then((m) =>
        m.default(),
      ),
      await import('@replit/vite-plugin-cartographer').then((m) =>
        m.cartographer({
          root: path.resolve(import.meta.dirname, '..'),
        }),
      ),
      await import('@replit/vite-plugin-dev-banner').then((m) =>
        m.devBanner(),
      ),
    ]
  : [];

export default defineConfig({
  base: basePath,
  define: {
    'process.env.NEXT_PUBLIC_FIREBASE_API_KEY': JSON.stringify(
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? '',
    ),
    'process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN': JSON.stringify(
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? '',
    ),
    'process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID': JSON.stringify(
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? '',
    ),
    'process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET': JSON.stringify(
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? '',
    ),
    'process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID': JSON.stringify(
      process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? '',
    ),
    'process.env.NEXT_PUBLIC_FIREBASE_APP_ID': JSON.stringify(
      process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? '',
    ),
    'process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID': JSON.stringify(
      process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID ?? '',
    ),
  },
  plugins: [react(), tailwindcss(), ...replitPlugins],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      '@assets': path.resolve(
        import.meta.dirname,
        '..',
        '..',
        'attached_assets',
      ),
    },
    dedupe: ['react', 'react-dom'],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, 'dist/public'),
    emptyOutDir: true,
  },
  server: {
    port,
    strictPort: true,
    host: '0.0.0.0',
    allowedHosts: true,
    fs: {
      strict: true,
    },
  },
  preview: {
    port,
    host: '0.0.0.0',
    allowedHosts: true,
  },
});
