# Porto de Vitória - Painel

Painel com a movimentação dos portos da Vports (Vitória, Vila Velha e Barra do Riacho): situação atual dos berços, navios atracados, na barra e esperados, e histórico próprio.

Fonte dos dados: [Vports](https://vports.com.br) - informações públicas de programação e operação.


## Painel web

Aplicação em React, TypeScript e Vite, na pasta `web/`, que lê os arquivos JSON da pasta `dados/` e mostra quatro telas: Agora, Fila, Linha do tempo e Histórico, todas em tabelas, sem gráficos. Endereço publicado: https://neyleal.github.io/porto-vitoria-dashboard/

Uma faixa no cabeçalho, abaixo do título, mostra a hora em que os dados foram verificados, avisa quando a coleta está atrasada (mais de 60 minutos) e tem o botão "Atualizar agora". Ao clicar, se a última atualização tem mais de 20 minutos, o botão mostra "Atualizando…" e busca dados novos; depois (ou, se a última atualização é mais recente, sem fazer nenhum pedido) mostra "Dados atualizados em HH:MM" por alguns segundos. Em erro mostra "Falha ao atualizar", sem apagar os dados da tela. Como o CDN do GitHub guarda os arquivos por 5 minutos, o clique pergunta à API pública do GitHub qual é o commit atual de `main` e lê os arquivos por esse commit; se a API falhar ou estiver no limite (60 pedidos por hora por IP, no máximo 1 a cada 30 segundos), usa a recarga normal. A atualização automática de 5 minutos nunca usa a API. Nas tabelas, o sentido da carga aparece em etiquetas próprias embaixo da situação: Embarque em verde-água e Desembarque em pêssego, lado a lado quando há os dois. As tabelas mostram as colunas Agência e Operador portuário, e o filtro Empresa busca por qualquer um dos dois, sem diferenciar acento nem maiúsculas.

Os filtros (Período, Terminal, Tipo de carga, Sentido e Empresa) são listas suspensas com campo de pesquisa: ao abrir, o foco vai para a pesquisa, que ignora acento e maiúsculas; as setas, Enter e Esc funcionam e o padrão segue o WAI-ARIA (combobox e listbox). As tabelas têm cabeçalho fixo, números alinhados à direita, situação em etiquetas com texto e progresso em barra com porcentagem. O visual segue o WCAG 2.2 AA (contraste, alvos de toque, foco visível).

### Créditos e licenças

O ícone de navio do logo e do favicon é o ícone `ship` do [Lucide](https://lucide.dev), licença ISC (https://github.com/lucide-icons/lucide/blob/main/LICENSE). Os demais ícones (âncora, ondas, relógio, visto e seta) também são do Lucide. Os SVGs ficam embutidos no código e em `web/public/`; nada é carregado de CDN.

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

- Textos dos dados nunca viram HTML.
- O build injeta uma política de segurança de conteúdo (CSP) que só permite a própria origem, o endereço dos dados e, quando eles vêm do raw.githubusercontent.com, a API pública `api.github.com` usada pelo botão "Atualizar agora".
- Os caminhos do `indice.json` são validados antes de qualquer busca e as respostas têm tamanho e quantidade limitados.
- As buscas não enviam credenciais nem referrer.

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


## Worker (login e API)

O painel passa a ser servido por um Cloudflare Worker chamado `porto`, com acesso só por usuário e senha. O código fica em `worker/` (TypeScript, Node 22 ou mais novo) e segue o contrato `api-v2` (rotas `POST /api/login`, `POST /api/logout`, `GET /api/sessao`, `GET /api/acessos` e `GET /api/agora`). Neste momento `GET /api/agora` responde `503 sem_dados`.

- **Login:** usuário e senha, sessão de 12 horas em cookie `sessao` (HttpOnly, Secure, SameSite=Strict), bloqueio de 15 minutos após 5 falhas seguidas por nome de usuário.
- **Senhas:** PBKDF2-SHA256 com sal aleatório de 16 bytes e 100.000 iterações. Não existe tela de cadastro nem "esqueci a senha".
- **Log de acesso:** cada tentativa grava data e hora, usuário digitado, resultado, IP (`CF-Connecting-IP`) e navegador, por 90 dias. Só administradores leem, em `GET /api/acessos?dias=7` (1 a 90).
- **Armazenamento:** um Durable Object com SQLite (tentativas, sessões encerradas e log), sem rota pública.

### Segredos do Worker

Ficam só no Cloudflare e nunca passam pelo GitHub nem pelo repositório:

| Nome | Uso |
| --- | --- |
| `SESSAO_CHAVE` | Texto aleatório com pelo menos 32 bytes que assina o cookie. Sem ele ninguém entra |
| `USUARIOS` | Lista JSON dos usuários com hash, sal, iterações e perfil. Publicada pelo comando `npm run usuario` |
| `USUARIO_PORTO` e `SENHA_PORTO` | Reservados para a fonte do sindicato (item futuro) |

A variável `ORIGEM_PERMITIDA` (`wrangler.jsonc`) guarda a única origem aceita em `POST`.

### Rodar localmente

```powershell
cd worker
npm ci
Copy-Item .dev.vars.example .dev.vars
npm run lint
npm run typecheck
npm test
```

`.dev.vars` está no `.gitignore`; edite-o só com valores de teste (nunca os secrets reais). Para ver o site pelo Worker, gere `web/dist` (`npm run build` em `web/`) e rode `npx wrangler dev`.

### Criar, trocar e remover usuários

O comando pede a senha duas vezes, sem mostrar na tela (mínimo de 12 caracteres), calcula o hash na sua máquina e publica o secret `USUARIOS` pelo `wrangler`, com o JSON enviado por entrada padrão (nunca por argumento). É preciso estar autenticado no Cloudflare (`npx wrangler login` ou `CLOUDFLARE_API_TOKEN` no terminal).

```powershell
cd worker
npm run usuario -- definir ney --admin
npm run usuario -- definir ana
npm run usuario -- definir ana
npm run usuario -- definir ney --sem-admin
npm run usuario -- remover ana
```

- `definir` cria o usuário ou troca a senha. Sem `--admin` nem `--sem-admin`, o perfil atual é mantido (novo usuário não é admin).
- A lista completa fica em `worker/.usuarios.json` (só hashes, fora do Git). Guarde esse arquivo: cada comando republica a lista inteira a partir dele.
- Remover ou rebaixar vale na próxima requisição; o cookie antigo deixa de funcionar.

### Deploy

O deploy é feito pelo workflow `.github/workflows/worker.yml` a cada push na `main` com mudança em `worker/` ou `web/` (e manualmente por "Run workflow"). Ele monta o site, roda lint, tipos e testes do Worker e só então publica. Antes do primeiro deploy, crie no repositório (Settings, Secrets and variables, Actions) os secrets `CLOUDFLARE_API_TOKEN` (modelo "Edit Cloudflare Workers") e `CLOUDFLARE_ACCOUNT_ID`. Os secrets do Worker da tabela acima não entram no GitHub.
