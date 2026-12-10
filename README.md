# Porto de Vitória - Painel

Painel com a movimentação dos portos da Vports (Vitória, Vila Velha e Barra do Riacho): situação atual dos berços, navios atracados, na barra e esperados, e histórico próprio.

Fonte dos dados: [Vports](https://vports.com.br) - informações públicas de programação e operação.


## Painel web

Aplicação em React, TypeScript e Vite, na pasta `web/`. Pede login (usuário e senha) e, depois de entrar, lê os dados pela API do Worker (`/api/*`, mesma origem) e mostra três telas em tabelas, sem gráficos: Agora, Fila e Acessos. A aba Acessos (registro de entradas, falhas, bloqueios e saídas) só aparece para administradores; a API é quem decide, o painel só esconde a aba.

Uma faixa no cabeçalho, abaixo do título, mostra a hora em que os dados foram verificados, avisa quando a coleta está atrasada (mais de 60 minutos) e tem o botão "Atualizar agora". Ao clicar, o botão mostra "Atualizando…", busca de novo `/api/agora` e mostra "Dados atualizados em HH:MM" por alguns segundos. Em erro mostra "Falha ao atualizar", sem apagar os dados da tela. Sessão expirada (401) volta ao login com aviso. O botão "Sair" encerra a sessão. Nas tabelas, o sentido da carga aparece em etiquetas próprias embaixo da situação: Embarque em verde-água e Desembarque em pêssego, lado a lado quando há os dois. As tabelas mostram as colunas Agência e Operador portuário, e o filtro Empresa busca por qualquer um dos dois, sem diferenciar acento nem maiúsculas.

Os filtros (Período, Terminal, Tipo de carga, Sentido e Empresa) são listas suspensas com campo de pesquisa: ao abrir, o foco vai para a pesquisa, que ignora acento e maiúsculas; as setas, Enter e Esc funcionam e o padrão segue o WAI-ARIA (combobox e listbox). As tabelas têm cabeçalho fixo, números alinhados à direita, situação em etiquetas com texto e progresso em barra com porcentagem. O visual segue o WCAG 2.2 AA (contraste, alvos de toque, foco visível).

### Créditos e licenças

O ícone de navio do logo e do favicon é o ícone `ship` do [Lucide](https://lucide.dev), licença ISC (https://github.com/lucide-icons/lucide/blob/main/LICENSE). Os demais ícones (âncora, ondas, relógio, visto e seta) também são do Lucide. Os SVGs ficam embutidos no código e em `web/public/`; nada é carregado de CDN.

### Rodar localmente

```
cd web
npm ci
npm run dev
```

Em desenvolvimento, o servidor do Vite repassa `/api` para `http://127.0.0.1:8787`; suba antes o Worker com `wrangler dev` (pasta `worker/`). O proxy existe só no `npm run dev`, nunca no build.

### Scripts

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Confere os tipos e gera `web/dist` |
| `npm run preview` | Serve o build em `http://127.0.0.1:4173/` |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript |
| `npm test` | Testes unitários e de componente (Vitest) |
| `npm run test:cobertura` | Testes com relatório de cobertura |
| `npm run test:e2e` | Testes de navegador com acessibilidade (Playwright, usa o Chrome instalado) |

### Publicação

O fluxo `.github/workflows/publicar.yml` publica no GitHub Pages a cada push na `main` que altere `web/**`, ou manualmente. Ele instala sem scripts, roda lint, tipos, testes e build, e só então publica. O Pages deve estar configurado com a origem "GitHub Actions". O painel só funciona atrás da API `/api/*` na mesma origem; o fluxo de publicação não foi alterado nesta tarefa.

Ações usadas, fixadas por SHA completo:

| Ação | Versão |
| --- | --- |
| `actions/checkout` | v7.0.1 |
| `actions/setup-node` | v7.2.0 |
| `actions/upload-pages-artifact` | v5.0.0 |
| `actions/deploy-pages` | v5.0.1 |

### Segurança

- Textos da API nunca viram HTML; mensagens de erro da API só aparecem se forem texto curto (até 200 caracteres).
- O build injeta uma política de segurança de conteúdo (CSP) que só permite a própria origem: `default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'`.
- A sessão vai em cookie `HttpOnly` definido pela API; o painel não guarda senha nem token em armazenamento, console ou URL, e limpa a senha depois de cada tentativa.
- As chamadas usam caminhos fixos em `/api/`, `credentials: 'same-origin'`, sem referrer e sem seguir redirecionamentos, com limite de tamanho de resposta.
- O build não gera mapas de código.

## Coletor de dados

O coletor lê seis páginas públicas da Vports (navios atracados, na barra e esperados, lineup, painel de berços e agenda de berços), normaliza os dados e grava arquivos JSON em `dados/`. Um workflow do GitHub Actions roda a cada 15 minutos, nos minutos 7, 22, 37 e 52 de cada hora (fora dos minutos de pico do GitHub), e publica em `main`. A agenda dos berços pede à Vports o período de hoje até 30 dias à frente (`DIAS_AGENDA` em `coletor/fontes.py`; 30 é o máximo aceito pela fonte), e `agenda_bercos` em `agora.json` guarda todos os eventos desse período, sem corte.

### Rodar localmente

Requer Python 3.13.

```
python -m pip install -r requirements-dev.txt
python -m coletor --dados dados
```

A cada execução que leu pelo menos uma fonte, o coletor grava o sinal de vida: `verificado_em` em `agora.json` e `ultima_coleta` em `coleta.json`. `coletado_em` e `ultima_com_mudanca` só avançam quando os dados mudam. Se nenhuma fonte for lida, o sinal de vida não avança e os dados bons são mantidos.

A opção `--respeitar-intervalo` não faz nada se a última coleta tiver menos de 30 minutos. Códigos de saída: `0` tudo certo, `1` alguma fonte falhou ou mudou de layout (os dados bons anteriores são mantidos), `2` arquivo de `dados/` ilegível.

### Testes

```
python -m ruff check coletor tests
python -m ruff format --check coletor tests
python -m mypy coletor
python -m pytest --cov=coletor
```

A cobertura mínima é 85%. Os testes usam amostras reais em `tests/amostras/` e HTTP simulado, sem acessar a rede.

### Workflow

`.github/workflows/coletar.yml` roda nos minutos 7, 22, 37 e 52 de cada hora e também sob demanda (aba Actions, workflow `coletar`, botão Run workflow, ou `gh workflow run coletar`). Como o sinal de vida muda a cada execução, há um commit por execução; ele só é feito se algo em `dados/` mudou, com a mensagem `chore(dados): coleta AAAA-MM-DD HH:MM`. Se o coletor sair com código diferente de zero, os dados bons são publicados e o job termina em falha.

#### Coleta encadeada

O workflow tem dois jobs. O job `coletar` (limite de 10 minutos, permissão `contents: write`) lê as fontes, publica os dados e termina em segundos; se a coleta tiver problema, ele falha na hora e a falha aparece logo na aba Actions. O job `encadear` (limite de 20 minutos, permissão só `actions: write`) roda depois, mesmo quando a coleta falha, e espera de propósito até completar 15 minutos desde o início da coleta antes de disparar a próxima com `gh workflow run coletar --ref main`. O agendamento do GitHub pode descartar disparos, e é por isso que existe o encadeamento. Não dispara se já houver outra execução do `coletar` em fila ou rodando. Essa espera não gasta nada em repositório público, pois os minutos do Actions são gratuitos nele. Cada job tem só as permissões de que precisa, e o `github.token` é o único credencial usado.

- Parar o encadeamento: `gh variable set COLETA_ENCADEADA --body false`
- Religar: `gh variable set COLETA_ENCADEADA --body true` e `gh workflow run coletar`

Sem a variável, o encadeamento fica ligado.

### Estrutura de `dados/`

Todos os arquivos têm `"versao": 1`, datas ISO com `-03:00` e `null` para valores ausentes.

| Arquivo | Conteúdo |
| --- | --- |
| `agora.json` | Situação atual: resumo, navios (com `movimentacao`: total, movimentado e restante por navio e por carga, calculados do total e do percentual do lineup da Vports), berços, agenda e status de cada fonte |
| `visitas/AAAA-MM.json` | Histórico de visitas de navios por mês do primeiro avistamento |
| `bercos/AAAA-MM.json` | Status de cada berço, uma foto por hora |
| `diario/AAAA.json` | Agregados por dia: máximos, atracações, espera, ocupação e toneladas |
| `coleta.json` | Última coleta, última com mudança e saúde de cada fonte |
| `indice.json` | Lista dos arquivos mensais e anuais existentes |

