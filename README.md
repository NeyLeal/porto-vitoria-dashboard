# Porto de Vitória - Painel

Painel com a movimentação dos portos da Vports (Vitória, Vila Velha e Barra do Riacho): situação atual dos berços, navios atracados, na barra e esperados, e histórico próprio.

Fonte dos dados: [Vports](https://vports.com.br) - informações públicas de programação e operação.


## Painel web

Aplicação em React, TypeScript e Vite, na pasta `web/`. Pede login (usuário e senha) e, depois de entrar, lê os dados do SCE pela API do Worker (`/api/agora`, contrato v3, mesma origem) e mostra duas telas: Agora e Acessos. Agora traz uma linha por navio, com o progresso em unidades e toneladas; ao clicar na linha abre o detalhe com os porões e a produção dos últimos 3 dias por turno (em tela cheia no celular). A aba Acessos (registro de entradas, falhas, bloqueios e saídas) só aparece para administradores; a API é quem decide, o painel só esconde a aba.

Uma faixa no cabeçalho mostra "SCE lido às HH:MM (há N min)", avisa quando a leitura do SCE falhou e tem o botão "Atualizar". Ao clicar, o botão mostra "Atualizando…", busca de novo `/api/agora` e mostra "Dados atualizados em HH:MM" por alguns segundos. Em erro mostra "Falha ao atualizar", sem apagar os dados da tela. Sessão expirada (401) volta ao login com aviso. O botão "Sair" encerra a sessão.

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
python -m pip install --require-hashes -r coletor/requirements.txt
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

### Fila da Vports

A fila de navios (na barra e esperados) segue um caminho próprio, sem commit no repositório: o workflow `.github/workflows/fila.yml` roda nos minutos 4, 19, 34 e 49 de cada hora (e manualmente, só na `main`), lê as fontes `barra`, `esperados` e `lineup` com `python -m coletor.fila` e envia o resultado por `POST /api/interno/fila` ao Worker, que guarda a última remessa e a entrega em `GET /api/fila` (contrato `api-v3.2-fila`).

```
GitHub Actions (fila.yml) --POST /api/interno/fila, Bearer FILA_TOKEN--> Worker --GET /api/fila--> painel
```

Se uma fonte falha, os navios dela vêm da última remessa enviada com sucesso (cache `fila-cache/`, guardado pelo `actions/cache`) e a fonte aparece como `falhou`. Sem remessa nova há mais de 90 minutos, `GET /api/fila` devolve `desatualizada: true`. Antes da primeira remessa, devolve `503 sem_dados`.

Configuração, uma vez só (o token fica apenas na memória desta sessão e não aparece na tela):

```
FILA_TOKEN_NOVO="$(openssl rand -base64 32)"
printf '%s' "$FILA_TOKEN_NOVO" | (cd worker && npx wrangler secret put FILA_TOKEN)
printf '%s' "$FILA_TOKEN_NOVO" | gh secret set FILA_TOKEN
unset FILA_TOKEN_NOVO
gh variable set WORKER_URL --body 'https://<endereço do Worker>'
```

Execute os comandos em um shell Bash autenticado no Cloudflare e no GitHub, substituindo o endereço do Worker. O mesmo valor aleatório de 32 bytes é enviado aos dois serviços pela entrada padrão, sem arquivo ou cópia para o chat.

`WORKER_URL` precisa ser `https`, sem usuário, senha, caminho ou consulta. Sem `FILA_TOKEN` no Worker, o `POST` responde `401`.

Rodar localmente (use um token de teste):

```
python -m pip install --require-hashes -r coletor/requirements.txt
$env:WORKER_URL = "https://exemplo.workers.dev"
$env:FILA_TOKEN = "<token de teste>"
python -m coletor.fila --cache fila-cache
```

Códigos de saída: `0` enviada, `2` `WORKER_URL` ou `FILA_TOKEN` ausente ou inválido, `3` envio recusado ou sem resposta. O token e a resposta do Worker nunca são impressos.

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

O painel passa a ser servido por um Cloudflare Worker chamado `porto`, com acesso só por usuário e senha. O código fica em `worker/` (TypeScript, Node 22 ou mais novo) e segue o contrato `api-v3` (rotas `POST /api/login`, `POST /api/logout`, `GET /api/sessao`, `GET /api/acessos`, `GET /api/saude` e `GET /api/agora`). `GET /api/agora` entrega o `agora.json` v3 montado pela coleta do próprio Worker e responde `503 sem_dados` até a primeira coleta gravar dados.

- **Login:** usuário e senha, sessão de 12 horas em cookie `sessao` (HttpOnly, Secure, SameSite=Strict), bloqueio de 15 minutos após 5 falhas seguidas por nome de usuário.
- **Senhas:** PBKDF2-SHA256 com sal aleatório de 16 bytes e 10.000 iterações (o plano gratuito limita a CPU a 10 ms por execução; as contas aceitam de 10.000 a 100.000 iterações). Não existe tela de cadastro nem "esqueci a senha".
- **Log de acesso:** cada tentativa grava data e hora, usuário digitado, resultado, IP (`CF-Connecting-IP`) e navegador, por 90 dias. Só administradores leem, em `GET /api/acessos?dias=7` (1 a 90).
- **Armazenamento:** um Durable Object com SQLite (tentativas, sessões encerradas, log e dados da coleta), sem rota pública.
- **Coleta:** um gatilho agendado (`* * * * *`, a cada minuto, em `wrangler.jsonc`) entra no SCE (`https://sce-es.containersol.com.br`) com usuário e senha próprios e lê o painel de viagens em aberto. No máximo 16 requisições por execução, com pelo menos 0,5 segundo entre elas, no máximo 45 segundos por execução e nenhum detalhe novo depois de 40 segundos. Uma trava no armazenamento impede duas coletas ao mesmo tempo: a segunda é registrada como `ignorada` e não faz requisição. Se o painel for igual ao da leitura anterior (hash SHA-256), não é interpretado de novo. A cada execução lê até 4 detalhes de viagem (planejamento por porão e produção por terno), por prioridade: viagem nova, viagem com Realizado ou Últ. Req. diferente, e depois a lida há mais tempo; cada viagem só é relida depois de 10 minutos. As viagens que saem do painel passam pelo painel de encerradas e ficam 48 horas. Redirecionamentos para fora do SCE são recusados, com limite de 2 MB por página. O SCE real usa aspas simples nos atributos do HTML; os leitores aceitam aspas simples e duplas. Sem sessão, o SCE responde 200 com "Usuário não autorizado" (formulário `Fseg` ou `F1`) em vez de redirecionar: o Worker limpa o cookie, entra uma vez e repete a leitura; se ainda assim não houver sessão, a fonte aparece como `falhou` com motivo `sem_sessao`. O Worker envia a senha no máximo 1 vez a cada 10 minutos e, depois de uma recusa de login, de uma falha no envio do login ou de `sem_sessao`, `login_recusado` ou `layout_mudou` logo após um login, espera 30 minutos antes de tentar de novo (`login_em_espera`, sem nenhuma requisição a `/Login/`). Cada login grava uma linha de diagnóstico só com campos fixos (status, tamanho, presença de cookie e de `redirInfo`), nunca valores.
- **Dados parciais:** falha ou layout novo mantém o último dado bom; `fonte` em `/api/agora` mostra `ok`, `falhou`, `layout_mudou` ou `sem_credencial`, e `verificado_em` avança mesmo na falha enquanto `lido_em` só avança com leitura bem-sucedida. A resposta segue o contrato `api-v3`.
- **Saúde da coleta:** `GET /api/saude`, só para administradores (401 sem sessão, 403 para usuário comum, `Cache-Control: no-store`), mostra a última execução, a última leitura boa, as falhas seguidas, o bloqueio de login, a contagem das últimas 24 horas por resultado e por motivo e as 200 execuções mais recentes. O histórico fica 7 dias em `coleta_execucoes`. `/api/agora` ganhou `motivo` (null quando a fonte é `ok`), `falhas_seguidas` e `intervalo_coleta_s`.

### Logs e motivos da coleta

Cada execução escreve uma linha `ciclo` (resultado, motivo, etapa, tempo, requisições, login, mudanças) e, no máximo, 22 linhas de detalhe (`requisicao`, `login`, `falha`, `aviso`), todas em JSON com campos fixos e com o mesmo `execucao`. Nunca saem usuário, senha, cookie, token, corpo de página, IP, nome de pessoa nem mensagem de erro; de uma exceção só o nome da classe. O log de invocação do Cloudflare fica desligado, e os logs ficam em Workers & Pages, `porto`, Observability (amostragem de 100%).

O evento `login` traz `resultado` e `erros` da resposta do SCE e os nomes das chaves; só quando o `resultado` é `ERROR` entra `mensagem_sce`, texto do SCE sem usuário, dígitos em sequência, HTML nem caracteres de controle, cortado em 120 caracteres.

```powershell
cd worker
npx wrangler login
npm run logs
```

`npm run logs` abre o `wrangler tail --format json` com o login local do wrangler e imprime uma linha por execução agendada (`HH:MM:SS resultado motivo=... etapa=... ms=... req=... cpu=...ms`), com os avisos e as falhas logo abaixo. Eventos `fetch` são descartados na hora, porque trazem IP e navegador dos usuários. Não cole nem grave a saída bruta do `wrangler tail` em arquivo do repositório, em tarefa ou em conversa; use só a saída do `npm run logs`.

| Motivo | O que significa | O que fazer |
| --- | --- | --- |
| `sem_credencial` | Faltam os secrets `USUARIO_PORTO` ou `SENHA_PORTO` | Publicar os secrets no Worker |
| `credencial_invalida` | Usuário ou senha com caracteres que o SCE não aceita | Conferir os secrets |
| `login_recusado` | O SCE recusou o login | Conferir a senha no SCE; há espera de 30 minutos |
| `login_em_espera` | Aguardando o intervalo entre logins; nenhuma requisição foi feita | Nada, é proposital |
| `sem_sessao` | Mesmo depois do login o SCE não deu sessão | Conferir o usuário no SCE; há espera de 30 minutos |
| `http_status` | O SCE respondeu com erro HTTP | Ver `status_http`; costuma ser instabilidade do SCE |
| `redirecionamento_recusado` | O SCE tentou mandar para outro endereço | Investigar antes de continuar |
| `tempo_esgotado` | O SCE demorou além do limite | Esperar; se persistir, o SCE está lento ou fora |
| `grande_demais` | Página acima de 2 MB | Avisar o desenvolvedor |
| `vazio` | Resposta sem conteúdo | Esperar a próxima execução |
| `rede` | Falha de conexão com o SCE | Esperar a próxima execução |
| `layout_mudou` | A página do SCE mudou de formato (em `login_formulario` o campo que mudou aparece em `campo`) | Avisar o desenvolvedor; o último dado bom é mantido |
| `limite_requisicoes` | Chegou ao máximo de 16 requisições | Avisar o desenvolvedor se repetir |
| `erro_interno` | Erro inesperado do Worker, com o nome da classe em `erro` | Avisar o desenvolvedor |

### Segredos do Worker

Ficam só no Cloudflare e nunca passam pelo GitHub nem pelo repositório:

| Nome | Uso |
| --- | --- |
| `SESSAO_CHAVE` | Texto aleatório com pelo menos 32 bytes que assina o cookie. Sem ele ninguém entra |
| `USUARIOS` | Lista JSON dos usuários com hash, sal, iterações e perfil. Publicada pelo comando `npm run usuario` |
| `FILA_TOKEN` | Token com pelo menos 32 caracteres que autoriza `POST /api/interno/fila`. É o único secret também guardado no GitHub (secret `FILA_TOKEN`, usado pelo `fila.yml`). Sem ele o `POST` responde `401` |
| `USUARIO_PORTO` e `SENHA_PORTO` | Usuário e senha do SCE usados pela coleta. Sem eles, `/api/agora` fica em `503 sem_dados` e a fonte aparece como `sem_credencial` |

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
- **Antes do deploy desta versão:** usuários criados antes (com 100.000 iterações) continuam válidos, mas cada login deles gasta cerca de dez vezes mais CPU e pode estourar o limite de 10 ms do plano gratuito. Recrie todos pelo comando acima (`npm run usuario -- definir <nome>`), que já gera o hash com 10.000 iterações, antes de publicar. A conta fica recusada se tiver menos de 10.000 ou mais de 100.000 iterações.

### Medir a CPU

```powershell
cd worker
npm run medir-cpu
```

Mede, em Node e com `process.cpuUsage`, o gasto de CPU do login, da leitura de cada fonte, da consolidação e da resposta de `/api/agora`, e compara cada etapa com o limite de 10 ms. É uma estimativa local, não a CPU cobrada em produção.

#### Medir a CPU em produção

```powershell
cd worker
npx wrangler login
npm run medir-cpu-prod
```

Abre o `wrangler tail --format json` com o login local do wrangler (sem token em arquivo ou variável do repositório) e mostra só `cpuTime`, `wallTime` e `outcome` dos eventos `scheduled`, que acontecem a cada minuto. Por padrão espera 12 execuções (12 minutos), ou o número passado depois do comando (`npm run medir-cpu-prod -- 6`). Eventos `fetch` são descartados na hora, porque trazem IP e navegador dos usuários. Não grave a saída bruta do `tail` em arquivo do repositório. O motivo de cada falha aparece em `npm run logs` e em `GET /api/saude`.

### Deploy

O deploy é feito pelo workflow `.github/workflows/worker.yml` a cada push na `main` com mudança em `worker/` ou `web/` (e manualmente por "Run workflow"). Ele monta o site, roda lint, tipos e testes do Worker e só então publica. Antes do primeiro deploy, crie no repositório (Settings, Secrets and variables, Actions) os secrets `CLOUDFLARE_API_TOKEN` (modelo "Edit Cloudflare Workers") e `CLOUDFLARE_ACCOUNT_ID`. Os secrets do Worker da tabela acima não entram no GitHub, exceto `FILA_TOKEN`, que também é secret do repositório para o `fila.yml`.
