# Inventário Alvoar

Sistema da Alvoar Lácteos que substitui as folhas de papel do inventário físico. Os conferentes anotam a contagem no celular e a analista de inventário recebe tudo já digitado, com a **data de validade**, a **criticidade** de cada item e a **comparação entre os conferentes**, pronto para exportar para Excel e mandar por e-mail.

## O problema

Hoje dois conferentes contam os armazéns FRIO e SECO e anotam em folhas: página, nº da linha, código do material, quantidades (palete, caixas, unidades) e validade. A analista digita cada linha na planilha de totalização, que não tem campo de validade, e depois monta à mão a planilha de criticidade (dias para vencer e % de vida útil usada). Esse é o processo de quase todas as filiais.

## Como o sistema funciona

| Quem | Onde | O que faz |
|---|---|---|
| Conferente | Celular, pelo navegador (`#conferente-1`; hoje só o Conferente 1 conta tudo) | Anotam o produto (código), a quantidade em **palete, caixas e unidades** (com o total em unidades na hora) e a validade (`24-1`), e tocam em Adicionar. O Nº da linha é automático. Duas abas: **Anotar** e **Enviar**. Em Enviar, um botão manda tudo para a analista (inclusive correções e exclusões de linhas já enviadas); sem internet, geram o arquivo da contagem. Funciona sem sinal. |
| Analista de inventário | Computador (`#analista`) | Quatro abas: **1ª contagem** (visões Linhas e Por produto, com importar arquivo, e-mail, Excel e **Limpar datas**: tira do painel os inventários já feitos, sem apagar nada; voltam em Configurações > Inventários > Mostrar de novo), **2ª contagem** e **3ª contagem** (recontagem só dos itens com erro no Físico × Sistema, com Corrigir e exportar) e **Físico × Sistema** (confronta a planilha da contagem com a do sistema e mostra as pendências), e o botão **Configurações** com Inventários (abrir/fechar cada data + armazém), Produtos, Conferentes, Regras e exportação e Histórico. Baixa o Excel e monta o e-mail. |

### Regras principais

- **Validade rápida:** o conferente digita `24-1`, `2401` ou `24/1/27`. Sem ano, usa o ano da contagem; se a data ficar mais de 60 dias no passado, passa para o ano seguinte.
- **Nada se perde sem sinal:** cada linha fica salva no celular até ser enviada e tem um identificador único. Reenviar igual não duplica; reenviar corrigida **atualiza** a linha no servidor (e fica no histórico).
- **Item novo:** um código fora do cadastro vai como "item novo", com a descrição que o conferente digitar.
- **Criticidade** (regra da planilha ContFifo, ajustável em Cadastros > Regras e exportação): % da vida útil **já usada**.

  | Faixa | Regra padrão |
  |---|---|
  | Vencido | A validade já passou |
  | Crítico | Mais de 35% da vida útil usada |
  | Atenção | Mais de 20% usada |
  | OK | Até 20% usada |

  Produto sem vida útil cadastrada usa os dias: até 15 é crítico, até 45 é atenção.
- **Total em unidades:** palete × un/palete + caixas × un/caixa + unidades. Sem o fator no cadastro, o total aparece como `?`.
- **Divergências:** para cada data, armazém, produto e validade, compara o total de cada conferente. Mostra o que ficou diferente, o que só um contou e o que bateu, com Pág/Nº para a recontagem.
- **Sessão de inventário:** cada data + armazém é uma sessão, aberta sozinha na primeira linha recebida. Quando a analista **fecha**, o servidor recusa linhas novas ou corrigidas e o celular mostra o motivo. Dá para reabrir.
- **Físico × Sistema:** a analista coloca a planilha da contagem (ou usa a contagem do app de um conferente) e a planilha do sistema (SAP MB52, Protheus, .xlsx, .xls, .csv ou .txt). O sistema acha sozinho o cabeçalho e as colunas de código, quantidade e descrição (dá para trocar), ignora os zeros à esquerda do código do SAP, lê números como `1.234,5` e soma por produto. Pode filtrar uma coluna (depósito, equipe…): no arquivo exportado pelo app já filtra um conferente, e no do sistema já escolhe o depósito cadastrado para o armazém. O resultado mostra o que **bateu**, **falta**, **sobra**, **só no físico** e **só no sistema**, com a diferença em unidades e em %. As pendências marcadas vão direto para a **2ª contagem** (uma linha por validade contada) e o resultado sai em Excel. As planilhas não vão para o servidor: ficam só no navegador da analista.
- **2ª e 3ª contagem:** depois do Físico × Sistema, a analista digita ou cola na aba **2ª contagem** os códigos que deram erro (ou traz as divergências do Conferente 1 × 2). Cada validade contada vira uma linha, com a 1ª contagem de cada conferente ao lado; ela digita palete, caixas e unidades recontados e vê a diferença. Se ainda tiver erro, o botão **3ª contagem** manda o item para a aba seguinte (ou todos os que não bateram de uma vez).
- **Corrigir:** o botão **Corrigir e exportar Excel** pega a última recontagem de cada item (a 3ª, se tiver quantidade; senão a 2ª) e substitui as linhas da 1ª contagem daquela data e armazém, para cada conferente, no mesmo endereço da folha e com a observação "2ª contagem" ou "3ª contagem". As linhas antigas saem por exclusão lógica (ficam no Histórico e podem ser restauradas). Em seguida baixa o Excel já corrigido, com a aba extra **Recontagem** (1ª, 2ª, 3ª e a quantidade que valeu). Corrigir de novo não duplica.
- **Nada some do banco:** a exclusão é lógica (a linha fica guardada com quem excluiu e quando) e pode ser restaurada pelo histórico.

