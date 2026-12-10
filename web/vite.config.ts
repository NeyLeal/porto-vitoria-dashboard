import react from '@vitejs/plugin-react';
import { type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { montarCsp } from './src/config/csp.ts';

function cspNoBuild(): Plugin {
  return {
    name: 'csp-no-build',
    apply: 'build',
    transformIndexHtml() {
      return [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: montarCsp() },
          injectTo: 'head-prepend',
        },
      ];
    },
  };
}

export default defineConfig(({ command }) => {
  const desenvolvimento = command === 'serve';
  return {
    base: '/',
    plugins: [react(), cspNoBuild()],
    build: { sourcemap: false, target: 'es2023' },
    server: {
      host: '127.0.0.1',
      ...(desenvolvimento ? { proxy: { '/api': { target: 'http://127.0.0.1:8787', changeOrigin: false } } } : {}),
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./tests/setup.ts'],
      include: ['tests/unit/**/*.test.{ts,tsx}'],
      restoreMocks: true,
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{ts,tsx}'],
        exclude: ['src/main.tsx'],
        reporter: ['text-summary', 'text'],
      },
    },
  };
});
