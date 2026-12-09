# Porto de Vitória - Painel

Painel com a movimentação dos portos da Vports (Vitória, Vila Velha e Barra do Riacho): situação atual dos berços, navios atracados, na barra e esperados, e histórico próprio.

Fonte dos dados: [Vports](https://vports.com.br) - informações públicas de programação e operação.

## Painel web

Aplicação em React, TypeScript e Vite, na pasta `web/`, que lê os arquivos JSON da pasta `dados/` e mostra quatro telas: Agora, Fila, Linha do tempo e Histórico. Endereço publicado: https://neyleal.github.io/porto-vitoria-dashboard/

### Rodar localmente

```
cd web
npm ci
npm run dev
```

Em desenvolvimento, o painel lê a pasta `dados/` do repositório pelo próprio servidor do Vite.

### Variável de ambiente

| Nome | Uso |
| --- | --- |
| `VITE_DADOS_URL` | Endereço base dos arquivos de dados. Em produção só aceita `https` e, se estiver vazia, usa `https://raw.githubusercontent.com/NeyLeal/porto-vitoria-dashboard/main/dados/`. Valor inválido interrompe o build. |

### Scripts

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Confere os tipos e gera `web/dist` |
| `npm run preview` | Serve o build em `http://127.0.0.1:4173/porto-vitoria-dashboard/` |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript |
| `npm test` | Testes unitários e de componente (Vitest) |
| `npm run test:cobertura` | Testes com relatório de cobertura |
| `npm run test:e2e` | Testes de navegador com acessibilidade (Playwright, usa o Chrome instalado) |

### Publicação

O fluxo `.github/workflows/publicar.yml` publica no GitHub Pages a cada push na `main` que altere `web/**`, ou manualmente. Ele instala sem scripts, roda lint, tipos, testes e build, e só então publica. O Pages deve estar configurado com a origem "GitHub Actions". A variável `VITE_DADOS_URL` pode ser definida em Settings > Secrets and variables > Actions > Variables.

Ações usadas, fixadas por SHA completo:

| Ação | Versão |
| --- | --- |
| `actions/checkout` | v7.0.1 |
| `actions/setup-node` | v7.2.0 |
| `actions/upload-pages-artifact` | v5.0.0 |
| `actions/deploy-pages` | v5.0.1 |

### Segurança

- Textos dos dados nunca viram HTML, inclusive nas dicas dos gráficos.
- O build injeta uma política de segurança de conteúdo (CSP) que só permite a própria origem e o endereço dos dados.
- Os caminhos do `indice.json` são validados antes de qualquer busca e as respostas têm tamanho e quantidade limitados.
- As buscas não enviam credenciais nem referrer.