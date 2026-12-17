# Inventário Alvoar

Sistema para substituir as folhas de papel do inventário. Os conferentes anotam a contagem no celular e a analista de inventário recebe tudo já digitado, com a **data de validade** e a **criticidade** de cada item, pronto para exportar para Excel e mandar por e-mail.

## O problema

Hoje, os dois conferentes contam os dois armazéns (FRIO e SECO) e anotam em folhas: código do material, quantidades e validade. A analista digita cada linha na planilha de totalização, que não tem campo de validade. Depois monta à mão a planilha de criticidade (dias para vencer e % de vida útil). Esse é o processo de quase todas as filiais.

## Como o sistema funciona

| Quem | Onde | O que faz |
|---|---|---|
| Conferente 1 e Conferente 2 | Celular, pelo navegador (`#conferente-1`, `#conferente-2`) | Anota no mesmo formato da folha: Página, Nº, Código, Palete, Caixas, Unid. e Data (24-1). Na aba **Exportar**, envia direto para a analista ou gera o arquivo da contagem (Excel) para compartilhar. |
| Analista de inventário | Computador (`#analista`) | **Painel de Controle**: Pág, Nº, Produto, Descrição, Palete, Caixas, Unid., Total, Válido até e Dias p/ vencer com cores. Na aba **Importar**, carrega os arquivos dos conferentes (sem duplicar). Baixa o Excel e monta o e-mail. |

### Regras principais

- **Validade rápida:** o conferente digita `1512` e o sistema entende 15/12. Sem ano, usa o ano da contagem; se a data ficar mais de 60 dias no passado, passa para o ano seguinte. Também aceita `15/12/27`.
- **Nada se perde sem sinal:** cada item fica salvo no celular até ser enviado. Se o envio falhar, basta tentar de novo. Cada linha tem um identificador único, então reenviar não duplica.
- **Item novo:** um código que não está no cadastro é enviado como "item novo", com a descrição que o conferente digitar. É o mesmo conceito da planilha de totalização.
- **Criticidade:** é o % de vida útil que resta, ou seja, dias até vencer ÷ vida útil do produto.

  | Faixa | Regra (ajustável em Configurações) |
  |---|---|
  | Vencido | Validade já passou |
  | Crítico | Menos de 20% da vida útil |
  | Atenção | De 20% a 35% |
  | OK | 35% ou mais |

  Um produto sem vida útil cadastrada usa os dias: até 15 dias é crítico e até 45 dias é atenção.
- **Total em unidades:** palete × un/palete + caixas × un/caixa + unidades. Sem o fator no cadastro de produtos, o total aparece como `?`.

### Excel exportado pela analista

1. **Criticidade:** o mesmo formato da planilha de criticidade usada hoje. Tem dias para vencer (com cor por armazém), validade, armazém, material, descrição, quantidade e % de vida útil colorido.
2. **Contagem Física:** as colunas da aba de mesmo nome da planilha de totalização (Nº Folha, Equipe, Centro, Depósito, Material, Qtde., Obs., Digitador), mais a validade. É só copiar e colar.
3. **Consolidado:** a soma por material e armazém, com a menor validade.

O botão **Enviar por e-mail** monta o assunto e o texto com o resumo e os itens críticos, e abre o programa de e-mail. A planilha baixada é anexada à mão.

## Estrutura do repositório

```
index.html, app.js, app.css   o site (conferente e analista), publicado no GitHub Pages
config.js                     API_URL: endereço da API no Render
api/main.py                   API em FastAPI que grava no banco Neon (tabelas inv_)
Dockerfile, render.yaml       publicação da API no Render (plano grátis)
requirements.txt              dependências da API
.env.example                  variáveis de ambiente da API
dados/produtos-exemplo.csv    modelo para importar o cadastro de produtos
```

## Arquitetura

O padrão é o mesmo do `controle-paletes` e do `disponibilidade-frota`:

