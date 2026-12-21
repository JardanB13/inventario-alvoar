/* Inventário Alvoar · painel da analista: painel, divergências, inventários, importação e cadastros */
'use strict';

/* =================== ANALISTA =================== */
async function telaAnalista() {
  document.body.dataset.arm = '';
  const s = await DB.sessao();
  if (!s) return telaLogin();
  // aba: contagens | fxs | rc2 | rc3 | inv | cad · vis (dentro de Contagens): linhas | produto | div · cad: prod | conf | regras | hist
  const f = Object.assign({ data: '', armazem: '', conferente: '', nivel: '', busca: '', aba: 'contagens', vis: 'linhas', cad: 'prod', ordem: 'endereco' }, LS.get('inv.filtros', {}));
  // abas da versão anterior (painel, cons, div, importar, prod, cfg) caem no lugar novo
  const ANTIGA = { painel: ['contagens', 'linhas'], cons: ['contagens', 'produto'], div: ['contagens', 'div'], importar: ['contagens', 'linhas'] };
  if (ANTIGA[f.aba]) [f.aba, f.vis] = ANTIGA[f.aba];
  if (f.aba === 'prod') { f.aba = 'cad'; f.cad = 'prod'; }
  if (f.aba === 'cfg') { f.aba = 'cad'; f.cad = 'regras'; }
  if (!['contagens', 'fxs', 'rc2', 'rc3', 'inv', 'cad'].includes(f.aba)) f.aba = 'contagens';
  // com um conferente só não há o que comparar: a visão Conferente 1 × 2 some
  const variosConf = listaConferentes().length > 1;
  if (!['linhas', 'produto', 'div'].includes(f.vis) || (f.vis === 'div' && !variosConf)) f.vis = 'linhas';
  if (!['prod', 'conf', 'regras', 'hist'].includes(f.cad)) f.cad = 'prod';
  const guardaFiltros = () => LS.set('inv.filtros', f);
  let dados = [];

  app.innerHTML = `
  <div class="pag-top">
    <div><h1>Painel da analista</h1></div>
    <div class="acoes-top"><button id="a-atual">Atualizar</button><button id="a-cfg">Configurações</button>${usaApi ? '<button id="a-sair">Sair</button>' : ''}</div>
  </div>
  <nav class="tabs" role="tablist">
    <button role="tab" data-aba="contagens">1ª contagem</button>
    <button role="tab" data-aba="rc2">2ª contagem</button>
    <button role="tab" data-aba="rc3">3ª contagem</button>
    <button role="tab" data-aba="fxs">Físico × Sistema</button>
  </nav>
  <section id="a-cont">
    <div class="barra">
      <div class="seg vis" id="a-vis">
        <button type="button" data-v="linhas">Linhas</button>
        <button type="button" data-v="produto">Por produto</button>
        ${variosConf ? '<button type="button" data-v="div">Conferente 1 × 2</button>' : ''}
      </div>
      <div class="acoes-top">
        <button id="a-imp">Importar arquivo</button>
        <button id="a-mail">E-mail</button>
        <button id="a-xlsx" class="pri">Baixar Excel</button>
      </div>
    </div>
    <div id="a-imp-box" hidden></div>
    <div class="card filtros">
      <div class="row">
        <div><label for="a-data">Data</label><div class="com-botao"><select id="a-data"></select><button type="button" id="a-limpar" title="Esconder do painel o inventário já feito (nada é apagado)">Limpar datas</button></div></div>
        <div><label for="a-arm">Armazém</label><select id="a-arm"><option value="">Todos</option>${listaArmazens().map(a => `<option>${esc(a)}</option>`).join('')}</select></div>
        <div style="flex:2 1 220px"><label for="a-busca">Buscar produto</label><input id="a-busca" type="search" placeholder="Código ou descrição"></div>
      </div>
      <details class="mais-filtros"><summary>Mais filtros</summary><div class="row">
        <div><label for="a-conf">Conferente</label><select id="a-conf"><option value="">Todos</option>${listaConferentes().map(c => `<option>${esc(c)}</option>`).join('')}</select></div>
        <div><label for="a-niv">Criticidade</label><select id="a-niv"><option value="">Todas</option>${Object.entries(NIVEL_TXT).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        <div><label for="a-ord">Ordenar por</label><select id="a-ord"><option value="endereco">Endereço (Pág / Nº)</option><option value="dias">Dias para vencer</option><option value="produto">Produto</option></select></div>
      </div></details>
    </div>
    <div class="kpis" id="a-kpis"></div>
    <div id="a-lista"></div>
  </section>
  <section id="a-outro" hidden>
    <div class="seg sub" id="a-cad" hidden>
      <button type="button" data-c="inv">Inventários</button>
      <button type="button" data-c="prod">Produtos</button>
      <button type="button" data-c="conf">Conferentes</button>
      <button type="button" data-c="regras">Regras e exportação</button>
      <button type="button" data-c="hist">Histórico</button>
    </div>
    <div id="a-corpo"></div>
  </section>`;

  const sel = { data: $('#a-data'), armazem: $('#a-arm'), conferente: $('#a-conf'), nivel: $('#a-niv'), ordem: $('#a-ord'), busca: $('#a-busca') };
  Object.entries(sel).forEach(([k, el]) => { el.value = f[k]; el.oninput = () => { f[k] = el.value; guardaFiltros(); desenhar(); }; });
  if (f.conferente || f.nivel || f.ordem !== 'endereco') $('.mais-filtros').open = true;
  app.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { f.aba = b.dataset.aba; guardaFiltros(); desenhar(); });
  app.querySelectorAll('#a-vis button').forEach(b => b.onclick = () => { f.vis = b.dataset.v; guardaFiltros(); desenhar(); });
  // Configurações (fora das abas): Inventários e os cadastros
  app.querySelectorAll('#a-cad button').forEach(b => b.onclick = () => { if (b.dataset.c === 'inv') f.aba = 'inv'; else { f.aba = 'cad'; f.cad = b.dataset.c; } guardaFiltros(); desenhar(); });
  $('#a-cfg').onclick = () => { f.aba = f.aba === 'cad' || f.aba === 'inv' ? 'contagens' : 'cad'; guardaFiltros(); desenhar(); };
  $('#a-atual').onclick = () => carregar(true);
  // Limpar datas: esconde do painel o inventário já feito (a data escolhida, ou todas). Nada é apagado:
  // volta em Configurações > Inventários > Mostrar de novo, ou sozinho quando chega contagem nova na data.
  $('#a-limpar').onclick = async () => {
    const alvo = dados.filter(r => (!f.data || r.inventario_data === f.data) && (!f.armazem || r.armazem === f.armazem));
    if (!alvo.length) return toast('Nenhuma data para limpar');
    const datasTxt = [...new Set(alvo.map(r => fmtBR(r.inventario_data)))].join(', ');
    if (!confirm(`Tirar do painel ${f.data ? 'a data' : 'as datas'} ${datasTxt}${f.armazem ? ` (${f.armazem})` : ''}?\n\nNada é apagado: para ver de novo, use Configurações > Inventários > Mostrar de novo.`)) return;
    try {
      await DB.ocultarDatas(f.data, f.armazem);
      toast(`${f.data ? 'Data ' + fmtBR(f.data) : 'Datas'} fora do painel. Nada foi apagado.`, 4000);
      f.data = ''; guardaFiltros(); await carregar();
    } catch (e) { toast('Não foi possível limpar: ' + e.message, 5000); }
  };
  $('#a-xlsx').onclick = () => exportarExcel(filtrados(), nomeArquivo());
  $('#a-mail').onclick = () => dialogoEmail(filtrados());
  $('#a-imp').onclick = () => {
    const box = $('#a-imp-box'); box.hidden = !box.hidden;
    $('#a-imp').setAttribute('aria-pressed', !box.hidden);
    if (!box.hidden) abaImportar(box);
  };
  if (usaApi) $('#a-sair').onclick = async () => { await DB.sair(); rota(); };
  const nomeArquivo = () => `Painel de Controle ${f.data ? fmtBR(f.data).replace(/\//g, '-') : 'todas as datas'}${f.armazem ? ' ' + f.armazem : ''}`;

  function enriquecer(r) {
    const p = PRODUTOS.get(String(r.material));
    return { ...r, prod: p, item_novo: !p, descricao: p?.descricao || r.descricao || '', total: qtdTotal(r, p), crit: criticidade(r.validade, p) };
  }
  function filtrados() {
    const q = f.busca.trim().toLowerCase();
    const rows = dados.filter(r => (!f.data || r.inventario_data === f.data) && (!f.armazem || r.armazem === f.armazem) && (!f.conferente || r.conferente === f.conferente)
      && (!f.nivel || r.crit.nivel === f.nivel) && (!q || String(r.material).includes(q) || r.descricao.toLowerCase().includes(q)));
    const ord = {
      endereco: (a, b) => String(a.conferente).localeCompare(String(b.conferente)) || (a.pagina || 0) - (b.pagina || 0) || (a.numero || 0) - (b.numero || 0),
      dias: (a, b) => (a.crit.dias ?? 1e9) - (b.crit.dias ?? 1e9),
      produto: (a, b) => String(a.material).localeCompare(String(b.material)) || (a.crit.dias ?? 1e9) - (b.crit.dias ?? 1e9)
    }[f.ordem] || (() => 0);
    return rows.sort(ord);
  }
  async function carregar(avisar) {
    try {
      await carregarProdutos();
      dados = (await DB.contagens()).map(enriquecer);
      const datas = [...new Set(dados.map(r => r.inventario_data))].sort().reverse();
      sel.data.innerHTML = `<option value="">Todas as datas</option>` + datas.map(d => `<option value="${d}">${fmtBR(d)}</option>`).join('');
      if (f.data && !datas.includes(f.data)) f.data = '';
      if (!f.data && datas.length && !LS.get('inv.filtros', null)) f.data = datas[0];
      sel.data.value = f.data;
      desenhar();
      if (avisar) toast('Dados atualizados');
    } catch (err) { console.error(err); if (err.status === 401) return telaLogin(); toast(err.foraDoAr ? 'Servidor fora do ar no momento. As contagens dos conferentes ficam guardadas nos celulares; tente de novo em alguns minutos.' : 'Erro ao buscar os dados: ' + (err.message || err), err.foraDoAr ? 6000 : 2800); desenhar(); }
  }

  function desenhar() {
    const emCfg = f.aba === 'cad' || f.aba === 'inv';
    $('#a-cfg').setAttribute('aria-pressed', emCfg);
    app.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.aba === f.aba));
    app.querySelectorAll('#a-vis button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === f.vis));
    app.querySelectorAll('#a-cad button').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === 'inv' ? f.aba === 'inv' : f.aba === 'cad' && b.dataset.c === f.cad));
    const emContagens = f.aba === 'contagens';
    $('#a-cont').hidden = !emContagens; $('#a-outro').hidden = emContagens; $('#a-cad').hidden = !emCfg;
    if (!emContagens) {
      const corpo = $('#a-corpo');
      if (f.aba === 'inv') return abaInventarios(corpo);
      if (f.aba === 'fxs') return abaFisicoSistema(corpo);
      if (f.aba === 'rc2' || f.aba === 'rc3') return abaRecontagem(corpo, f.aba === 'rc3' ? 3 : 2);
      if (f.cad === 'prod') return abaProdutos(corpo);
      return abaConfig(corpo, f.cad);
    }
    const rows = filtrados();
    const cnt = n => rows.filter(r => r.crit.nivel === n).length;
    const totalUn = rows.reduce((s, r) => s + (r.total || 0), 0);
    $('#a-kpis').hidden = f.vis === 'div';
    $('#a-kpis').innerHTML = [
      [rows.length, 'linhas'], [new Set(rows.map(r => r.material)).size, 'produtos'], [fmtN(totalUn), 'unidades'],
      [cnt('vencido'), 'vencidos', 'vencido'], [cnt('critico'), 'críticos', 'critico'], [cnt('atencao'), 'em atenção', 'atencao']
    ].map(([v, t, n]) => `<div class="kpi${n && v ? ' k-' + n : ''}"><b>${v}</b><span>${t}</span></div>`).join('');
    const corpo = $('#a-lista');
    if (f.vis === 'div') return abaDivergencias(corpo, rows);
    corpo.innerHTML = f.vis === 'produto' ? tabelaConsolidado(rows) : tabelaPainel(rows);
    corpo.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!confirm('Excluir esta linha? Ela sai do painel para todos, mas fica guardada no histórico e pode ser restaurada.')) return;
      try { await DB.excluir(b.dataset.del); dados = dados.filter(r => r.id !== b.dataset.del); desenhar(); toast('Linha excluída'); } catch (e) { toast('Erro ao excluir: ' + e.message); }
    });
  }

  function tabelaPainel(rows) {
    if (!rows.length) return '<div class="card muted">Nenhuma contagem com esses filtros. Os conferentes enviam pelo app ou você importa o arquivo deles com o botão Importar arquivo.</div>';
    return `<div class="scroll painel"><table><thead>
      <tr class="g"><th colspan="2" class="g-end">Endereço</th><th colspan="2">Produto</th><th colspan="4">Quantidade</th><th class="g-val">Válido até</th><th class="g-dias">Dias</th><th colspan="2"></th></tr>
      <tr><th class="num">Pág</th><th class="num">Nº</th><th>Produto</th><th>Descrição</th><th class="num">Palete</th><th class="num">Caixas</th><th class="num">Unid.</th><th class="num">Total</th><th>Data</th><th>Dias p Venc</th><th>Conferente</th><th></th></tr></thead><tbody>
      ${rows.map(r => `<tr><td class="num end">${esc(r.pagina ?? '')}</td><td class="num end">${esc(r.numero ?? '')}</td><td class="prod">${esc(r.material)}</td>
        <td>${esc(r.descricao)}${r.item_novo ? ' <span class="badge n-atencao">novo</span>' : ''}${r.obs ? `<div class="small muted">${esc(r.obs)}</div>` : ''}</td>
        <td class="num q">${r.qtd_paletes ?? ''}</td><td class="num q">${r.qtd_caixas ?? ''}</td><td class="num q">${r.qtd_unidades ?? ''}</td>
        <td class="num tot">${r.total != null ? fmtN(r.total) : '<span title="Cadastre unidades por caixa/palete em Produtos">?</span>'}</td>
        <td>${fmtCurta(r.validade)}</td><td class="dias d-${r.crit.nivel || 'sem'}">${r.crit.dias != null ? r.crit.dias + ' dias' : ''}</td>
        <td class="small">${esc(r.conferente)} · ${esc(r.armazem)}</td><td><button data-del="${esc(r.id)}" class="mini" title="Excluir linha">Excluir</button></td></tr>`).join('')}
    </tbody></table></div>`;
  }
  function consolidar(rows) {
    const m = new Map();
    rows.forEach(r => {
      const k = r.armazem + '|' + r.material;
      const g = m.get(k) || { armazem: r.armazem, material: r.material, descricao: r.descricao, pal: 0, cx: 0, un: 0, total: 0, semTotal: false, validades: new Set(), menor: null, nivel: null, dias: null };
      g.pal += Number(r.qtd_paletes) || 0; g.cx += Number(r.qtd_caixas) || 0; g.un += Number(r.qtd_unidades) || 0;
      if (r.total == null) g.semTotal = true; else g.total += r.total;
      if (r.validade) { g.validades.add(r.validade); if (!g.menor || r.validade < g.menor) { g.menor = r.validade; g.nivel = r.crit.nivel; g.dias = r.crit.dias; } }
      m.set(k, g);
    });
    return [...m.values()].sort((a, b) => a.armazem.localeCompare(b.armazem) || String(a.material).localeCompare(String(b.material)));
  }
  function tabelaConsolidado(rows) {
    const g = consolidar(rows);
    if (!g.length) return '<div class="card muted">Nada para consolidar.</div>';
    return `    <div class="scroll painel"><table><thead><tr><th>Armazém</th><th>Produto</th><th>Descrição</th><th class="num">Palete</th><th class="num">Caixas</th><th class="num">Unid.</th><th class="num">Total</th><th class="num">Validades</th><th>Menor validade</th><th>Dias p Venc</th></tr></thead><tbody>
    ${g.map(x => `<tr><td>${esc(x.armazem)}</td><td class="prod">${esc(x.material)}</td><td>${esc(x.descricao)}</td><td class="num">${x.pal || ''}</td><td class="num">${x.cx || ''}</td><td class="num">${x.un || ''}</td><td class="num tot">${x.semTotal ? '?' : fmtN(x.total)}</td><td class="num">${x.validades.size}</td><td>${fmtCurta(x.menor)}</td><td class="dias d-${x.nivel || 'sem'}">${x.dias != null ? x.dias + ' dias' : ''}</td></tr>`).join('')}
    </tbody></table></div>`;
  }

  /* ---- Importar arquivo: contagens exportadas pelos conferentes (abre dentro de Contagens) ---- */
  function abaImportar(corpo) {
    let prontas = [];
    corpo.innerHTML = `<div class="card">
      <div class="row-tit"><h2 style="margin:0">Importar contagem dos conferentes</h2><button class="mini" id="i-fechar" type="button">Fechar</button></div>
      <p class="muted">Selecione um ou mais arquivos que os conferentes exportaram pelo app (aba <b>Enviar</b>, em Outras formas de enviar). Pode ser Excel (.xlsx) ou CSV. Linhas que já estão no painel não são duplicadas.</p>
      <label for="i-arq">Arquivos</label><input type="file" id="i-arq" accept=".xlsx,.csv" multiple>
      <div id="i-prev" style="margin-top:12px"></div>
    </div>`;
    $('#i-fechar').onclick = fecharImportar;
    $('#i-arq').onchange = async e => {
      const files = [...e.target.files]; if (!files.length) return;
      $('#i-prev').innerHTML = '<p class="muted">Lendo arquivos…</p>';
      try {
        const existentes = new Set(dados.map(r => r.id));
        prontas = [];
        const erros = [];
        for (const file of files) {
          const linhas = await lerTabela(file);
          const r = linhasParaContagens(linhas);
          r.rows.forEach(x => prontas.push({ ...x, _arq: file.name }));
          r.erros.forEach(x => erros.push(`${file.name}: ${x}`));
        }
        const novas = prontas.filter(r => !existentes.has(r.id));
        const porConf = {}; novas.forEach(r => { porConf[r.conferente] = (porConf[r.conferente] || 0) + 1; });
        $('#i-prev').innerHTML = !prontas.length ? `<p class="warn">Nenhuma linha reconhecida. ${erros.slice(0, 3).map(esc).join(' ')}</p>` : `
          <div class="kpis"><div class="kpi"><b>${prontas.length}</b><span>linhas nos arquivos</span></div><div class="kpi"><b>${novas.length}</b><span>novas para o painel</span></div><div class="kpi"><b>${prontas.length - novas.length}</b><span>já estavam no painel</span></div></div>
          <p class="small">${Object.entries(porConf).map(([c, n]) => `${esc(c)}: ${n}`).join(' · ')}</p>
          ${erros.length ? `<p class="warn small">${erros.length} linhas ignoradas. ${erros.slice(0, 3).map(esc).join(' · ')}</p>` : ''}
          <div class="scroll painel"><table><thead><tr><th>Conferente</th><th class="num">Pág</th><th class="num">Nº</th><th>Produto</th><th class="num">Palete</th><th class="num">Caixas</th><th class="num">Unid.</th><th>Data</th></tr></thead><tbody>
          ${novas.slice(0, 15).map(r => `<tr><td>${esc(r.conferente)}</td><td class="num">${esc(r.pagina ?? '')}</td><td class="num">${esc(r.numero ?? '')}</td><td class="prod">${esc(r.material)}</td><td class="num">${r.qtd_paletes ?? ''}</td><td class="num">${r.qtd_caixas ?? ''}</td><td class="num">${r.qtd_unidades ?? ''}</td><td>${fmtCurta(r.validade)}</td></tr>`).join('')}
          </tbody></table></div>${novas.length > 15 ? `<p class="muted small">e mais ${novas.length - 15} linhas…</p>` : ''}
          <button class="pri wide" id="i-ok" style="margin-top:12px" ${novas.length ? '' : 'disabled'}>${novas.length ? `Importar ${novas.length} linhas para o painel` : 'Nada novo para importar'}</button>`;
        if (novas.length) $('#i-ok').onclick = async () => {
          const b = $('#i-ok'); b.disabled = true; b.textContent = 'Importando…';
          try {
            for (let i = 0; i < novas.length; i += 500) await DB.enviar(novas.slice(i, i + 500).map(({ _arq, ...r }) => r));
            toast(`${novas.length} linhas importadas`); fecharImportar(); f.vis = 'linhas'; LS.set('inv.filtros', f); await carregar();
          } catch (err) { toast('Erro ao importar: ' + err.message); b.disabled = false; b.textContent = 'Tentar de novo'; }
        };
      } catch (err) { console.error(err); $('#i-prev').innerHTML = `<p class="warn">Não foi possível ler: ${esc(err.message)}</p>`; }
    };
  }

  function fecharImportar() {
    const box = $('#a-imp-box'); if (!box) return;
    box.hidden = true; box.innerHTML = ''; $('#a-imp').setAttribute('aria-pressed', 'false');
  }

  function abaProdutos(corpo) {
    if (!window.PF) window.PF = { busca: '', arm: '', sit: '', aberto: false };
    const lst = [...PRODUTOS.values()].sort((a, b) => String(a.codigo).localeCompare(String(b.codigo)));
    corpo.innerHTML = `<div class="card">
      <p>O cadastro dá a descrição ao conferente e calcula o <b>Total</b> (palete × un/palete + caixas × un/caixa + unidades). Importe um CSV ou Excel com as colunas <b>codigo</b>, <b>descricao</b>, <b>armazem</b>, <b>un_por_caixa</b>, <b>un_por_palete</b> e <b>vida_util_dias</b> (só código e descrição são obrigatórios).</p>
      <div class="row"><div><label for="p-arq">Importar produtos</label><input type="file" id="p-arq" accept=".csv,.xlsx,.xlsm"></div>
      <button id="p-modelo" style="flex:0 1 auto">Baixar modelo</button>
      <button id="p-salvar" class="pri" style="flex:0 1 auto">Salvar alterações da tabela</button></div></div>
      <div class="card filtros-prod"><div class="row">
        <div style="flex:2 1 220px"><label for="pf-busca">Filtrar por código ou descrição</label><input id="pf-busca" placeholder="Ex.: 402575, YOBEM, COALHADA" value="${esc(PF.busca)}"></div>
        <div><label for="pf-arm">Armazém</label><select id="pf-arm"><option value="">Todos</option>${listaArmazens().map(a => `<option ${PF.arm === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}<option value="-" ${PF.arm === '-' ? 'selected' : ''}>Sem armazém</option></select></div>
        <div><label for="pf-sit">Situação</label><select id="pf-sit"><option value="">Todos</option><option value="sem-cx" ${PF.sit === 'sem-cx' ? 'selected' : ''}>Sem un. por caixa</option><option value="sem-pal" ${PF.sit === 'sem-pal' ? 'selected' : ''}>Sem un. por palete</option><option value="ok" ${PF.sit === 'ok' ? 'selected' : ''}>Com fatores preenchidos</option></select></div>
        <button id="pf-ok" class="pri" style="flex:0 1 auto;align-self:end">Mostrar produtos</button>
        <button id="pf-limpar" style="flex:0 1 auto;align-self:end">Limpar</button></div></div>
      <p class="muted small" id="pf-info"></p>
      <div id="pf-lista"></div>`;
    const linhaProd = p => `<tr data-c="${esc(p.codigo)}"><td class="prod">${esc(p.codigo)}</td><td>${esc(p.descricao)}</td>
        <td><select data-k="armazem"><option></option>${listaArmazens().map(a => `<option ${p.armazem === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></td>
        <td><input data-k="un_por_caixa" inputmode="numeric" value="${esc(p.un_por_caixa ?? '')}"></td><td><input data-k="un_por_palete" inputmode="numeric" value="${esc(p.un_por_palete ?? '')}"></td><td><input data-k="vida_util_dias" inputmode="numeric" value="${esc(p.vida_util_dias ?? '')}"></td></tr>`;
    const semAcento = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    function mostrar() {
      PF.busca = $('#pf-busca').value.trim(); PF.arm = $('#pf-arm').value; PF.sit = $('#pf-sit').value; PF.aberto = true;
      const termos = semAcento(PF.busca).split(/\s+/).filter(Boolean);
      const vis = lst.filter(p => {
        const txt = semAcento(p.codigo + ' ' + p.descricao);
        if (termos.some(t => !txt.includes(t))) return false;
        if (PF.arm === '-' ? p.armazem : PF.arm && p.armazem !== PF.arm) return false;
        if (PF.sit === 'sem-cx' && p.un_por_caixa) return false;
        if (PF.sit === 'sem-pal' && p.un_por_palete) return false;
        if (PF.sit === 'ok' && !(p.un_por_caixa && p.un_por_palete)) return false;
        return true;
      });
      const LIM = 300, mostra = vis.slice(0, LIM);
      $('#pf-info').textContent = `${lst.length} produtos cadastrados · ${vis.length} no filtro` + (vis.length > LIM ? ` (mostrando os primeiros ${LIM}; refine a busca)` : '') + '. Edite direto na tabela e clique em Salvar.';
      $('#pf-lista').innerHTML = vis.length ? `<div class="scroll painel"><table><thead><tr><th>Código</th><th>Descrição</th><th>Armazém</th><th class="num">Un. por caixa</th><th class="num">Un. por palete</th><th class="num">Vida útil (dias)</th></tr></thead><tbody>${mostra.map(linhaProd).join('')}</tbody></table></div>`
        : '<p class="vazio">Nenhum produto encontrado com esse filtro.</p>';
    }
    $('#pf-ok').onclick = mostrar;
    $('#pf-busca').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); mostrar(); } };
    $('#pf-limpar').onclick = () => { $('#pf-busca').value = ''; $('#pf-arm').value = ''; $('#pf-sit').value = ''; PF.aberto = false; $('#pf-lista').innerHTML = ''; $('#pf-info').textContent = `${lst.length} produtos cadastrados. Use o filtro e clique em Mostrar produtos.`; };
    if (PF.aberto) mostrar(); else $('#pf-info').textContent = `${lst.length} produtos cadastrados. Use o filtro e clique em Mostrar produtos.`;
    $('#p-modelo').onclick = () => {
      const base = lst.length ? lst : DEMO_PRODUTOS;
      const csv = '\ufeffcodigo;descricao;armazem;un_por_caixa;un_por_palete;vida_util_dias\n' + base.map(p => [p.codigo, p.descricao, p.armazem || '', p.un_por_caixa ?? '', p.un_por_palete ?? '', p.vida_util_dias ?? ''].join(';')).join('\n');
      baixar(new Blob([csv], { type: 'text/csv' }), 'produtos-inventario-alvoar.csv');
    };
    $('#p-salvar').onclick = async () => {
      const trs = [...corpo.querySelectorAll('tr[data-c]')]; if (!trs.length) return toast('Mostre os produtos pelo filtro antes de salvar');
      const rows = trs.map(tr => {
        const p = PRODUTOS.get(tr.dataset.c); const g = k => tr.querySelector(`[data-k=${k}]`).value.trim();
        return { codigo: p.codigo, descricao: p.descricao, armazem: g('armazem') || null, un_por_caixa: num(g('un_por_caixa')), un_por_palete: num(g('un_por_palete')), vida_util_dias: num(g('vida_util_dias')) };
      });
      try { await DB.salvarProdutos(rows); await carregar(); toast('Produtos salvos'); } catch (e) { toast('Erro ao salvar: ' + e.message); }
    };
    $('#p-arq').onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      try {
        const linhas = await lerTabela(file);
        const head = linhas[0].map(normCab);
        const col = (...nomes) => head.findIndex(h => nomes.includes(h));
        const ic = col('codigo', 'material', 'cod', 'produto'), id = col('descricao', 'textobrevematerial'), ia = col('armazem', 'tipo'), iv = col('vidautildias', 'vidautil', 'shelflife'),
          iu = col('unporcaixa', 'unidadesporcaixa', 'upc'), ip = col('unporpalete', 'unidadesporpalete', 'upp');
        if (ic < 0 || id < 0) throw new Error('não achei as colunas codigo e descricao');
        const rows = linhas.slice(1).filter(l => l[ic] != null && String(l[ic]).trim()).map(l => {
          const cod = String(l[ic]).trim().replace(/\.0$/, ''), antigo = PRODUTOS.get(cod) || {};
          const arm = ia >= 0 ? String(l[ia] ?? '').trim().toUpperCase() : '';
          const pega = (i, k) => i >= 0 && l[i] !== '' && l[i] != null ? num(l[i]) : (antigo[k] ?? null);
          return { codigo: cod, descricao: String(l[id] ?? '').replace(/\s+/g, ' ').trim() || antigo.descricao || cod,
            armazem: listaArmazens().includes(arm) ? arm : (antigo.armazem ?? null),
            un_por_caixa: pega(iu, 'un_por_caixa'), un_por_palete: pega(ip, 'un_por_palete'), vida_util_dias: pega(iv, 'vida_util_dias') };
        });
        await DB.salvarProdutos(rows); await carregar(); toast(`${rows.length} produtos importados`);
      } catch (err) { console.error(err); toast('Erro na importação: ' + err.message); }
    };
  }

  /* ---- aba Divergências: Conferente 1 × Conferente 2 ---- */
  function abaDivergencias(corpo, rows) {
    // sem o filtro de conferente: a comparação precisa das duas contagens
    const base = dados.filter(r => (!f.data || r.inventario_data === f.data) && (!f.armazem || r.armazem === f.armazem));
    const nomes = listaConferentes().filter(n => base.some(r => r.conferente === n));
    if (nomes.length < 2) { corpo.innerHTML = '<div class="card muted">A comparação aparece quando os dois conferentes tiverem enviado a contagem desta data e armazém.</div>'; return; }
    const q = f.busca.trim().toLowerCase();
    const lst = divergencias(base, nomes.slice(0, 2), PRODUTOS).filter(d => !q || String(d.material).includes(q) || d.descricao.toLowerCase().includes(q));
    const cont = k => lst.filter(d => d.situacao === k).length;
    const cel = c => !c ? '<td class="num muted">não contou</td>' : `<td class="num">${c.semTotal ? `${c.paletes || 0} pal · ${c.caixas || 0} cx · ${c.unidades || 0} un` : fmtN(c.total)}<div class="small muted">${esc(c.enderecos.slice(0, 4).join(', '))}${c.enderecos.length > 4 ? '…' : ''}</div></td>`;
    const SIT = { diferente: ['Diferente', 'critico'], falta: ['Só um contou', 'atencao'], igual: ['Bateu', 'ok'] };
    const [n1, n2] = nomes;
    corpo.innerHTML = `<div class="kpis"><div class="kpi"><b>${cont('diferente')}</b><span>quantidades diferentes</span></div><div class="kpi"><b>${cont('falta')}</b><span>contados por um só</span></div><div class="kpi"><b>${cont('igual')}</b><span>bateram</span></div></div>
    ${lst.length ? `<div class="scroll painel"><table><thead><tr><th>Data</th><th>Armazém</th><th>Produto</th><th>Descrição</th><th>Validade</th><th class="num">${esc(n1)}</th><th class="num">${esc(n2)}</th><th class="num">Diferença</th><th>Situação</th></tr></thead><tbody>
    ${lst.map(d => `<tr><td>${fmtCurta(d.inventario_data)}</td><td>${esc(d.armazem)}</td><td class="prod">${esc(d.material)}</td><td>${esc(d.descricao)}</td><td>${fmtCurta(d.validade)}</td>${cel(d.por[n1])}${cel(d.por[n2])}<td class="num">${d.diferenca != null && d.diferenca !== 0 ? fmtN(d.diferenca) : ''}</td><td><span class="badge n-${SIT[d.situacao][1]}">${SIT[d.situacao][0]}</span></td></tr>`).join('')}
    </tbody></table></div>` : '<div class="card muted">Nada para comparar com esses filtros.</div>'}`;
  }

  /* ---- Físico × Sistema: confronta a planilha da contagem com a do sistema ---- */
  // As planilhas ficam só neste navegador (não vão para o servidor). O resultado fica guardado
  // para não sumir ao trocar de aba; as pendências podem ir direto para a 2ª contagem.
  const FX = { fis: null, sis: null, fonte: LS.get('inv.fxs.fonte', 'planilha'), conf: '', sit: 'pend', busca: '', sel: new Set(), res: LS.get('inv.fxs', null) };
  function abaFisicoSistema(corpo) {
    const datas = [...new Set(dados.map(r => r.inventario_data))].sort().reverse();
    const arms = listaArmazens();
    const rc = Object.assign({ data: '', arm: '' }, LS.get('inv.rc', {}));
    if (!datas.includes(rc.data)) rc.data = f.data && datas.includes(f.data) ? f.data : datas[0] || '';
    if (!arms.includes(rc.arm)) rc.arm = f.armazem && arms.includes(f.armazem) ? f.armazem : arms[0] || '';
    LS.set('inv.rc', rc);
    const doInv = dados.filter(r => r.inventario_data === rc.data && r.armazem === rc.arm);
    const confsApp = listaConferentes().filter(n => doInv.some(r => r.conferente === n));
    if (!confsApp.includes(FX.conf)) FX.conf = confsApp[0] || '';
    const letra = i => { let t = '', n = i + 1; while (n) { t = String.fromCharCode(65 + (n - 1) % 26) + t; n = Math.floor((n - 1) / 26); } return t; };

    function ladoHtml(lado) {
      const a = FX[lado];
      if (!a) return '';
      const linhas = a.abas[a.aba].linhas, cab = linhas[a.linha] || [];
      const ncol = Math.max(cab.length, ...linhas.slice(a.linha + 1, a.linha + 30).map(l => (l || []).length), 1);
      const nomeCol = i => `${letra(i)}${cab[i] != null && String(cab[i]).trim() ? ' · ' + esc(String(cab[i]).trim().slice(0, 30)) : ''}`;
      const opts = (sel, vazio) => (vazio ? `<option value="-1">${vazio}</option>` : '') + Array.from({ length: ncol }, (_, i) => `<option value="${i}" ${String(sel) === String(i) ? 'selected' : ''}>${nomeCol(i)}</option>`).join('');
      const temPcu = [a.pal, a.cx, a.un].some(x => x >= 0);
      const valores = a.filtroCol >= 0 ? [...new Set(linhas.slice(a.linha + 1).map(l => String((l || [])[a.filtroCol] ?? '').trim()).filter(Boolean))].sort().slice(0, 300) : [];
      const dadosLinhas = linhas.slice(a.linha + 1).filter(l => l && normCodigo(l[a.codigo])).length;
      return `<p class="small"><b>${esc(a.nome)}</b> · ${dadosLinhas} linhas com código</p>${a.avisoFiltro && a.filtroVal ? `<p class="muted small">${esc(a.avisoFiltro)}</p>` : ''}
        <div class="row fx-cols">
          ${a.abas.length > 1 ? `<div><label>Aba</label><select data-c="aba">${a.abas.map((x, i) => `<option value="${i}" ${i === a.aba ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></div>` : ''}
          <div><label>Linha do cabeçalho</label><input data-c="linha" inputmode="numeric" value="${a.linha + 1}"></div>
          <div><label>Código do produto</label><select data-c="codigo">${opts(a.codigo, '(escolha)')}</select></div>
          <div><label>Quantidade</label><select data-c="qtd">${temPcu ? `<option value="pcu" ${a.qtd === 'pcu' ? 'selected' : ''}>Palete + Caixas + Unid. (pelo cadastro)</option>` : ''}${opts(a.qtd, '(escolha)')}</select></div>
          <div><label>Descrição <span style="font-weight:400">(opcional)</span></label><select data-c="desc">${opts(a.desc, '(nenhuma)')}</select></div>
          <div><label>Filtrar por <span style="font-weight:400">(opcional)</span></label><select data-c="filtroCol">${opts(a.filtroCol, '(sem filtro)')}</select></div>
          ${a.filtroCol >= 0 ? `<div><label>Só o valor</label><select data-c="filtroVal"><option value="">(todos)</option>${valores.map(v => `<option ${v === a.filtroVal ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></div>` : ''}
        </div>`;
    }

    corpo.innerHTML = `
    <div class="card filtros"><div class="row">
      <div><label for="fx-data">Inventário: data</label><select id="fx-data">${datas.length ? datas.map(d => `<option value="${d}" ${d === rc.data ? 'selected' : ''}>${fmtBR(d)}</option>`).join('') : '<option value="">nenhuma contagem ainda</option>'}</select></div>
      <div><label for="fx-arm">Armazém</label><select id="fx-arm">${arms.map(a => `<option ${a === rc.arm ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></div>
    </div></div>
    <div class="fx-grid">
      <section class="card" id="fx-fis">
        <div class="row-tit"><h2 style="margin:0">1. Físico (contagem)</h2>
          <div class="seg" id="fx-fonte"><button type="button" data-f="planilha">Planilha</button><button type="button" data-f="app">Contagem do app</button></div></div>
        ${FX.fonte === 'app' ? `
          ${confsApp.length ? `<div class="row" style="margin-top:10px"><div><label for="fx-conf">Conferente</label><select id="fx-conf">${confsApp.map(c => `<option ${c === FX.conf ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div></div>
          <p class="muted small">${new Set(doInv.filter(r => r.conferente === FX.conf).map(r => r.material)).size} produtos na contagem de ${fmtBR(rc.data)} (${esc(rc.arm)}).</p>`
          : `<p class="warn small" style="margin-top:10px">Nenhuma contagem do app em ${fmtBR(rc.data) || '—'} (${esc(rc.arm)}).</p>`}`
        : `<label for="fx-arq-fis" style="margin-top:10px">Planilha da contagem</label><input type="file" id="fx-arq-fis" accept=".xlsx,.xls,.csv,.txt">${ladoHtml('fis')}`}
      </section>
      <section class="card" id="fx-sis">
        <h2 style="margin:0">2. Sistema</h2>
        <label for="fx-arq-sis" style="margin-top:10px">Planilha do sistema</label><input type="file" id="fx-arq-sis" accept=".xlsx,.xls,.csv,.txt">${ladoHtml('sis')}
      </section>
    </div>
    <button class="pri grande" id="fx-ok">Confrontar físico × sistema</button>
    <div id="fx-res"></div>`;

    app.querySelectorAll('#fx-fonte button').forEach(b => { b.setAttribute('aria-pressed', b.dataset.f === FX.fonte); b.onclick = () => { FX.fonte = b.dataset.f; LS.set('inv.fxs.fonte', FX.fonte); abaFisicoSistema(corpo); }; });
    $('#fx-data').onchange = () => { rc.data = $('#fx-data').value; LS.set('inv.rc', rc); abaFisicoSistema(corpo); };
    $('#fx-arm').onchange = () => { rc.arm = $('#fx-arm').value; LS.set('inv.rc', rc); abaFisicoSistema(corpo); };
    if ($('#fx-conf')) $('#fx-conf').onchange = () => { FX.conf = $('#fx-conf').value; abaFisicoSistema(corpo); };
    const detecta = a => {
      const linhas = a.abas[a.aba].linhas, d = detectarCabecalho(linhas);
      Object.assign(a, { linha: d.linha, ...d.cols, filtroCol: -1, filtroVal: '' });
      if (d.cols.filtro < 0) return;
      // já deixa filtrado: um conferente só (os dois contam o armazém inteiro) ou o depósito do armazém
      const nomeCol = normTxt((linhas[d.linha] || [])[d.cols.filtro]);
      const vals = [...new Set(linhas.slice(d.linha + 1).filter(l => l && normCodigo(l[d.cols.codigo])).map(l => String(l[d.cols.filtro] ?? '').trim()).filter(Boolean))].sort();
      const dep = (cfgAnalista()['dep' + rc.arm] || '').toUpperCase();
      let v = '';
      if (['equipe', 'conferente'].includes(nomeCol) && vals.length > 1) v = vals[0];
      else if (['deposito', 'dep', 'armazem'].includes(nomeCol) && vals.length > 1) v = vals.find(x => x.toUpperCase() === dep || x.toUpperCase() === rc.arm) || '';
      if (v) { a.filtroCol = d.cols.filtro; a.filtroVal = v; a.avisoFiltro = `Filtrado em ${v}: a planilha tem ${vals.length} valores na coluna ${(linhas[d.linha] || [])[d.cols.filtro]}. Troque se precisar.`; }
    };
    ['fis', 'sis'].forEach(lado => {
      const inp = $(`#fx-arq-${lado}`); if (!inp) return;
      inp.onchange = async () => {
        const file = inp.files[0]; if (!file) return;
        toast('Lendo ' + file.name + '…');
        try {
          const abas = await lerPlanilhas(file);
          if (!abas.length) throw new Error('a planilha está vazia');
          // começa pela aba que tiver o cabeçalho mais completo
          // aba com coluna de conferente/equipe vem antes: dá para separar os dois conferentes
          const pontos = abas.map(x => { const r = detectarCabecalho(x.linhas), d = r.cols, fc = normTxt((x.linhas[r.linha] || [])[d.filtro]);
            return (d.codigo >= 0) * 3 + (d.qtd !== -1) * 3 + (d.desc >= 0) + (d.filtro >= 0) + ['equipe', 'conferente'].includes(fc) * 3; });
          const a = { nome: file.name, abas, aba: pontos.indexOf(Math.max(...pontos)) };
          detecta(a); FX[lado] = a;
          if (a.codigo < 0 || a.qtd === -1) toast('Não achei sozinho as colunas de código e quantidade: escolha abaixo', 5000); else toast('Planilha lida: confira as colunas');
        } catch (e) { console.error(e); toast('Não foi possível ler: ' + e.message, 5000); }
        abaFisicoSistema(corpo);
      };
      app.querySelectorAll(`#fx-${lado} [data-c]`).forEach(el => el.onchange = () => {
        const a = FX[lado], k = el.dataset.c, v = el.value;
        if (k === 'aba') { a.aba = Number(v); detecta(a); }
        else if (k === 'linha') { a.linha = Math.max(0, (Number(v) || 1) - 1); }
        else if (k === 'filtroVal') a.filtroVal = v;
        else if (k === 'qtd') a.qtd = v === 'pcu' ? 'pcu' : Number(v);
        else { a[k] = Number(v); if (k === 'filtroCol') { a.filtroVal = ''; a.avisoFiltro = ''; } }
        abaFisicoSistema(corpo);
      });
    });

    $('#fx-ok').onclick = () => {
      const s2 = FX.sis;
      if (!s2) return toast('Coloque a planilha do sistema');
      if (s2.codigo < 0 || s2.qtd === -1) return toast('Escolha as colunas de código e quantidade da planilha do sistema');
      let fis, fisNome;
      if (FX.fonte === 'app') {
        const linhas = doInv.filter(r => r.conferente === FX.conf);
        if (!linhas.length) return toast('Não há contagem do app nessa data, armazém e conferente');
        fis = new Map();
        linhas.forEach(r => { const g = fis.get(String(r.material)) || { qtd: 0, desc: r.descricao, linhas: 0, semQtd: 0 }; if (r.total == null) g.semQtd++; else g.qtd += r.total; g.linhas++; fis.set(String(r.material), g); });
        fisNome = `Contagem do app · ${FX.conf} · ${fmtBR(rc.data)} ${rc.arm}`;
      } else {
        const a = FX.fis;
        if (!a) return toast('Coloque a planilha da contagem (ou use a contagem do app)');
        if (a.codigo < 0 || a.qtd === -1) return toast('Escolha as colunas de código e quantidade da planilha da contagem');
        fis = agregarPlanilha(a.abas[a.aba].linhas, a, PRODUTOS);
        fisNome = a.nome + (a.abas.length > 1 ? ` (aba ${a.abas[a.aba].nome})` : '') + (a.filtroVal ? ` · só ${a.filtroVal}` : '');
      }
      const sis = agregarPlanilha(s2.abas[s2.aba].linhas, s2, PRODUTOS);
      if (!fis.size) return toast('Nenhum produto encontrado na planilha da contagem');
      if (!sis.size) return toast('Nenhum produto encontrado na planilha do sistema');
      FX.res = { rows: confrontar(fis, sis, PRODUTOS), quando: new Date().toISOString(), fisNome,
        sisNome: s2.nome + (s2.abas.length > 1 ? ` (aba ${s2.abas[s2.aba].nome})` : '') + (s2.filtroVal ? ` · só ${s2.filtroVal}` : ''), data: rc.data, arm: rc.arm };
      FX.sel = new Set(); FX.sit = 'pend';
      LS.set('inv.fxs', FX.res);
      resultado();
      $('#fx-res').scrollIntoView({ behavior: 'smooth' });
    };

    function resultado() {
      const box = $('#fx-res'); const R = FX.res;
      if (!R) { box.innerHTML = ''; return; }
      const todos = R.rows, pend = todos.filter(r => r.situacao !== 'ok');
      const q = FX.busca.trim().toLowerCase();
      const vis = (FX.sit === 'pend' ? pend : todos).filter(r => !q || String(r.material).includes(q) || r.descricao.toLowerCase().includes(q));
      const cnt = k => todos.filter(r => r.situacao === k);
      const soma = l => fmtN(Math.round(l.reduce((s, r) => s + r.dif, 0) * 1000) / 1000);
      const LIM = 800, mostra = vis.slice(0, LIM);
      FX.sel.forEach(m => { if (!pend.some(r => r.material === m)) FX.sel.delete(m); });
      const kpi = (v, t, n) => `<div class="kpi"><b class="${n ? 'n-txt-' + n : ''}">${v}</b><span>${t}</span></div>`;
      box.innerHTML = `
      <div class="row-tit" style="margin-top:20px"><h2 style="margin:0">Resultado</h2><span class="muted small">${fmtHora(R.quando)} · Físico: ${esc(R.fisNome)} · Sistema: ${esc(R.sisNome)}</span></div>
      <div class="kpis">${kpi(todos.length, 'produtos comparados')}${kpi(cnt('ok').length, 'bateram')}${kpi(pend.length, 'pendências', pend.length ? 'critico' : '')}
        ${kpi(cnt('falta').length + cnt('so_sistema').length, `faltas (${soma([...cnt('falta'), ...cnt('so_sistema')])} un)`)}${kpi(cnt('sobra').length + cnt('so_fisico').length, `sobras (+${soma([...cnt('sobra'), ...cnt('so_fisico')])} un)`)}
        ${cnt('conferir').length ? kpi(cnt('conferir').length, 'sem total no físico') : ''}</div>
      ${cnt('conferir').length ? '<p class="warn small">Alguns produtos do físico não têm un/caixa ou un/palete no cadastro, então o total não fecha. Complete em Cadastros > Produtos e confronte de novo.</p>' : ''}
      <div class="barra">
        <div class="seg vis" id="fx-sit"><button type="button" data-s="pend">Pendências (${pend.length})</button><button type="button" data-s="todos">Todos (${todos.length})</button></div>
        <div style="flex:1 1 200px;max-width:320px"><input id="fx-busca" type="search" placeholder="Buscar produto" value="${esc(FX.busca)}"></div>
        <div class="acoes-top">
          <button id="fx-rc2" class="pri" ${FX.sel.size ? '' : 'disabled'}>Mandar para a 2ª contagem${FX.sel.size ? ` (${FX.sel.size})` : ''}</button>
          <button id="fx-xlsx">Baixar Excel</button>
        </div>
      </div>
      ${vis.length ? `<div class="scroll painel"><table class="fxs"><thead><tr><th><input type="checkbox" id="fx-todos" aria-label="Selecionar todas as pendências" ${mostra.some(r => r.situacao !== 'ok') && mostra.filter(r => r.situacao !== 'ok').every(r => FX.sel.has(r.material)) ? 'checked' : ''}></th>
        <th>Produto</th><th>Descrição</th><th class="num">Físico</th><th class="num">Sistema</th><th class="num">Diferença</th><th class="num">Dif. %</th><th>Situação</th></tr></thead><tbody>
        ${mostra.map(r => `<tr><td>${r.situacao !== 'ok' ? `<input type="checkbox" data-m="${esc(r.material)}" ${FX.sel.has(r.material) ? 'checked' : ''} aria-label="Selecionar ${esc(r.material)}">` : ''}</td>
          <td class="prod">${esc(r.material)}</td><td>${esc(r.descricao)}</td>
          <td class="num q">${r.fisico != null ? fmtN(r.fisico) : '<span class="muted">—</span>'}</td><td class="num q">${r.sistema != null ? fmtN(r.sistema) : '<span class="muted">—</span>'}</td>
          <td class="num ${r.dif < 0 ? 'neg' : r.dif > 0 ? 'pos' : ''}">${r.dif ? (r.dif > 0 ? '+' : '') + fmtN(r.dif) : '0'}</td><td class="num small">${r.pct != null && r.dif ? (r.pct > 0 ? '+' : '') + r.pct.toFixed(1).replace('.', ',') + '%' : ''}</td>
          <td><span class="badge n-${SIT_FXS[r.situacao][1]}">${SIT_FXS[r.situacao][0]}</span></td></tr>`).join('')}
      </tbody></table></div>${vis.length > LIM ? `<p class="muted small">Mostrando ${LIM} de ${vis.length}. Use a busca ou baixe o Excel.</p>` : ''}`
      : `<div class="card muted">${FX.sit === 'pend' && !q ? 'Nenhuma pendência: o físico bateu com o sistema.' : 'Nada com esse filtro.'}</div>`}`;
      box.querySelectorAll('#fx-sit button').forEach(b => { b.setAttribute('aria-pressed', b.dataset.s === FX.sit); b.onclick = () => { FX.sit = b.dataset.s; resultado(); }; });
      const busca = $('#fx-busca'); busca.oninput = () => { FX.busca = busca.value; const p0 = busca.selectionStart; resultado(); const nb = $('#fx-busca'); nb.focus(); nb.setSelectionRange(p0, p0); };
      box.querySelectorAll('[data-m]').forEach(c => c.onchange = () => { c.checked ? FX.sel.add(c.dataset.m) : FX.sel.delete(c.dataset.m); resultado(); });
      if ($('#fx-todos')) $('#fx-todos').onchange = e => { mostra.filter(r => r.situacao !== 'ok').forEach(r => e.target.checked ? FX.sel.add(r.material) : FX.sel.delete(r.material)); resultado(); };
      $('#fx-xlsx').onclick = () => exportarConfronto(todos, `Fisico x Sistema ${R.data ? fmtBR(R.data).replace(/\//g, '-') + ' ' + R.arm : ''}`.trim(),
        [['Físico', R.fisNome], ['Sistema', R.sisNome], ['Confrontado em', fmtHora(R.quando)], ['Produtos comparados', todos.length], ['Pendências', pend.length]]);
      $('#fx-rc2').onclick = async () => {
        if (!rc.data) return toast('Escolha a data do inventário');
        const b = $('#fx-rc2'); b.disabled = true; b.textContent = 'Mandando…';
        try {
          const ja = await DB.recontagens(rc.data, rc.arm);
          const tem = (m, v) => ja.some(x => x.rodada === 2 && x.material === m && (x.validade || null) === (v || null));
          // uma linha por validade contada no app; sem contagem no app, uma linha sem validade
          const novos = [...FX.sel].flatMap(m => {
            const vals = [...new Set(doInv.filter(r => String(r.material) === m).map(r => r.validade || null))];
            return (vals.length ? vals : [null]).filter(v => !tem(m, v)).map(v => ({ id: uid(), inventario_data: rc.data, armazem: rc.arm, material: m, validade: v, rodada: 2,
              descricao: PRODUTOS.get(m)?.descricao || R.rows.find(r => r.material === m)?.descricao || null, qtd_paletes: null, qtd_caixas: null, qtd_unidades: null, obs: null }));
          });
          if (novos.length) await DB.salvarRecontagens(novos);
          toast(novos.length ? `${novos.length} ${novos.length === 1 ? 'item foi' : 'itens foram'} para a 2ª contagem de ${fmtBR(rc.data)} (${rc.arm})` : 'Esses itens já estavam na 2ª contagem', 5000);
          FX.sel = new Set(); f.aba = 'rc2'; guardaFiltros(); desenhar();
        } catch (e) { toast('Não foi possível mandar: ' + e.message, 5000); b.disabled = false; b.textContent = 'Tentar de novo'; }
      };
    }
    resultado();
  }

  /* ---- 2ª e 3ª contagem: recontagem só dos itens que deram erro no Físico × Sistema ---- */
  // A analista põe na 2ª contagem os produtos com erro, digita o que foi recontado e, se ainda
  // houver erro, manda o item para a 3ª. "Corrigir" troca as linhas da 1ª contagem pela última
  // recontagem de cada item (no servidor, com histórico) e baixa o Excel já corrigido.
  async function abaRecontagem(corpo, rodada) {
    const datas = [...new Set(dados.map(r => r.inventario_data))].sort().reverse();
    const arms = listaArmazens();
    const rc = Object.assign({ data: '', arm: '' }, LS.get('inv.rc', {}));
    if (!datas.includes(rc.data)) rc.data = f.data && datas.includes(f.data) ? f.data : datas[0] || '';
    if (!arms.includes(rc.arm)) rc.arm = f.armazem && arms.includes(f.armazem) ? f.armazem : (arms.find(a => dados.some(r => r.inventario_data === rc.data && r.armazem === a)) || arms[0] || '');
    LS.set('inv.rc', rc);
    if (!rc.data) { corpo.innerHTML = '<div class="card muted">Ainda não chegou nenhuma 1ª contagem. A 2ª e a 3ª contagem aparecem depois que os conferentes enviarem.</div>'; return; }
    corpo.innerHTML = '<p class="muted">Carregando…</p>';
    let recs, primeira;
    try {
      const [r, todas] = await Promise.all([DB.recontagens(rc.data, rc.arm), DB.contagens(true)]);
      recs = r;
      // 1ª contagem como os conferentes mandaram: as linhas que a correção trocou continuam valendo aqui
      primeira = todas.filter(x => x.inventario_data === rc.data && x.armazem === rc.arm &&
        (x.excluido_em ? /ª contagem$/.test(x.excluido_por || '') : !String(x.id).startsWith('rec-')));
    } catch (e) { corpo.innerHTML = `<p class="warn">Não foi possível carregar: ${esc(e.message)}</p>`; return; }
    if (f.aba !== (rodada === 3 ? 'rc3' : 'rc2')) return;

    const nomes = listaConferentes().filter(n => primeira.some(r => r.conferente === n));
    const chave = (m, v) => `${m}|${v || ''}`;
    const grupos1 = new Map(divergencias(primeira, nomes, PRODUTOS).map(g => [chave(g.material, g.validade), g]));
    const daRodada = n => recs.filter(r => r.rodada === n).sort((a, b) => String(a.material).localeCompare(String(b.material)) || String(a.validade || '').localeCompare(String(b.validade || '')));
    const acha = (n, m, v) => recs.find(r => r.rodada === n && r.material === m && (r.validade || null) === (v || null));
    const temQtd = r => r && ['qtd_paletes', 'qtd_caixas', 'qtd_unidades'].some(k => r[k] != null);
    const totalRec = r => temQtd(r) ? qtdTotal(r, PRODUTOS.get(String(r.material))) : null;
    const qtdTxt = c => c.semTotal ? `${c.paletes || 0} pal · ${c.caixas || 0} cx · ${c.unidades || 0} un` : fmtN(c.total);
    const primeiraCel = r => {
      const g = grupos1.get(chave(r.material, r.validade));
      if (!g) return '<td class="num muted">não contado</td>';
      return `<td class="num small c1">${nomes.map(n => g.por[n] ? `${esc(n)}: <b>${qtdTxt(g.por[n])}</b>` : `${esc(n)}: <span class="muted">—</span>`).join('<br>')}</td>`;
    };
    const difCel = (r, t) => {
      const g = grupos1.get(chave(r.material, r.validade));
      if (t == null) return '<td class="num"></td>';
      const vals = nomes.map(n => g?.por[n] ? (g.por[n].semTotal ? null : g.por[n].total) : 0);
      if (vals.some(v => v == null)) return '<td class="num muted">?</td>';
      const difs = vals.map(v => t - v);
      const fmt = d => d === 0 ? '0' : (d > 0 ? '+' : '') + fmtN(d);
      // um número quando os conferentes contaram igual; senão, a diferença para cada um
      const txt = new Set(difs).size === 1 ? fmt(difs[0]) : nomes.map((n, i) => `${esc(n)}: ${fmt(difs[i])}`).join('<br>');
      return `<td class="num small ${difs.every(d => d === 0) ? '' : 'dif'}">${txt}</td>`;
    };
    const situacao = (r, n) => {
      if (n === 2 && acha(3, r.material, r.validade)) return '<span class="badge n-atencao">Na 3ª contagem</span>';
      if (r.status === 'corrigida') return '<span class="badge n-ok">Corrigido</span>';
      return temQtd(r) ? '<span class="badge n-pronto">Contado</span>' : '<span class="badge n-falta">Falta contar</span>';
    };
    const ent = (r, k) => `<input data-k="${k}" inputmode="decimal" value="${esc(r[k] ?? '')}" aria-label="${k === 'qtd_paletes' ? 'Palete' : k === 'qtd_caixas' ? 'Caixas' : 'Unidades'}">`;
    const lst = daRodada(rodada);
    const prontos = new Set(); const faltam = new Set();
    [...new Set(recs.map(r => chave(r.material, r.validade)))].forEach(k => {
      const [m, v] = k.split('|'); const fin = [acha(3, m, v), acha(2, m, v)].find(temQtd);
      (fin ? prontos : faltam).add(k);
    });
    const pendentes = [...prontos].filter(k => { const [m, v] = k.split('|'); return [acha(2, m, v), acha(3, m, v)].some(r => r && r.status !== 'corrigida'); }).length;

    corpo.innerHTML = `
    <div class="card filtros"><div class="row">
      <div><label for="rc-data">Data do inventário</label><select id="rc-data">${datas.map(d => `<option value="${d}" ${d === rc.data ? 'selected' : ''}>${fmtBR(d)}</option>`).join('')}</select></div>
      <div><label for="rc-arm">Armazém</label><select id="rc-arm">${arms.map(a => `<option ${a === rc.arm ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></div>
    </div></div>
    ${rodada === 2 ? `<div class="card">
      <h2 style="margin-top:0">Itens com erro</h2>
      <div class="row"><div style="flex:3 1 260px"><label for="rc-cods">Códigos dos produtos</label><textarea id="rc-cods" rows="2" placeholder="402670 401860"></textarea></div>
      <button class="pri" id="rc-add" style="flex:0 1 auto">Adicionar à 2ª contagem</button>
      ${nomes.length > 1 ? '<button id="rc-div" style="flex:0 1 auto">Trazer divergências do Conferente 1 × 2</button>' : ''}</div>
    </div>` : ''}
    <div class="kpis"><div class="kpi"><b>${lst.length}</b><span>itens na ${rodada}ª contagem</span></div><div class="kpi"><b>${lst.filter(temQtd).length}</b><span>já recontados</span></div><div class="kpi"><b>${lst.filter(r => !temQtd(r)).length}</b><span>faltam recontar</span></div><div class="kpi${pendentes ? ' k-atencao' : ''}"><b>${pendentes}</b><span>prontos para corrigir</span></div></div>
    ${lst.length ? `<div class="scroll painel"><table class="rcont"><thead><tr><th>Produto</th><th>Descrição</th><th>Validade</th><th class="num">1ª contagem</th>${rodada === 3 ? '<th class="num">2ª contagem</th>' : ''}
      <th class="num">Palete</th><th class="num">Caixas</th><th class="num">Unid.</th><th class="num">Total ${rodada}ª</th><th class="num">Dif. p/ 1ª</th><th>Situação</th><th></th></tr></thead><tbody>
      ${lst.map(r => { const t = totalRec(r), seg = rodada === 3 ? acha(2, r.material, r.validade) : null; return `<tr data-id="${esc(r.id)}">
        <td class="prod">${esc(r.material)}</td><td>${esc(r.descricao || PRODUTOS.get(String(r.material))?.descricao || 'Item novo')}</td>
        <td>${rodada === 2 ? `<input data-k="validade" class="val-in" inputmode="numeric" placeholder="sem validade" value="${esc(r.validade ? fmtCurta(r.validade) : '')}" aria-label="Validade">` : fmtCurta(r.validade) || '<span class="muted">sem</span>'}</td>
        ${primeiraCel(r)}${rodada === 3 ? `<td class="num c2">${seg && temQtd(seg) ? (t2 => t2 != null ? fmtN(t2) : `${seg.qtd_paletes || 0} pal · ${seg.qtd_caixas || 0} cx · ${seg.qtd_unidades || 0} un`)(totalRec(seg)) : '<span class="muted">—</span>'}</td>` : ''}
        <td class="q-in">${ent(r, 'qtd_paletes')}</td><td class="q-in">${ent(r, 'qtd_caixas')}</td><td class="q-in">${ent(r, 'qtd_unidades')}</td>
        <td class="num tot">${t != null ? fmtN(t) : temQtd(r) ? '<span title="Cadastre unidades por caixa/palete em Produtos">?</span>' : ''}</td>${difCel(r, t)}
        <td>${situacao(r, rodada)}</td>
        <td class="nowrap">${rodada === 2 && !acha(3, r.material, r.validade) ? `<button class="mini" data-p3="${esc(r.id)}" title="Ainda com erro: recontar de novo">3ª contagem</button> ` : ''}<button class="mini" data-rm="${esc(r.id)}">Remover</button></td></tr>`; }).join('')}
    </tbody></table></div>
    ${rodada === 2 && lst.some(r => temQtd(r) && !acha(3, r.material, r.validade)) ? '<p class="small"><button class="mini" id="rc-p3-todos">Mandar para a 3ª contagem todos que não bateram com a 1ª</button></p>' : ''}`
    : `<div class="card muted">${rodada === 2 ? 'Nenhum item na 2ª contagem. Mande as pendências pela aba Físico × Sistema ou digite os códigos acima.' : 'Nenhum item na 3ª contagem. Mande pelo botão 3ª contagem na aba 2ª contagem.'}</div>`}
    <div class="card corrigir">
      <h2 style="margin-top:0">Corrigir a 1ª contagem</h2>
      <p class="muted small">A última recontagem de cada item entra no lugar da 1ª contagem de ${fmtBR(rc.data)} (${esc(rc.arm)}) e o Excel corrigido é baixado.</p>
      ${faltam.size ? `<p class="warn small">${faltam.size === 1 ? '1 item ainda não foi recontado e fica' : faltam.size + ' itens ainda não foram recontados e ficam'} como na 1ª contagem.</p>` : ''}
      <button class="pri" id="rc-corrigir" ${prontos.size ? '' : 'disabled'}>${prontos.size && !pendentes ? 'Já corrigido: corrigir e exportar de novo' : `Corrigir e exportar Excel${prontos.size ? ` (${prontos.size} ${prontos.size === 1 ? 'item' : 'itens'})` : ''}`}</button>
    </div>`;

    const recarrega = () => abaRecontagem(corpo, rodada);
    $('#rc-data').onchange = () => { rc.data = $('#rc-data').value; LS.set('inv.rc', rc); recarrega(); };
    $('#rc-arm').onchange = () => { rc.arm = $('#rc-arm').value; LS.set('inv.rc', rc); recarrega(); };
    const descricaoDe = (m, g) => PRODUTOS.get(String(m))?.descricao || g?.descricao || null;
    const novaRec = (n, m, v, desc) => ({ id: uid(), inventario_data: rc.data, armazem: rc.arm, material: m, validade: v || null, rodada: n, descricao: desc || descricaoDe(m),
      qtd_paletes: null, qtd_caixas: null, qtd_unidades: null, obs: null });
    async function salva(lista, msg) {
      if (!lista.length) { toast('Esses itens já estão na lista'); return; }
      try { await DB.salvarRecontagens(lista); if (msg) toast(msg); recarrega(); } catch (e) { toast('Não foi possível salvar: ' + e.message); }
    }
    // pares material/validade da 1ª contagem para um código; sem 1ª contagem, uma linha sem validade
    const itensDoCodigo = m => { const gs = [...grupos1.values()].filter(g => String(g.material) === m); return gs.length ? gs.map(g => [m, g.validade, g.descricao]) : [[m, null, null]]; };
    if ($('#rc-add')) $('#rc-add').onclick = () => {
      const cods = [...new Set($('#rc-cods').value.split(/[\s,;]+/).map(x => x.trim().replace(/\.0$/, '')).filter(Boolean))];
      if (!cods.length) { toast('Digite pelo menos um código'); return $('#rc-cods').focus(); }
      const novos = cods.flatMap(itensDoCodigo).filter(([m, v]) => !acha(2, m, v)).map(([m, v, d]) => novaRec(2, m, v, d));
      salva(novos, `${novos.length} ${novos.length === 1 ? 'item adicionado' : 'itens adicionados'} à 2ª contagem`);
    };
    if ($('#rc-div')) $('#rc-div').onclick = () => {
      const novos = divergencias(primeira, nomes.slice(0, 2), PRODUTOS).filter(d => d.situacao !== 'igual' && !acha(2, d.material, d.validade))
        .map(d => novaRec(2, d.material, d.validade, d.descricao));
      salva(novos, `${novos.length} divergências adicionadas à 2ª contagem`);
    };
    corpo.querySelectorAll('tr[data-id] input').forEach(inp => inp.onchange = async () => {
      const r = recs.find(x => x.id === inp.closest('tr').dataset.id); const k = inp.dataset.k;
      let v;
      if (k === 'validade') {
        v = inp.value.trim() ? parseData(inp.value, rc.data) : null;
        if (inp.value.trim() && !v) { toast('Data inválida. Use dia-mês, ex.: 24-1'); return inp.focus(); }
        if ((v || null) !== (r.validade || null) && acha(2, r.material, v)) { toast('Esse produto já está na lista com essa validade'); inp.value = r.validade ? fmtCurta(r.validade) : ''; return; }
      } else {
        v = num(inp.value);
        if (inp.value.trim() && (v == null || v < 0)) { toast('Quantidade inválida'); return inp.focus(); }
      }
      const { status, criado_em, atualizado_em, corrigido_em, excluido_em, ...base } = r;
      try {
        const [salvo] = await DB.salvarRecontagens([{ ...base, [k]: v }]);
        Object.assign(r, salvo || { [k]: v });
        // a 3ª contagem segue a validade da 2ª
        if (k === 'validade') { const t3 = recs.find(x => x.rodada === 3 && x.material === r.material && (x.validade || null) === (base.validade || null)); if (t3) { const { status: s3, criado_em: c3, atualizado_em: a3, corrigido_em: k3, excluido_em: e3, ...b3 } = t3; await DB.salvarRecontagens([{ ...b3, validade: v }]); } }
        recarrega();
      } catch (e) { toast('Não foi possível salvar: ' + e.message); }
    });
    corpo.querySelectorAll('[data-p3]').forEach(b => b.onclick = () => { const r = recs.find(x => x.id === b.dataset.p3); salva([novaRec(3, r.material, r.validade, r.descricao)], 'Item mandado para a 3ª contagem'); });
    if ($('#rc-p3-todos')) $('#rc-p3-todos').onclick = () => {
      const novos = daRodada(2).filter(r => temQtd(r) && !acha(3, r.material, r.validade)).filter(r => {
        const g = grupos1.get(chave(r.material, r.validade)), t = totalRec(r);
        return t == null || nomes.some(n => !g?.por[n] || g.por[n].semTotal || g.por[n].total !== t);
      }).map(r => novaRec(3, r.material, r.validade, r.descricao));
      if (!novos.length) { toast('Todos os itens recontados bateram com a 1ª contagem'); return; }
      salva(novos, `${novos.length} ${novos.length === 1 ? 'item mandado' : 'itens mandados'} para a 3ª contagem`);
    };
    corpo.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => {
      const r = recs.find(x => x.id === b.dataset.rm);
      const t3 = rodada === 2 ? acha(3, r.material, r.validade) : null;
      if (!confirm(`Tirar ${r.material} da ${rodada}ª contagem?${t3 ? ' A 3ª contagem dele também sai.' : ''}${r.status === 'corrigida' ? ' A correção já feita na 1ª contagem continua (dá para restaurar as linhas antigas no Histórico).' : ''}`)) return;
      try { await DB.excluirRecontagem(r.id); if (t3) await DB.excluirRecontagem(t3.id); toast('Item removido'); recarrega(); } catch (e) { toast('Erro: ' + e.message); }
    });
    $('#rc-corrigir').onclick = async () => {
      if (!confirm(`Corrigir a 1ª contagem de ${fmtBR(rc.data)} (${rc.arm}) com ${prontos.size} ${prontos.size === 1 ? 'item recontado' : 'itens recontados'} e baixar o Excel corrigido?`)) return;
      const b = $('#rc-corrigir'); b.disabled = true; b.textContent = 'Corrigindo…';
      try {
        const res = await DB.corrigirRecontagem(rc.data, rc.arm);
        await carregarProdutos();
        dados = (await DB.contagens()).map(enriquecer);
        const doInv = dados.filter(r => r.inventario_data === rc.data && r.armazem === rc.arm && (!f.conferente || r.conferente === f.conferente));
        // aba Recontagem do Excel: 1ª, 2ª e 3ª lado a lado
        const resumo = [...prontos].map(k => {
          const [m, v] = k.split('|'), g = grupos1.get(k), r2 = acha(2, m, v), r3 = acha(3, m, v), fin = temQtd(r3) ? r3 : r2;
          return { material: m, descricao: descricaoDe(m, g) || '', validade: v || null,
            primeira: nomes.map(n => `${n}: ${g?.por[n] ? qtdTxt(g.por[n]) : '-'}`).join(' | '),
            segunda: temQtd(r2) ? totalRec(r2) : null, terceira: temQtd(r3) ? totalRec(r3) : null, final: totalRec(fin), rodada: fin.rodada };
        });
        await exportarExcel(doInv, `Painel de Controle ${fmtBR(rc.data).replace(/\//g, '-')} ${rc.arm} corrigido`, resumo);
        toast(`1ª contagem corrigida: ${res.itens} ${res.itens === 1 ? 'item' : 'itens'} (${res.linhas} linhas). Excel baixado.`, 5000);
      } catch (e) { toast('Não foi possível corrigir: ' + e.message, 5000); }
      recarrega();
    };
  }

  /* ---- aba Inventários: uma sessão por data + armazém ---- */
  async function abaInventarios(corpo) {
    corpo.innerHTML = '<p class="muted">Carregando…</p>';
    let lst;
    try { lst = await DB.inventarios(); } catch (e) { corpo.innerHTML = `<p class="warn">Não foi possível carregar: ${esc(e.message)}</p>`; return; }
    if (f.aba !== 'inv') return;
    corpo.innerHTML = `<p class="muted small">Feche o inventário quando terminar a conferência: o servidor deixa de aceitar linhas novas ou corrigidas daquela data e armazém. Dá para reabrir.</p>
    ${lst.length ? `<div class="scroll painel"><table><thead><tr><th>Data</th><th>Armazém</th><th>Conferentes</th><th>Situação</th><th></th></tr></thead><tbody>
    ${lst.map(s => `<tr><td>${fmtBR(s.data)}</td><td>${esc(s.armazem)}</td>
      <td class="small">${s.conferentes.length ? s.conferentes.map(c => `${esc(c.conferente)}: ${c.linhas} linhas, último envio ${fmtHora(c.ultimo_envio)}`).join('<br>') : '<span class="muted">nada recebido</span>'}</td>
      <td>${s.status === 'fechado' ? `<span class="badge n-ok">Fechado</span>${s.fechado_em ? `<div class="small muted">${fmtHora(s.fechado_em)}</div>` : ''}` : '<span class="badge n-atencao">Aberto</span>'}${s.oculto ? ' <span class="badge n-falta">Fora do painel</span>' : ''}</td>
      <td><button class="mini" data-d="${esc(s.data)}" data-a="${esc(s.armazem)}" data-st="${esc(s.status)}">${s.status === 'fechado' ? 'Reabrir' : 'Fechar'}</button>
        ${s.oculto ? `<button class="mini" data-mostrar="${esc(s.data)}" data-a="${esc(s.armazem)}">Mostrar de novo</button>` : `<button class="mini" data-ver="${esc(s.data)}" data-a="${esc(s.armazem)}">Ver no painel</button>`}</td></tr>`).join('')}
    </tbody></table></div>` : '<div class="card muted">Nenhum inventário ainda. A sessão abre sozinha quando chega a primeira linha da data e armazém.</div>'}`;
    corpo.querySelectorAll('[data-st]').forEach(b => b.onclick = async () => {
      const fechar = b.dataset.st !== 'fechado';
      if (fechar && !confirm(`Fechar o inventário de ${fmtBR(b.dataset.d)} (${b.dataset.a})? Os conferentes não conseguem mais enviar linhas para ele.`)) return;
      try { await (fechar ? DB.fecharInventario : DB.reabrirInventario)(b.dataset.d, b.dataset.a); toast(fechar ? 'Inventário fechado' : 'Inventário reaberto'); abaInventarios(corpo); }
      catch (e) { toast('Erro: ' + e.message); }
    });
    corpo.querySelectorAll('[data-mostrar]').forEach(b => b.onclick = async () => {
      try { await DB.ocultarDatas(b.dataset.mostrar, b.dataset.a, false); toast(`${fmtBR(b.dataset.mostrar)} (${b.dataset.a}) de volta no painel`); await carregar(); abaInventarios(corpo); }
      catch (e) { toast('Erro: ' + e.message); }
    });
    corpo.querySelectorAll('[data-ver]').forEach(b => b.onclick = () => { f.data = b.dataset.ver; f.armazem = b.dataset.a; f.aba = 'contagens'; f.vis = 'linhas'; Object.entries(sel).forEach(([k, el]) => el.value = f[k]); LS.set('inv.filtros', f); desenhar(); });
  }

  /* ---- Cadastros: regras e exportação, conferentes ou histórico (uma parte por vez) ---- */
  async function abaConfig(corpo, parte) {
    const c = cfgAnalista();
    const PARTES = {
      regras: `<form class="card" id="cfg-f">
      <h2 style="margin-top:0">Cores de dias para vencer</h2>
      <p class="muted small">Regra da planilha: % da vida útil já usada (shelf life utilizado), com a vida útil da planilha do SKU. Produto sem vida útil cadastrada usa os dias. Vale para a analista e para o app dos conferentes.</p>
      <div class="row"><div><label for="cfg-dc">Crítico até (dias)</label><input id="cfg-dc" inputmode="numeric" value="${c.diasCritico}"></div>
      <div><label for="cfg-da">Atenção até (dias)</label><input id="cfg-da" inputmode="numeric" value="${c.diasAtencao}"></div>
      <div><label for="cfg-crit">Crítico acima de (% vida útil usada)</label><input id="cfg-crit" inputmode="numeric" value="${c.usoCritico}"></div>
      <div><label for="cfg-aten">Atenção acima de (% vida útil usada)</label><input id="cfg-aten" inputmode="numeric" value="${c.usoAtencao}"></div></div>
      <h2>Exportação para a planilha de totalização</h2>
      <div class="row"><div><label for="cfg-centro">Centro</label><input id="cfg-centro" value="${esc(c.centro)}" placeholder="Ex.: C035"></div>
      ${listaArmazens().map(a => `<div><label for="cfg-dep-${esc(a)}">Depósito do ${esc(a)}</label><input id="cfg-dep-${esc(a)}" value="${esc(c['dep' + a] || '')}" placeholder="Ex.: PACB"></div>`).join('')}</div>
      <h2>E-mail</h2>
      <div><label for="cfg-mail">Destinatário padrão</label><input id="cfg-mail" type="email" value="${esc(c.email)}" placeholder="nome@empresa.com.br"></div>
      <button class="pri" style="margin-top:12px">Salvar configurações</button></form>`,
      conf: `<div class="card"><h2 style="margin-top:0">Conferentes</h2>
      <p class="muted small">A ordem define o link de cada um (#conferente-1, #conferente-2…). Desative em vez de apagar: o nome continua nas contagens antigas.</p>
      <div id="cfg-conf"><p class="muted">Carregando…</p></div>
      <form class="row" id="cfg-novo" style="margin-top:8px"><div><label for="cfg-nome">Novo conferente</label><input id="cfg-nome" maxlength="60" placeholder="Nome como aparece na folha"></div><button style="flex:0 1 auto;align-self:end">Adicionar</button></form></div>`,
      hist: `<div class="card"><h2 style="margin-top:0">Histórico de alterações</h2><div id="cfg-hist"><p class="muted">Carregando…</p></div></div>`
    };
    corpo.innerHTML = PARTES[parte] || PARTES.regras;
    if ($('#cfg-f')) $('#cfg-f').onsubmit = async e => {
      e.preventDefault();
      const regras = { diasCritico: +$('#cfg-dc').value || 15, diasAtencao: +$('#cfg-da').value || 45, usoCritico: +$('#cfg-crit').value || 35, usoAtencao: +$('#cfg-aten').value || 20 };
      const exp = { centro: $('#cfg-centro').value.trim(), email: $('#cfg-mail').value.trim() };
      const deps = Object.fromEntries(listaArmazens().map(a => [a, $(`#cfg-dep-${a}`).value.trim().toUpperCase()]));
      try {
        await DB.salvarRegras(regras); await DB.salvarExportacao(exp);
        for (const [a, d] of Object.entries(deps)) if ((c['dep' + a] || '') !== d) await DB.alteraArmazem(a, { deposito: d });
        CADASTROS = { ...CADASTROS, regras }; LS.set('inv.cache.cadastros', CADASTROS);
        const local = { ...regras, ...exp }; Object.entries(deps).forEach(([a, d]) => local['dep' + a] = d); LS.set('inv.cfg', local);
        dados = dados.map(enriquecer); toast('Configurações salvas');
      } catch (err) { toast('Não foi possível salvar: ' + err.message); }
    };
    async function conferentes() {
      try {
        const lst = await DB.conferentes();
        $('#cfg-conf').innerHTML = `<table><tbody>${lst.map(x => `<tr><td>${esc(x.nome)}</td><td>${x.ativo ? '<span class="badge n-ok">Ativo</span>' : '<span class="badge">Inativo</span>'}</td><td><button class="mini" data-cid="${x.id}" data-at="${x.ativo ? 1 : 0}">${x.ativo ? 'Desativar' : 'Ativar'}</button></td></tr>`).join('')}</tbody></table>`;
        $('#cfg-conf').querySelectorAll('[data-cid]').forEach(b => b.onclick = async () => {
          try { await DB.alteraConferente(Number(b.dataset.cid), { ativo: b.dataset.at !== '1' }); await carregarCadastros(); conferentes(); } catch (e) { toast('Erro: ' + e.message); }
        });
      } catch (e) { $('#cfg-conf').innerHTML = `<p class="warn">${esc(e.message)}</p>`; }
    }
    if ($('#cfg-novo')) $('#cfg-novo').onsubmit = async e => {
      e.preventDefault(); const nome = $('#cfg-nome').value.trim(); if (nome.length < 2) return;
      try { await DB.novoConferente(nome); $('#cfg-nome').value = ''; await carregarCadastros(); conferentes(); toast('Conferente adicionado'); } catch (err) { toast('Erro: ' + err.message); }
    };
    const ACAO = { ocultar: 'tirou do painel', mostrar: 'mostrou de novo', excluir: 'excluiu', restaurar: 'restaurou', corrigir: 'corrigiu', fechar: 'fechou', reabrir: 'reabriu', criar: 'criou', alterar: 'alterou', salvar: 'salvou' };
    async function historico() {
      try {
        const lst = await DB.auditoria();
        $('#cfg-hist').innerHTML = lst.length ? `<ul class="small hist">${lst.map(h => `<li><b>${fmtHora(h.quando)}</b> · ${esc(h.quem)} ${ACAO[h.acao] || esc(h.acao)} ${esc(h.alvo)} ${esc(h.alvo_id || '')}${h.acao === 'excluir' && h.alvo === 'contagem' ? ` <button class="mini" data-rest="${esc(h.alvo_id)}">Restaurar</button>` : ''}</li>`).join('')}</ul>` : '<p class="muted">Nada registrado ainda.</p>';
        $('#cfg-hist').querySelectorAll('[data-rest]').forEach(b => b.onclick = async () => {
          try { await DB.restaurar(b.dataset.rest); toast('Linha restaurada'); await carregar(); historico(); } catch (e) { toast('Erro: ' + e.message); }
        });
      } catch (e) { $('#cfg-hist').innerHTML = `<p class="warn">${esc(e.message)}</p>`; }
    }
    if (parte === 'conf') conferentes();
    if (parte === 'hist') historico();
  }

  // Traz para este navegador as configurações guardadas no servidor (centro, e-mail, depósitos)
  async function sincronizarConfig() {
    try {
      const [exp, arms] = await Promise.all([DB.exportacao(), DB.armazens()]);
      const local = LS.get('inv.cfg', {});
      if (exp.centro) local.centro = exp.centro; if (exp.email) local.email = exp.email;
      arms.forEach(a => { if (a.deposito) local['dep' + a.codigo] = a.deposito; });
      LS.set('inv.cfg', local);
    } catch (e) { /* servidor antigo ou sem sinal: segue com a cópia local */ }
  }

  desenhar();
  await Promise.all([carregarCadastros(), sincronizarConfig()]);
  await carregar();
  timer = setInterval(() => { if (!document.hidden && f.aba === 'contagens' && f.vis !== 'div' && $('#a-imp-box').hidden) carregar(); }, 30000);
}

function telaLogin() {
  app.innerHTML = `<form class="card" id="l-f" style="max-width:420px;margin:24px auto">
    <h1>Entrar como analista</h1><p class="muted small">Use a senha da analista de inventário. O primeiro acesso do dia pode levar até 1 minuto enquanto o servidor acorda.</p>
    <label for="l-pass">Senha</label><input id="l-pass" type="password" autocomplete="current-password" required>
    <button class="pri wide" style="margin-top:12px" id="l-btn">Entrar</button></form>`;
  $('#l-f').onsubmit = async e => {
    e.preventDefault(); const b = $('#l-btn'); b.disabled = true; b.textContent = 'Entrando…';
    try { await DB.entrar($('#l-pass').value); telaAnalista(); } catch (err) { toast('Não foi possível entrar: ' + err.message); b.disabled = false; b.textContent = 'Entrar'; }
  };
}
