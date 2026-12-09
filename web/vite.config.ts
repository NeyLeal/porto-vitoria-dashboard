import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { montarCsp } from './src/config/csp.ts';
import { resolverDadosUrl } from './src/config/dadosUrl.ts';

const CAMINHO_DADOS = /^\/dados\/((visitas|bercos)\/\d{4}-\d{2}|diario\/\d{4}|agora|coleta|indice)\.json$/;

function dadosLocais(): Plugin {
  const pasta = resolve(import.meta.dirname, '..', 'dados');
  return {
    name: 'dados-locais',
    apply: 'serve',
    configureServer(servidor) {
      servidor.middlewares.use((requisicao, resposta, proximo) => {
        const caminho = (requisicao.url ?? '').split('?')[0] ?? '';
        if (!CAMINHO_DADOS.test(caminho)) {
          proximo();
          return;
        }
        readFile(resolve(pasta, caminho.slice('/dados/'.length)))
          .then((conteudo) => {
            resposta.setHeader('Content-Type', 'application/json; charset=utf-8');
            resposta.end(conteudo);
          })
          .catch(() => {
            resposta.statusCode = 404;
            resposta.end();
          });
      });
    },
  };
}

function cspNoBuild(origem: string | null): Plugin {
  return {
    name: 'csp-no-build',
    apply: 'build',
    transformIndexHtml() {
      return [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: montarCsp(origem) },
          injectTo: 'head-prepend',
        },
      ];
    },
  };
}

export default defineConfig(({ command, mode }) => {
  const producao = command === 'build';
  const env = loadEnv(mode, import.meta.dirname, 'VITE_');
  const dados = resolverDadosUrl(env['VITE_DADOS_URL'], producao);
  return {
    base: '/porto-vitoria-dashboard/',
    plugins: [react(), dadosLocais(), cspNoBuild(dados.origem)],
    define: { __DADOS_URL__: JSON.stringify(dados.url) },
    build: { sourcemap: false, target: 'es2023' },
    server: { host: '127.0.0.1' },
    test: {
      environment: 'jsdom',
      setupFiles: ['./tests/setup.ts'],
      include: ['tests/unit/**/*.test.{ts,tsx}'],
      restoreMocks: true,
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{ts,tsx}'],
        exclude: ['src/main.tsx', 'src/vite-env.d.ts'],
        reporter: ['text-summary', 'text'],
      },
    },
  };
});
