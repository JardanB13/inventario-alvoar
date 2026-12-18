# Endereço do sistema

Hoje o site abre em `https://jardanb13.github.io/inventario-alvoar/`, que mostra o usuário pessoal do GitHub. A API (`https://inventario-alvoar.onrender.com`) não mostra.

Duas formas de ter um endereço só da empresa:

1. **Organização no GitHub** (grátis): criar a organização `alvoar` (ou outro nome livre) e transferir o repositório para ela. O site passa a ser `https://alvoar.github.io/inventario-alvoar/`. O GitHub redireciona o endereço antigo do repositório, mas não o do Pages, então os celulares precisam do link novo.
2. **Domínio próprio**: com um domínio da empresa (ex.: `inventario.alvoar.com.br`), cadastrar em **Settings > Pages > Custom domain** e criar o registro CNAME no provedor do domínio.

Nos dois casos, depois da troca:
- atualizar `ORIGENS_PERMITIDAS` no Render com o endereço novo;
- mandar o link novo para os conferentes (a fila do celular é por endereço, então linhas ainda não enviadas no endereço antigo precisam ser enviadas antes da troca).