- **Banco:** PostgreSQL no Neon, o mesmo banco dos outros sistemas. As tabelas deste usam o prefixo `inv_` (`inv_produtos` e `inv_contagens`) e são criadas sozinhas na primeira vez que a API sobe.
- **API:** FastAPI no Render, com Docker e plano grátis. A API também serve o site, então o sistema funciona inteiro pelo endereço do Render.
- **Site:** GitHub Pages. Ele chama a API, que só aceita chamadas das origens em `ORIGENS_PERMITIDAS`.

| Rota | Quem usa | Login |
|---|---|---|
| `GET /api/produtos` | Conferentes (descrição do material) | Não |
| `POST /api/contagens` | Conferentes (envio da contagem) | Não |
| `POST /api/login` | Analista | Senha `SENHA_ANALISTA` |
| `GET /api/contagens`, `DELETE /api/contagens/{id}`, `POST /api/produtos` | Analista | Token do login (12 horas) |
| `GET /saude` | Render (checagem) | Não |

## Como colocar no ar

### 1. API no Render

1. No Render, escolha **New > Blueprint** e selecione este repositório. O `render.yaml` já traz tudo.
2. Preencha as variáveis:
   - `DATABASE_URL`: a connection string do Neon, a mesma da frota e dos paletes.
   - `SENHA_ANALISTA`: a senha da analista.
3. Depois do deploy, abra `https://<servico>.onrender.com/saude`. Ele deve responder `{"ok":true,"banco":"postgresql"}`.

### 2. Site no GitHub Pages

1. Em `config.js`, coloque o endereço do Render em `API_URL`.
2. Em **Settings > Pages**, escolha a branch `main`, pasta `/ (root)`.
3. Endereços:
   - Conferente 1: `…/#conferente-1`
   - Conferente 2: `…/#conferente-2`
   - Analista: `…/#analista`
4. No celular, abra o link e use **Adicionar à tela inicial**.

No plano grátis, o Render "dorme" depois de 15 minutos sem uso. O primeiro acesso do dia pode levar até 1 minuto. Enquanto isso, o celular do conferente guarda os itens e envia quando a API responder.

### Teste local

```
pip install -r requirements.txt
uvicorn api.main:app --reload
```

Sem `DATABASE_URL`, a API usa SQLite em `dados/inventario.db`. Com `API_URL` vazio no `config.js`, o site roda em modo demonstração, com os dados só no navegador.

### Cadastro de produtos

Na tela da analista, aba **Produtos**, importe um CSV ou Excel com as colunas `codigo`, `descricao`, `armazem` (FRIO ou SECO), `vida_util_dias` e `un_por_caixa`. O arquivo `dados/produtos-exemplo.csv` serve de modelo. As vidas úteis desse arquivo foram estimadas a partir da planilha de criticidade e precisam ser confirmadas.

## Segurança

- Os conferentes não fazem login: só leem o cadastro de produtos e enviam contagens. Não conseguem ler nem apagar contagens.
- A analista entra com a senha `SENHA_ANALISTA` e recebe um token que vale 12 horas.
- A connection string do Neon e a senha ficam só nas variáveis do Render, nunca no código.
- Quem tiver o link do conferente consegue enviar contagens. Para uso real, a próxima etapa é um PIN por conferente.

## Pontos a confirmar

- [ ] As duas colunas de quantidade da folha de papel são **caixas** e **unidades avulsas**? O app foi feito assim.
- [ ] Vida útil real de cada produto (o cálculo de % depende dela).
- [ ] Centro e depósitos (FRIO e SECO) usados na planilha de totalização, em Configurações.
- [ ] Os dois conferentes sempre dividem os armazéns, ou os dois podem contar o mesmo armazém?

## Próximas versões

- Leitura do código de barras pela câmera do celular
- Recontagem: comparar a contagem dos dois conferentes no mesmo material
- Envio do e-mail com anexo direto pelo sistema
- Comparar com o estoque do sistema (MB52) e calcular a diferença