### Excel exportado pela analista

1. **Painel de Controle:** Pág, Nº, Produto, Descrição, Palete, Caixas, Unid., Total, Data e Dias p/ vencer com as cores da criticidade.
2. **Contagem Física:** as colunas da aba de mesmo nome da planilha de totalização (Nº Folha, Equipe, Centro, Depósito, Material, Qtde.…), mais a validade. É só copiar e colar.
3. **Consolidado:** a soma por material e armazém, com a menor validade.
4. **Recontagem** (só no Excel do botão Corrigir): produto, validade, 1ª contagem de cada conferente, 2ª, 3ª e a quantidade corrigida.

## Arquitetura

O mesmo padrão do `controle-paletes` e do `disponibilidade-frota`:

- **Banco:** PostgreSQL no Neon, o mesmo banco dos outros sistemas. Todas as tabelas deste usam o prefixo `inv_`.
- **API:** FastAPI + SQLAlchemy no Render (Docker, plano grátis). A API também serve o site, então o sistema funciona inteiro pelo endereço do Render.
- **Site:** HTML, CSS e JavaScript sem build, publicado no GitHub Pages. É um PWA: abre sem sinal e guarda a contagem no celular.

Modelo de dados completo em [docs/modelo-de-dados.md](docs/modelo-de-dados.md).

```
inv_armazens ─┐                       inv_conferentes
              │                              │ (nome)
inv_inventarios (data + armazém, aberto/fechado)
              │ 1:N                          │
              └──────── inv_contagens ───────┘
                            │ material
                       inv_produtos (SKU: vida útil, un/caixa, un/palete)

inv_config (regras, exportação) · inv_auditoria (histórico) · inv_schema_versao
```

### Rotas da API

| Rota | Quem usa | Login |
|---|---|---|
| `GET /api/cadastros` | App (conferentes ativos, armazéns, regras de cor) | Não |
| `GET /api/produtos` | Conferentes (descrição do material) | Não |
| `POST /api/contagens` | Conferentes (envio e correção) | Não |
| `POST /api/contagens/excluir` | Conferente (apaga linhas que ele mesmo enviou) | Não |
| `POST /api/login` | Analista | Senha `SENHA_ANALISTA` (limite de tentativas) |
| `GET /api/contagens`, `DELETE /api/contagens/{id}`, `POST /api/contagens/{id}/restaurar` | Analista | Token (12 h) |
| `GET /api/inventarios`, `POST /api/inventarios/{data}/{armazem}/fechar` e `/reabrir`, `POST /api/inventarios/ocultar` | Analista | Token |
| `POST /api/produtos` | Analista | Token |
| `GET/POST /api/recontagens`, `DELETE /api/recontagens/{id}`, `POST /api/recontagens/corrigir` | Analista (2ª e 3ª contagem) | Token |
| `GET/POST/PATCH /api/conferentes`, `GET/PATCH /api/armazens` | Analista | Token |
| `PUT /api/config/regras`, `GET/PUT /api/config/exportacao`, `GET /api/auditoria` | Analista | Token |
| `GET /vivo` | Checagem do Render (não toca no banco) | Não |
| `GET /saude` | Conferência completa: banco e versão da estrutura (503 se o banco cair) | Não |

## Estrutura do repositório

