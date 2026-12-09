# Porto de Vitória - Painel

Painel com a movimentação dos portos da Vports (Vitória, Vila Velha e Barra do Riacho): situação atual dos berços, navios atracados, na barra e esperados, e histórico próprio.

Fonte dos dados: [Vports](https://vports.com.br) - informações públicas de programação e operação.

## Coletor de dados

O coletor lê seis páginas públicas da Vports (navios atracados, na barra e esperados, lineup, painel de berços e agenda de berços), normaliza os dados e grava arquivos JSON em `dados/`. Um workflow do GitHub Actions roda a cada 30 minutos e publica as mudanças em `main`.

### Rodar localmente

Requer Python 3.13.

```
python -m pip install -r requirements-dev.txt
python -m coletor --dados dados
```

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

`.github/workflows/coletar.yml` roda a cada 30 minutos e também sob demanda. Ele só faz commit se algo em `dados/` mudou, com a mensagem `chore(dados): coleta AAAA-MM-DD HH:MM`. Se o coletor sair com código diferente de zero, os dados bons são publicados e o job termina em falha.

### Estrutura de `dados/`

Todos os arquivos têm `"versao": 1`, datas ISO com `-03:00` e `null` para valores ausentes.

| Arquivo | Conteúdo |
| --- | --- |
| `agora.json` | Situação atual: resumo, navios, berços, agenda e status de cada fonte |
| `visitas/AAAA-MM.json` | Histórico de visitas de navios por mês do primeiro avistamento |
| `bercos/AAAA-MM.json` | Status de cada berço, uma foto por hora |
| `diario/AAAA.json` | Agregados por dia: máximos, atracações, espera, ocupação e toneladas |
| `coleta.json` | Última coleta, última com mudança e saúde de cada fonte |
| `indice.json` | Lista dos arquivos mensais e anuais existentes |
