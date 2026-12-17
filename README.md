# Inventário Alvoar

Sistema para substituir as folhas de papel do inventário. Os conferentes anotam a contagem no celular e a analista de inventário recebe tudo já digitado, com a **data de validade** e a **criticidade** de cada item, pronto para exportar para Excel e mandar por e-mail.

## O problema

Hoje, os dois conferentes contam os dois armazéns (FRIO e SECO) e anotam em folhas: código do material, quantidades e validade. A analista digita cada linha na planilha de totalização, que não tem campo de validade. Depois monta à mão a planilha de criticidade (dias para vencer e % de vida útil). Esse é o processo de quase todas as filiais.

## Como o sistema funciona

| Quem | Onde | O que faz |
|---|---|---|
| Conferente 1 e Conferente 2 | Celular, pelo navegador (`#conferente-1`, `#conferente-2`) | Escolhe o armazém e anota código, caixas, unidades avulsas e validade. Vê na hora a descrição e a criticidade. Envia para a analista e pode exportar a própria contagem para Excel. |
| Analista de inventário | Computador (`#analista`) | Recebe todas as linhas com data, filtra por data, armazém, conferente e criticidade. Baixa o Excel e monta o e-mail com o resumo. |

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
- **Quantidade total:** caixas × unidades por caixa + unidades avulsas. Sem a quantidade de unidades por caixa no cadastro, o total aparece como `?` quando as duas colunas estão preenchidas.

### Excel exportado pela analista

1. **Criticidade:** o mesmo formato da planilha de criticidade usada hoje. Tem dias para vencer (com cor por armazém), validade, armazém, material, descrição, quantidade e % de vida útil colorido.
2. **Contagem Física:** as colunas da aba de mesmo nome da planilha de totalização (Nº Folha, Equipe, Centro, Depósito, Material, Qtde., Obs., Digitador), mais a validade. É só copiar e colar.
3. **Consolidado:** a soma por material e armazém, com a menor validade.

O botão **Enviar por e-mail** monta o assunto e o texto com o resumo e os itens críticos, e abre o programa de e-mail. A planilha baixada é anexada à mão.

## Estrutura do repositório

```
index.html            página única (conferente e analista)
app.js                toda a lógica
app.css               visual
config.js             onde se conecta o banco de dados
supabase/schema.sql   tabelas, segurança e visão de criticidade
dados/produtos-exemplo.csv   modelo para importar o cadastro de produtos
```

## Como colocar no ar

### 1. Testar em modo demonstração

Sem configurar nada, o sistema roda em **modo demonstração**: os dados ficam só no navegador. Abra `index.html` por um servidor local, por exemplo `python -m http.server`, e use as três telas no mesmo navegador.

### 2. Banco de dados (Supabase, plano gratuito)

1. Crie um projeto em [supabase.com](https://supabase.com).
2. Em **SQL Editor**, cole e rode `supabase/schema.sql`.
3. Em **Authentication > Users**, crie o usuário da analista com e-mail e senha.
4. Em **Project Settings > API**, copie a **Project URL** e a chave **anon public** para `config.js`.

### 3. Publicar no GitHub Pages

1. Suba esta pasta para um repositório no GitHub.
2. Vá em **Settings > Pages**, escolha **Deploy from a branch**, branch `main` e pasta `/ (root)`.
3. O endereço fica `https://<usuario>.github.io/<repositorio>/`.
   - Conferente 1: `…/#conferente-1`
   - Conferente 2: `…/#conferente-2`
   - Analista: `…/#analista`
4. No celular do conferente, abra o link e use **Adicionar à tela inicial** para virar um ícone de aplicativo.

### 4. Cadastro de produtos

Na tela da analista, aba **Produtos**, importe um CSV ou Excel com as colunas `codigo`, `descricao`, `armazem` (FRIO ou SECO), `vida_util_dias` e `un_por_caixa`. O arquivo `dados/produtos-exemplo.csv` serve de modelo. As vidas úteis desse arquivo foram estimadas a partir da planilha de criticidade e precisam ser confirmadas.

## Segurança

- Os conferentes **não fazem login**: só leem o cadastro de produtos e inserem contagens. Não conseguem ler nem apagar contagens de ninguém.
- A analista entra com e-mail e senha e pode ler, excluir linhas e editar o cadastro.
- A chave `anon` no `config.js` é pública por natureza. Quem protege os dados são as regras do `schema.sql`.
- Quem tiver o link do conferente consegue enviar contagens. Para uso real, a próxima etapa é um login simples (PIN) por conferente.

## Pontos a confirmar

- [ ] As duas colunas de quantidade da folha de papel são **caixas** e **unidades avulsas**? O app foi feito assim.
- [ ] Vida útil real de cada produto (o cálculo de % depende dela).
- [ ] Centro e depósitos (FRIO e SECO) usados na planilha de totalização, em Configurações.
- [ ] Os dois conferentes sempre dividem os armazéns, ou os dois podem contar o mesmo armazém?

## Próximas versões

- Leitura do código de barras pela câmera do celular
- Recontagem: comparar a contagem dos dois conferentes no mesmo material
- Envio do e-mail com anexo direto pelo sistema (função no Supabase)
- Comparar com o estoque do sistema (MB52) e calcular a diferença
