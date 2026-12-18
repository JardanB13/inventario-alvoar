/* Inventário Alvoar · painel da analista: painel, divergências, inventários, importação e cadastros */
'use strict';

/* =================== ANALISTA =================== */
async function telaAnalista() {
  $('#who').textContent = 'Analista'; document.body.dataset.arm = '';
  const s = await DB.sessao();
  if (!s) return telaLogin();
  const f = Object.assign({ data: '', armazem: '', conferente: '', nivel: '', busca: '', aba: 'painel', ordem: 'endereco' }, LS.get('inv.filtros', {}));
  let dados = [];

  app.innerHTML = `
  <div class="painel-top">
    <div class="marca"><span class="logo">Alvoar</span><span class="sub">lácteos</span></div>
    <div><h1>Painel de Controle</h1><div class="dia" id="a-hoje"></div></div>
    <div class="acoes-top">
      <button id="a-atual">Atualizar</button>
      <button id="a-mail">Enviar por e-mail</button>
      <button id="a-xlsx" class="pri">Baixar Excel</button>
      ${usaApi ? '<button id="a-sair">Sair</button>' : ''}
    </div>
  </div>
  <p class="muted small" id="a-sub"></p>
  <div class="kpis" id="a-kpis"></div>
  <div class="card row filtros">
    <div><label for="a-data">Data do inventário</label><select id="a-data"></select></div>
    <div><label for="a-arm">Armazém</label><select id="a-arm"><option value="">Todos</option>${listaArmazens().map(a => `<option>${esc(a)}</option>`).join('')}</select></div>
    <div><label for="a-conf">Conferente</label><select id="a-conf"><option value="">Todos</option>${listaConferentes().map(c => `<option>${esc(c)}</option>`).join('')}</select></div>
    <div><label for="a-niv">Criticidade</label><select id="a-niv"><option value="">Todas</option>${Object.entries(NIVEL_TXT).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
    <div><label for="a-ord">Ordenar por</label><select id="a-ord"><option value="endereco">Endereço (Pág / Nº)</option><option value="dias">Dias para vencer</option><option value="produto">Produto</option></select></div>
    <div style="flex:2 1 200px"><label for="a-busca">Buscar produto ou descrição</label><input id="a-busca" type="search"></div>
  </div>
  <div class="tabs" role="tablist">
    <button role="tab" data-aba="painel">Painel</button>
    <button role="tab" data-aba="importar">Importar</button>
    <button role="tab" data-aba="div">Divergências</button>
    <button role="tab" data-aba="cons">Consolidado</button>
    <button role="tab" data-aba="inv">Inventários</button>
    <button role="tab" data-aba="prod">Produtos</button>
    <button role="tab" data-aba="cfg">Configurações</button>
  </div>
  <div id="a-corpo"></div>`;
  { const d = new Date(); $('#a-hoje').textContent = `${d.getDate()}-${['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][d.getMonth()]}-${String(d.getFullYear()).slice(2)}`; }

  const sel = { data: $('#a-data'), armazem: $('#a-arm'), conferente: $('#a-conf'), nivel: $('#a-niv'), ordem: $('#a-ord'), busca: $('#a-busca') };
  Object.entries(sel).forEach(([k, el]) => { el.value = f[k]; el.oninput = () => { f[k] = el.value; LS.set('inv.filtros', f); desenhar(); }; });
  app.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { f.aba = b.dataset.aba; LS.set('inv.filtros', f); desenhar(); });
  $('#a-atual').onclick = () => carregar(true);
  $('#a-xlsx').onclick = () => exportarExcel(filtrados(), nomeArquivo());
  $('#a-mail').onclick = () => dialogoEmail(filtrados());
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
    } catch (err) { console.error(err); if (err.status === 401) return telaLogin(); toast('Erro ao buscar os dados: ' + (err.message || err)); desenhar(); }
  }

  function desenhar() {
    const rows = filtrados();
    const cnt = n => rows.filter(r => r.crit.nivel === n).length;
    const ult = listaConferentes().map(c => { const r = dados.filter(x => x.conferente === c && (!f.data || x.inventario_data === f.data)).sort((a, b) => (b.enviado_em || '').localeCompare(a.enviado_em || ''))[0]; return `${esc(c)}: ${r ? 'recebido ' + fmtHora(r.enviado_em) : 'nada recebido'}`; }).join(' · ');
    $('#a-sub').innerHTML = ult;
    const totalUn = rows.reduce((s, r) => s + (r.total || 0), 0);
    $('#a-kpis').innerHTML = [
      [rows.length, 'linhas'], [new Set(rows.map(r => r.material)).size, 'produtos'], [fmtN(totalUn), 'unidades no total'],
      [cnt('vencido'), 'vencidos'], [cnt('critico'), 'críticos'], [cnt('atencao'), 'em atenção']
    ].map(([v, t]) => `<div class="kpi"><b>${v}</b><span>${t}</span></div>`).join('');
    app.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.aba === f.aba));
    $('.filtros').hidden = ['importar', 'prod', 'cfg', 'inv'].includes(f.aba);
    const corpo = $('#a-corpo');
    if (f.aba === 'importar') return abaImportar(corpo);
    if (f.aba === 'inv') return abaInventarios(corpo);
    if (f.aba === 'div') return abaDivergencias(corpo, rows);
    if (f.aba === 'prod') return abaProdutos(corpo);
    if (f.aba === 'cfg') return abaConfig(corpo);
    corpo.innerHTML = f.aba === 'cons' ? tabelaConsolidado(rows) : tabelaPainel(rows);
    corpo.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!confirm('Excluir esta linha? Ela sai do painel para todos, mas fica guardada no histórico e pode ser restaurada.')) return;
      try { await DB.excluir(b.dataset.del); dados = dados.filter(r => r.id !== b.dataset.del); desenhar(); toast('Linha excluída'); } catch (e) { toast('Erro ao excluir: ' + e.message); }
    });
  }

  function tabelaPainel(rows) {
    if (!rows.length) return '<div class="card muted">Nenhuma contagem com esses filtros. Os conferentes enviam pelo app ou você importa o arquivo deles na aba Importar.</div>';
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
    return `<p class="muted small">Soma de todas as linhas por produto e armazém: o formato para colar na aba "Contagem Física" da planilha de totalização.</p>
    <div class="scroll painel"><table><thead><tr><th>Armazém</th><th>Produto</th><th>Descrição</th><th class="num">Palete</th><th class="num">Caixas</th><th class="num">Unid.</th><th class="num">Total</th><th class="num">Validades</th><th>Menor validade</th><th>Dias p Venc</th></tr></thead><tbody>
    ${g.map(x => `<tr><td>${esc(x.armazem)}</td><td class="prod">${esc(x.material)}</td><td>${esc(x.descricao)}</td><td class="num">${x.pal || ''}</td><td class="num">${x.cx || ''}</td><td class="num">${x.un || ''}</td><td class="num tot">${x.semTotal ? '?' : fmtN(x.total)}</td><td class="num">${x.validades.size}</td><td>${fmtCurta(x.menor)}</td><td class="dias d-${x.nivel || 'sem'}">${x.dias != null ? x.dias + ' dias' : ''}</td></tr>`).join('')}
    </tbody></table></div>`;
  }

  /* ---- aba Importar: arquivos exportados pelos conferentes ---- */
  function abaImportar(corpo) {
    let prontas = [];
    corpo.innerHTML = `<div class="card">
      <h2 style="margin-top:0">Importar contagem dos conferentes</h2>
      <p class="muted">Selecione um ou mais arquivos que os conferentes exportaram pelo app (aba <b>Exportar</b>). Pode ser Excel (.xlsx) ou CSV. Linhas que já estão no painel não são duplicadas.</p>
      <label for="i-arq">Arquivos</label><input type="file" id="i-arq" accept=".xlsx,.csv" multiple>
      <div id="i-prev" style="margin-top:12px"></div>
    </div>`;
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
            toast(`${novas.length} linhas importadas`); f.aba = 'painel'; LS.set('inv.filtros', f); await carregar();
          } catch (err) { toast('Erro ao importar: ' + err.message); b.disabled = false; b.textContent = 'Tentar de novo'; }
        };
      } catch (err) { console.error(err); $('#i-prev').innerHTML = `<p class="warn">Não foi possível ler: ${esc(err.message)}</p>`; }
    };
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
    <p class="muted small">Compara produto + validade em cada data e armazém. Endereços em Pág/Nº. Quando falta o fator de conversão, compara palete, caixas e unidades separados.</p>
    ${lst.length ? `<div class="scroll painel"><table><thead><tr><th>Data</th><th>Armazém</th><th>Produto</th><th>Descrição</th><th>Validade</th><th class="num">${esc(n1)}</th><th class="num">${esc(n2)}</th><th class="num">Diferença</th><th>Situação</th></tr></thead><tbody>
    ${lst.map(d => `<tr><td>${fmtCurta(d.inventario_data)}</td><td>${esc(d.armazem)}</td><td class="prod">${esc(d.material)}</td><td>${esc(d.descricao)}</td><td>${fmtCurta(d.validade)}</td>${cel(d.por[n1])}${cel(d.por[n2])}<td class="num">${d.diferenca != null && d.diferenca !== 0 ? fmtN(d.diferenca) : ''}</td><td><span class="badge n-${SIT[d.situacao][1]}">${SIT[d.situacao][0]}</span></td></tr>`).join('')}
    </tbody></table></div>` : '<div class="card muted">Nada para comparar com esses filtros.</div>'}`;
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
      <td>${s.status === 'fechado' ? `<span class="badge n-ok">Fechado</span>${s.fechado_em ? `<div class="small muted">${fmtHora(s.fechado_em)}</div>` : ''}` : '<span class="badge n-atencao">Aberto</span>'}</td>
      <td><button class="mini" data-d="${esc(s.data)}" data-a="${esc(s.armazem)}" data-st="${esc(s.status)}">${s.status === 'fechado' ? 'Reabrir' : 'Fechar'}</button>
        <button class="mini" data-ver="${esc(s.data)}" data-a="${esc(s.armazem)}">Ver no painel</button></td></tr>`).join('')}
    </tbody></table></div>` : '<div class="card muted">Nenhum inventário ainda. A sessão abre sozinha quando chega a primeira linha da data e armazém.</div>'}`;
    corpo.querySelectorAll('[data-st]').forEach(b => b.onclick = async () => {
      const fechar = b.dataset.st !== 'fechado';
      if (fechar && !confirm(`Fechar o inventário de ${fmtBR(b.dataset.d)} (${b.dataset.a})? Os conferentes não conseguem mais enviar linhas para ele.`)) return;
      try { await (fechar ? DB.fecharInventario : DB.reabrirInventario)(b.dataset.d, b.dataset.a); toast(fechar ? 'Inventário fechado' : 'Inventário reaberto'); abaInventarios(corpo); }
      catch (e) { toast('Erro: ' + e.message); }
    });
    corpo.querySelectorAll('[data-ver]').forEach(b => b.onclick = () => { f.data = b.dataset.ver; f.armazem = b.dataset.a; f.aba = 'painel'; Object.entries(sel).forEach(([k, el]) => el.value = f[k]); LS.set('inv.filtros', f); desenhar(); });
  }

  /* ---- aba Configurações: regras, exportação, depósitos, conferentes e histórico ---- */
  async function abaConfig(corpo) {
    const c = cfgAnalista();
    corpo.innerHTML = `<form class="card" id="cfg-f">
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
      <button class="pri" style="margin-top:12px">Salvar configurações</button></form>
    <div class="card"><h2 style="margin-top:0">Conferentes</h2>
      <p class="muted small">A ordem define o link de cada um (#conferente-1, #conferente-2…). Desative em vez de apagar: o nome continua nas contagens antigas.</p>
      <div id="cfg-conf"><p class="muted">Carregando…</p></div>
      <form class="row" id="cfg-novo" style="margin-top:8px"><div><label for="cfg-nome">Novo conferente</label><input id="cfg-nome" maxlength="60" placeholder="Nome como aparece na folha"></div><button style="flex:0 1 auto;align-self:end">Adicionar</button></form></div>
    <div class="card"><h2 style="margin-top:0">Histórico de alterações</h2><div id="cfg-hist"><p class="muted">Carregando…</p></div></div>`;
    $('#cfg-f').onsubmit = async e => {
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
    $('#cfg-novo').onsubmit = async e => {
      e.preventDefault(); const nome = $('#cfg-nome').value.trim(); if (nome.length < 2) return;
      try { await DB.novoConferente(nome); $('#cfg-nome').value = ''; await carregarCadastros(); conferentes(); toast('Conferente adicionado'); } catch (err) { toast('Erro: ' + err.message); }
    };
    const ACAO = { excluir: 'excluiu', restaurar: 'restaurou', corrigir: 'corrigiu', fechar: 'fechou', reabrir: 'reabriu', criar: 'criou', alterar: 'alterou', salvar: 'salvou' };
    async function historico() {
      try {
        const lst = await DB.auditoria();
        $('#cfg-hist').innerHTML = lst.length ? `<ul class="small hist">${lst.map(h => `<li><b>${fmtHora(h.quando)}</b> · ${esc(h.quem)} ${ACAO[h.acao] || esc(h.acao)} ${esc(h.alvo)} ${esc(h.alvo_id || '')}${h.acao === 'excluir' && h.alvo === 'contagem' ? ` <button class="mini" data-rest="${esc(h.alvo_id)}">Restaurar</button>` : ''}</li>`).join('')}</ul>` : '<p class="muted">Nada registrado ainda.</p>';
        $('#cfg-hist').querySelectorAll('[data-rest]').forEach(b => b.onclick = async () => {
          try { await DB.restaurar(b.dataset.rest); toast('Linha restaurada'); await carregar(); historico(); } catch (e) { toast('Erro: ' + e.message); }
        });
      } catch (e) { $('#cfg-hist').innerHTML = `<p class="warn">${esc(e.message)}</p>`; }
    }
    conferentes(); historico();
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
  timer = setInterval(() => { if (!document.hidden && (f.aba === 'painel' || f.aba === 'cons')) carregar(); }, 30000);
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
