# Modelo de dados

Todas as tabelas ficam no PostgreSQL do Neon com o prefixo `inv_`, porque o banco é dividido com o `controle-paletes` e o `disponibilidade-frota`. A estrutura é criada em versões (`inv_schema_versao`), e cada versão só acrescenta: nenhuma linha existente é alterada ou apagada. O mesmo esquema está em SQL puro em `db/migracoes/`.

## Cadastros

### inv_armazens
| Coluna | Tipo | Observação |
|---|---|---|
| codigo | texto (PK) | `FRIO`, `SECO` |
| nome | texto | Nome exibido |
| deposito | texto | Código do depósito na planilha de totalização (ex.: PACB) |
| ordem | inteiro | Ordem na tela |
| ativo | booleano | Armazém inativo some do app |

### inv_conferentes
| Coluna | Tipo | Observação |
|---|---|---|
| id | serial (PK) | |
| nome | texto, único | É o mesmo texto gravado em `inv_contagens.conferente` |
| ordem | inteiro | Define o link: o 1º ativo é `#conferente-1`, o 2º é `#conferente-2` |
| ativo | booleano | Desativar mantém o histórico das contagens |
| criado_em | data e hora | |

Como o link e a fila do celular (`inv.fila.N`) usam a posição, trocar a ordem dos conferentes troca também quem abre cada link. Para renomear, basta mudar o nome: as linhas antigas continuam com o nome antigo.

### inv_produtos
| Coluna | Tipo | Observação |
|---|---|---|
| codigo | texto (PK) | Código do material |
| descricao | texto | |
| armazem | texto | Armazém usual |
| vida_util_dias | inteiro | Base da criticidade em % |
| un_por_caixa, un_por_palete | inteiro | Base do total em unidades |
| atualizado_em | data e hora | |

Carregado de `dados/sku-produtos.csv` a cada início. Só completa campos vazios: o que a analista cadastrou não é sobrescrito.

### inv_config
Chave e valor (JSON):
- `regras`: `{"usoAtencao":20,"usoCritico":35,"diasCritico":15,"diasAtencao":45}`. É pública, porque o celular usa para pintar as linhas.
- `exportacao`: centro e e-mail de destino. Só a analista lê.

## Contagem

### inv_inventarios
Uma sessão de inventário por **data + armazém** (único). Status `aberto` ou `fechado`, com `aberto_em`, `fechado_em` e `observacao`. É criada sozinha quando chega a primeira linha. Com a sessão fechada, o servidor recusa linhas novas e correções.

### inv_contagens
Uma linha da folha do conferente.

| Coluna | Observação |
|---|---|
| id | Gerado no celular (UUID): reenviar não duplica |
| inventario_id | Sessão (`inv_inventarios.id`). Linhas de antes da versão 2 ficam vazias e são ligadas quando a sessão é fechada ou reaberta |
| inventario_data, armazem | Data e armazém da contagem |
| conferente | Nome do conferente |
| pagina, numero | Página e Nº da linha na folha |
| material, descricao, item_novo | Código; descrição; se o código não estava no cadastro |
| qtd_paletes, qtd_caixas, qtd_unidades | Pelo menos uma é obrigatória |
| validade, obs | |
| anotado_em, enviado_em, atualizado_em | Quando foi anotada, enviada pela primeira vez e corrigida pela última vez |
| excluido_em, excluido_por | Exclusão lógica |

Índices: `(inventario_data, armazem)` e `validade`.

### inv_recontagens
2ª e 3ª contagem dos itens que deram erro no Físico × Sistema (estrutura v3).

| Coluna | Observação |
|---|---|
| id | Gerado no painel: salvar de novo não duplica |
| inventario_data, armazem | Data e armazém da 1ª contagem que está sendo corrigida |
| material, descricao, validade | O item recontado (validade vazia = linhas sem validade) |
| rodada | 2 ou 3. Um item tem no máximo uma linha por rodada (a API garante) |
| qtd_paletes, qtd_caixas, qtd_unidades | O que foi recontado (vazio = ainda não recontado) |
| obs | |
| status | `aberta` ou `corrigida`. Mudar a quantidade de um item corrigido volta para `aberta` |
| criado_em, atualizado_em, corrigido_em, excluido_em | |

**Corrigir** (`POST /api/recontagens/corrigir`): para cada item com quantidade, vale a 3ª contagem (senão a 2ª). Para cada conferente que contou aquela data e armazém, as linhas do item na 1ª contagem são excluídas logicamente (`excluido_por` = "2ª contagem" ou "3ª contagem", com registro no histórico) e entra uma linha nova em `inv_contagens` com id `rec-…` fixo por item e conferente, no Pág/Nº da primeira linha substituída. Corrigir de novo atualiza essa mesma linha.

## Histórico

### inv_auditoria
Cada correção, exclusão, restauração, fechamento, reabertura e mudança de cadastro ou de regra: `quando`, `quem` (analista, nome do conferente ou sistema), `acao`, `alvo`, `alvo_id` e `detalhe` (JSON, com o valor anterior nas correções).

## Relações

```
inv_armazens.codigo  ←  inv_inventarios.armazem, inv_contagens.armazem
inv_inventarios.id   ←  inv_contagens.inventario_id
inv_conferentes.nome ←  inv_contagens.conferente
inv_produtos.codigo  ←  inv_contagens.material   (item novo pode não existir no cadastro)
```

As relações não têm chave estrangeira no banco, de propósito: o celular pode mandar um item novo ou o nome de um conferente renomeado, e a linha nunca deve ser recusada por isso.

## Divergências

Não é tabela: o painel calcula a partir de `inv_contagens`. Agrupa por data, armazém, material e validade, soma o total de cada conferente e classifica em **diferente**, **só um contou** ou **bateu**. Sem fator de conversão no cadastro, compara palete, caixas e unidades separadamente.