```
index.html, config.js, sw.js, manifest.webmanifest   o site (publicado no GitHub Pages)
css/app.css                   visual (tema escuro, cor do armazém em uso)
js/nucleo.js                  utilidades, armazenamento local e datas
js/regras.js                  criticidade, total em unidades e divergências
js/dados.js                   API ou modo demonstração; cadastros
js/conferente.js              app do conferente
js/analista.js                painel da analista
js/excel.js                   leitura de planilhas, Excel e e-mail
js/app.js                     rotas (#conferente-N, #analista) e início
api/                          API FastAPI
  main.py                     monta a aplicação
  config.py                   variáveis de ambiente
  banco.py                    conexão e tabelas
  migracoes.py                estrutura do banco em versões (só acrescenta)
  cadastro_sku.py             cadastro base de produtos (dados/sku-produtos.csv)
  seguranca.py                login da analista
  esquemas.py                 validação do que chega
  rotas/                      endpoints por assunto
db/migracoes/                 o mesmo esquema em SQL puro, para rodar no Neon à mão
dados/sku-produtos.csv        cadastro SKU (481 produtos)
tests/                        testes da API (pytest) e das regras do app (node --test)
docs/                         modelo de dados e publicação
Dockerfile, render.yaml       publicação da API no Render
```

## Como colocar no ar

### Banco e API (Render + Neon)

1. No Render, **New > Blueprint** com este repositório. O `render.yaml` já traz tudo.
2. Variáveis: `DATABASE_URL` (connection string do Neon), `SENHA_ANALISTA`. O `SEGREDO_SESSAO` é gerado pelo Render.
3. Ao iniciar, a API aplica as versões de estrutura que faltam (`inv_schema_versao`). Elas **só acrescentam** tabelas, colunas e valores iniciais: nenhuma linha existente é alterada ou apagada.
   Para aplicar à mão, defina `MIGRACOES_AUTOMATICAS=0` no Render e rode `db/migracoes/002_estrutura.sql`, `003_recontagens.sql` e `004_ocultar.sql` no SQL Editor do Neon.
4. Confira em `https://<servico>.onrender.com/saude`: deve responder `"estrutura": 4`.

### Site (GitHub Pages)

A cada versão nova, aumente juntos o `CACHE` do `sw.js` e o `?v=` dos arquivos no `index.html`: assim celulares e computadores pegam a versão nova na primeira vez que abrem ou recarregam a página (e continua abrindo sem internet).


1. Em `config.js`, `API_URL` aponta para o Render.
2. Em **Settings > Pages**, branch `main`, pasta `/ (root)`.
3. Links: `…/#conferente-1`, `…/#conferente-2`, `…/#analista`. No celular, **Adicionar à tela inicial**.

No plano grátis o Render "dorme" depois de 15 minutos sem uso; o primeiro acesso pode levar até 1 minuto. O celular guarda as linhas e envia quando a API responder.

Endereço sem o usuário do GitHub: veja [docs/publicacao.md](docs/publicacao.md).

### Teste local

```
pip install -r requirements.txt -r requirements-dev.txt
uvicorn api.main:app --reload          # sem DATABASE_URL usa SQLite em dados/inventario.db
pytest                                 # testes da API (banco temporário, nunca o Neon)
node --test tests/front/regras.test.mjs   # regras do app
```

Com `API_URL` vazio no `config.js`, o site roda em modo demonstração, com os dados só no navegador.

## Segurança

- Conferentes não fazem login: leem o cadastro e enviam contagens. Só conseguem corrigir ou excluir linhas enviadas com o próprio nome e não leem as contagens dos outros.
- A analista entra com `SENHA_ANALISTA` (comparação em tempo constante, limite de tentativas por IP) e recebe um token de 12 horas.
- Sem `SEGREDO_SESSAO` o servidor gera uma chave aleatória (antes havia um valor padrão conhecido).
- A connection string do Neon e a senha ficam só nas variáveis do Render, nunca no código.
- Quem tiver o link do conferente consegue enviar contagens. Próxima etapa: PIN por conferente.

## Pontos a confirmar

- [ ] Filial, centro e códigos de depósito (FRIO e SECO) da planilha de totalização (Cadastros > Regras e exportação).
- [ ] Nomes reais dos conferentes (Cadastros > Conferentes).
- [ ] Valores suspeitos da aba SKU mantidos como estão: Leite Pasteurizado 400052/400072/400073 com 1 un/palete; Requeijão Camponesa 600582–600585 com palete que não fecha em caixas inteiras.

## Próximas versões

- PIN por conferente
- Leitura do código de barras pela câmera
- Envio do e-mail com anexo direto pelo sistema
