/* Sistema de contagem de inventário
   - Conferentes: anotam material, quantidades e validade pelo celular e enviam.
   - Analista: recebe tudo com data e criticidade, filtra e exporta (Excel / e-mail).
   Banco: Supabase (quando configurado em config.js) ou modo demonstração (localStorage). */
{
const CFG = window.INV_CONFIG || {};
const $ = s => document.querySelector(s);
const app = $('#app');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2));
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); }

/* ---------- datas ---------- */
const pad = n => String(n).padStart(2, '0');
const isoLocal = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hoje = () => isoLocal(new Date());
const dUTC = iso => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const diasEntre = (a, b) => Math.round((dUTC(b) - dUTC(a)) / 864e5);
const fmtBR = iso => iso ? iso.split('-').reverse().join('/') : '';
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const fmtExtenso = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${Number(d)}-${MESES.at(Number(m) - 1)}-${y.slice(2)}`; };
const fmtHora = ts => { if (!ts) return ''; const d = new Date(ts); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

// Aceita "1512", "15/12", "15/12/26", "15122026". Sem ano: usa o ano da contagem e,
// se a data ficar mais de 60 dias no passado, passa para o ano seguinte.
function parseValidade(txt, refIso) {
  const dg = String(txt || '').replace(/\D/g, '');
  if (![4, 6, 8].includes(dg.length)) return null;
  const d = +dg.slice(0, 2), m = +dg.slice(2, 4);
  let y = dg.length === 4 ? +refIso.slice(0, 4) : dg.length === 6 ? 2000 + +dg.slice(4, 6) : +dg.slice(4, 8);
  const ok = (yy) => { const dt = new Date(Date.UTC(yy, m - 1, d)); return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d; };
  if (m < 1 || m > 12 || !ok(y)) return null;
  let iso = `${y}-${pad(m)}-${pad(d)}`;
  if (dg.length === 4 && diasEntre(refIso, iso) < -60 && ok(y + 1)) iso = `${y + 1}-${pad(m)}-${pad(d)}`;
  return iso;
}

/* ---------- criticidade ---------- */
const cfgAnalista = () => Object.assign({ critico: 20, atencao: 35, centro: '', depFRIO: '', depSECO: '', email: '' }, LS.get('inv.cfg', {}));
const NIVEL_TXT = { vencido: 'Vencido', critico: 'Crítico', atencao: 'Atenção', ok: 'OK' };
function criticidade(validade, prod, refIso) {
  if (!validade) return { dias: null, pct: null, nivel: 'ok' };
  const c = cfgAnalista();
  const dias = diasEntre(refIso || hoje(), validade);
  const vu = Number(prod?.vida_util_dias) || 0;
  const pct = vu ? Math.max(0, dias / vu) : null;
  let nivel;
  if (dias < 0) nivel = 'vencido';
  else if (pct != null) nivel = pct * 100 < c.critico ? 'critico' : pct * 100 < c.atencao ? 'atencao' : 'ok';
  else nivel = dias <= 15 ? 'critico' : dias <= 45 ? 'atencao' : 'ok';
  return { dias, pct, nivel };
}
const badge = n => `<span class="badge n-${n}">${NIVEL_TXT[n]}</span>`;
function qtdTotal(r, prod) {
  const cx = Number(r.qtd_caixas) || 0, un = Number(r.qtd_unidades) || 0, upc = Number(prod?.un_por_caixa) || 0;
  if (upc) return cx * upc + un;
  if (cx && un) return null; // precisa de unidades por caixa para somar
  return cx || un;
}

/* ---------- produtos de exemplo (modo demonstração) ----------
   Vida útil estimada a partir da planilha de criticidade enviada. Ajuste no painel da analista. */
const DEMO_PRODUTOS = [
  ['402625', 'IOG INT GOIABA BETA KIDS MERENDINHA 100G', 'FRIO', 55], ['402233', 'IOG GARR PARC DESN F VERMELHAS BETA 170G', 'FRIO', 55],
  ['402641', 'IOGURTE PARC DESN TRADICIONAL 900G', 'FRIO', 55], ['401416', 'IOG GARR PARC DESN AMEIXA BETA 900G', 'FRIO', 55],
  ['402640', 'BL FERMENTADA BANANA/MACA BAT GUT 900G', 'FRIO', 55], ['401414', 'IOG GARR PARC DESN MORANGO BETA 900G', 'FRIO', 55],
  ['402843', 'YOBEM TRIPLO ZERO MORANGO 1150G', 'FRIO', 55], ['401817', 'IOG COM PREP DE MORANGO ECONOMICA 1350G', 'FRIO', 55],
  ['402683', 'IOG SEMI MORANG C/BANANA PROT YOBEM 170G', 'FRIO', 55], ['401059', 'LEITE UHT SEMI EDGE BETA 1L', 'SECO', 120],
  ['400020', 'LEITE UHT INT BETA 1L', 'SECO', 120], ['402490', 'LEITE EM PO INTEGRAL BETANIA 750G', 'SECO', 360],
  ['600684', 'CREME CULINARIO EMBARE 200G', 'SECO', 360], ['400108', 'LEITE EM PO BETA 200G FD 10KG', 'SECO', 360],
  ['600594', 'DOCE LEITE PASTOSO CAMPONESA 300G', 'SECO', 300], ['600591', 'DOCE LEITE TABLETE CAMPONESA 200G', 'SECO', 300],
  ['402451', 'LEITE EM PO CAMPONESA 200G', 'SECO', 365], ['600589', 'LEITE EM PO INST CAMPONESA 200G', 'SECO', 365],
  ['600593', 'LEITE EM PO INST CAMPONESA 1000G', 'SECO', 365]
].map(([codigo, descricao, armazem, vida_util_dias]) => ({ codigo, descricao, armazem, vida_util_dias, un_por_caixa: null }));

/* ---------- camada de dados ---------- */
// Com API_URL em config.js, os dados vão para a API (banco Neon). Sem ela, modo demonstração.
const API = (CFG.API_URL || '').replace(/\/+$/, '');
const usaApi = !!API;
async function api(caminho, opt = {}) {
  const token = LS.get('inv.token', '');
  // Servidor grátis pode estar "dormindo": não deixa a tela presa esperando para sempre
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), opt.timeout || 75000);
  let r;
  try { r = await fetch(API + caminho, { ...opt, signal: ctl.signal, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(opt.headers || {}) } }); }
  catch (e) { const err = new Error(e.name === 'AbortError' ? 'o servidor demorou para responder; tente de novo' : 'sem conexão com o servidor'); err.status = 0; throw err; }
  finally { clearTimeout(t); }
  if (r.status === 401 && caminho !== '/api/login') { LS.set('inv.token', ''); }
  if (!r.ok) { let m = r.statusText; try { m = (await r.json()).detail || m; } catch {} const e = new Error(typeof m === 'string' ? m : JSON.stringify(m)); e.status = r.status; throw e; }
  return r.json();
}

const DB = usaApi ? {
  produtos: () => api('/api/produtos', { timeout: 20000 }),
  salvarProdutos: rows => api('/api/produtos', { method: 'POST', body: JSON.stringify(rows) }),
  enviar: rows => api('/api/contagens', { method: 'POST', body: JSON.stringify(rows) }),
  contagens: () => api('/api/contagens'),
  excluir: id => api('/api/contagens/' + encodeURIComponent(id), { method: 'DELETE' }),
  async sessao() { if (!LS.get('inv.token', '')) return null; try { await api('/api/sessao'); return { ok: true }; } catch { return null; } },
  async entrar(_email, senha) { const r = await api('/api/login', { method: 'POST', body: JSON.stringify({ senha }) }); LS.set('inv.token', r.token); },
  async sair() { LS.set('inv.token', ''); }
} : {
  async produtos() { let p = LS.get('inv.demo.produtos', null); if (!p) { p = DEMO_PRODUTOS; LS.set('inv.demo.produtos', p); } return p; },
  async salvarProdutos(rows) { const m = new Map((await this.produtos()).map(p => [p.codigo, p])); rows.forEach(r => m.set(r.codigo, { ...m.get(r.codigo), ...r })); LS.set('inv.demo.produtos', [...m.values()].sort((a, b) => a.codigo.localeCompare(b.codigo))); },
  async enviar(rows) { const all = LS.get('inv.demo.contagens', []); const ids = new Set(all.map(r => r.id)); rows.forEach(r => { if (!ids.has(r.id)) all.push({ ...r, enviado_em: new Date().toISOString() }); }); LS.set('inv.demo.contagens', all); },
  async contagens() { return LS.get('inv.demo.contagens', []).slice().sort((a, b) => (b.enviado_em || '').localeCompare(a.enviado_em || '')); },
  async excluir(id) { LS.set('inv.demo.contagens', LS.get('inv.demo.contagens', []).filter(r => r.id !== id)); },
  async sessao() { return { demo: true }; }, async entrar() {}, async sair() {}
};
$('#mode').textContent = usaApi ? 'Conectado ao banco de dados' : 'Modo demonstração: dados só neste navegador';

let PRODUTOS = new Map((LS.get('inv.cache.produtos', []) || []).map(p => [String(p.codigo), p]));
async function carregarProdutos() {
  try { const lst = await DB.produtos(); PRODUTOS = new Map(lst.map(p => [String(p.codigo), p])); LS.set('inv.cache.produtos', lst); }
  catch (e) { if (!PRODUTOS.size) { const lst = LS.get('inv.cache.produtos', []); PRODUTOS = new Map(lst.map(p => [String(p.codigo), p])); } }
}

/* ---------- roteamento (#conferente-1, #conferente-2, #analista) ---------- */
let timer;
function rota() {
  clearInterval(timer);
  const h = location.hash.slice(1);
  const m = /^conferente-(\d+)$/.exec(h);
  if (m && CFG.CONFERENTES?.[m[1] - 1]) return telaConferente(Number(m[1]));
  if (h === 'analista') return telaAnalista();
  telaInicio();
}
addEventListener('hashchange', rota);

function telaInicio() {
  $('#who').textContent = '';
  app.innerHTML = `<h1>Quem vai usar?</h1>
  <p class="muted">Conferentes anotam a contagem no celular. A analista recebe tudo com data e criticidade.</p>
  <div class="grid roles">
    ${(CFG.CONFERENTES || []).map((c, i) => `<a href="#conferente-${i + 1}"><b>${esc(c)}</b><span class="muted">Anotar contagem e validade</span></a>`).join('')}
    <a href="#analista"><b>Analista de inventário</b><span class="muted">Receber contagens, criticidade e exportar</span></a>
  </div>`;
}

/* =================== CONFERENTE =================== */
function telaConferente(n) {
  const nome = CFG.CONFERENTES[n - 1];
  const kFila = `inv.fila.${n}`, kPref = `inv.pref.${n}`;
  let fila = LS.get(kFila, []);
  const pref = Object.assign({ armazem: CFG.ARMAZENS?.[0] || 'FRIO', data: hoje() }, LS.get(kPref, {}));
  let editando = null;
  $('#who').textContent = nome;

  app.innerHTML = `
  <div class="card">
    <div class="row">
      <div><label>Armazém</label><div class="seg" id="c-arm">${(CFG.ARMAZENS || []).map(a => `<button type="button" data-a="${esc(a)}">${esc(a)}</button>`).join('')}</div></div>
      <div><label for="c-data">Data do inventário</label><input type="date" id="c-data"></div>
    </div>
  </div>
  <form class="card" id="c-form" autocomplete="off">
    <div class="big"><label for="f-mat">Código do material</label><input id="f-mat" inputmode="numeric" placeholder="Ex.: 402625" required></div>
    <div class="hint" id="f-desc"></div>
    <div id="f-novo" hidden><label for="f-novodesc">Item novo: descrição</label><input id="f-novodesc" placeholder="Descreva o produto"></div>
    <div class="row" style="margin-top:8px">
      <div class="big"><label for="f-cx">Caixas</label><input id="f-cx" inputmode="decimal" placeholder="0"></div>
      <div class="big"><label for="f-un">Unidades avulsas</label><input id="f-un" inputmode="decimal" placeholder="0"></div>
    </div>
    <div class="big" style="margin-top:8px"><label for="f-val">Validade (dd/mm ou dd/mm/aa)</label><input id="f-val" inputmode="numeric" placeholder="15/12"></div>
    <div class="hint" id="f-valhint"></div>
    <div style="margin-top:8px"><label for="f-obs">Observação (opcional)</label><input id="f-obs" placeholder="Ex.: avaria, lote, posição"></div>
    <button class="pri wide" id="f-add" style="margin-top:12px">Adicionar item</button>
  </form>
  <div class="card">
    <div class="row" style="align-items:center"><h2 style="margin:0">Itens anotados</h2><span class="muted small" id="c-cont" style="text-align:right"></span></div>
    <ul class="list" id="c-lista"></ul>
  </div>
  <div class="sticky-actions">
    <button class="pri" id="c-enviar">Enviar para a analista</button>
    <button id="c-exp">Exportar Excel</button>
    <button id="c-copiar">Copiar lista</button>
  </div>`;

  const segs = [...app.querySelectorAll('#c-arm button')];
  const setArm = a => { pref.armazem = a; segs.forEach(b => b.setAttribute('aria-pressed', b.dataset.a === a)); LS.set(kPref, pref); };
  segs.forEach(b => b.onclick = () => setArm(b.dataset.a)); setArm(pref.armazem);
  const fData = $('#c-data'); fData.value = pref.data; fData.onchange = () => { pref.data = fData.value || hoje(); LS.set(kPref, pref); atualizaVal(); };

  const fMat = $('#f-mat'), fCx = $('#f-cx'), fUn = $('#f-un'), fVal = $('#f-val'), fObs = $('#f-obs'), fNovo = $('#f-novodesc');
  function atualizaMat() {
    const p = PRODUTOS.get(fMat.value.trim());
    $('#f-desc').innerHTML = !fMat.value.trim() ? '' : p ? `<b>${esc(p.descricao)}</b> <span class="muted">· ${esc(p.armazem || '')}</span>` : '<span class="muted">Código não está no cadastro. Será enviado como item novo.</span>';
    $('#f-novo').hidden = !fMat.value.trim() || !!p;
    atualizaVal();
  }
  function atualizaVal() {
    const iso = parseValidade(fVal.value, pref.data);
    if (!fVal.value.trim()) { $('#f-valhint').innerHTML = ''; return; }
    if (!iso) { $('#f-valhint').innerHTML = '<span class="muted">Data incompleta ou inválida</span>'; return; }
    const c = criticidade(iso, PRODUTOS.get(fMat.value.trim()), pref.data);
    $('#f-valhint').innerHTML = `${fmtBR(iso)} · ${c.dias} dias ${badge(c.nivel)}`;
  }
  fMat.oninput = atualizaMat;
  fVal.oninput = () => { const dg = fVal.value.replace(/\D/g, ''); if (/^\d+$/.test(fVal.value) && dg.length >= 3) fVal.value = dg.slice(0, 2) + '/' + dg.slice(2, 4) + (dg.length > 4 ? '/' + dg.slice(4, 8) : ''); atualizaVal(); };

  $('#c-form').onsubmit = e => {
    e.preventDefault();
    const mat = fMat.value.trim().replace(/\s+/g, '');
    const cx = fCx.value.trim().replace(',', '.'), un = fUn.value.trim().replace(',', '.');
    const val = fVal.value.trim() ? parseValidade(fVal.value, pref.data) : null;
    if (!mat) return fMat.focus();
    if (!cx && !un) { toast('Informe caixas ou unidades'); return fCx.focus(); }
    if ((cx && isNaN(+cx)) || (un && isNaN(+un))) { toast('Quantidade inválida'); return fCx.focus(); }
    if (fVal.value.trim() && !val) { toast('Validade inválida'); return fVal.focus(); }
    const p = PRODUTOS.get(mat);
    const item = {
      id: editando?.id || uid(), inventario_data: pref.data, conferente: nome, armazem: pref.armazem,
      material: mat, descricao: p?.descricao || fNovo.value.trim() || null, item_novo: !p,
      qtd_caixas: cx ? +cx : null, qtd_unidades: un ? +un : null, validade: val, obs: fObs.value.trim() || null,
      anotado_em: editando?.anotado_em || new Date().toISOString(), status: 'pendente'
    };
    if (editando) fila = fila.map(r => r.id === editando.id ? item : r); else fila.unshift(item);
    editando = null; $('#f-add').textContent = 'Adicionar item';
    LS.set(kFila, fila); desenha();
    [fMat, fCx, fUn, fVal, fObs, fNovo].forEach(i => i.value = ''); atualizaMat(); fMat.focus();
    toast('Item anotado');
  };
  fVal.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#f-add').click(); } });

  function desenha() {
    const pend = fila.filter(r => r.status === 'pendente').length;
    $('#c-cont').textContent = `${fila.length} itens · ${pend} para enviar`;
    $('#c-enviar').textContent = pend ? `Enviar para a analista (${pend})` : 'Tudo enviado';
    $('#c-enviar').disabled = !pend;
    $('#c-lista').innerHTML = fila.length ? fila.map(r => {
      const c = criticidade(r.validade, PRODUTOS.get(r.material), r.inventario_data);
      return `<li><div><div class="t">${esc(r.material)} · ${esc(r.descricao || 'Item novo')}</div>
        <div class="small muted">${esc(r.armazem)} · ${r.qtd_caixas ?? 0} cx · ${r.qtd_unidades ?? 0} un · ${r.validade ? 'val. ' + fmtBR(r.validade) : 'sem validade'} ${r.validade ? badge(c.nivel) : ''}${r.obs ? ' · ' + esc(r.obs) : ''}</div></div>
        <div class="acts">${r.status === 'pendente' ? `<button data-ed="${esc(r.id)}">Editar</button><button data-del="${esc(r.id)}">Excluir</button>` : '<span class="small muted">Enviado</span>'}</div></li>`;
    }).join('') : '<li class="muted">Nenhum item ainda. Digite o código do material para começar.</li>';
  }
  $('#c-lista').onclick = e => {
    const ed = e.target.dataset.ed, del = e.target.dataset.del;
    if (del) { fila = fila.filter(r => r.id !== del); LS.set(kFila, fila); desenha(); }
    if (ed) {
      const r = fila.find(x => x.id === ed); editando = r;
      fMat.value = r.material; fCx.value = r.qtd_caixas ?? ''; fUn.value = r.qtd_unidades ?? ''; fVal.value = fmtBR(r.validade); fObs.value = r.obs || ''; fNovo.value = r.item_novo ? r.descricao || '' : '';
      atualizaMat(); $('#f-add').textContent = 'Salvar alteração'; fMat.focus(); scrollTo({ top: 0, behavior: 'smooth' });
    }
  };
  $('#c-enviar').onclick = async () => {
    const pend = fila.filter(r => r.status === 'pendente');
    if (!pend.length) return;
    const btn = $('#c-enviar'); btn.disabled = true; btn.textContent = 'Enviando…';
    try {
      await DB.enviar(pend.map(({ status, ...r }) => r));
      const ids = new Set(pend.map(r => r.id));
      fila = fila.map(r => ids.has(r.id) ? { ...r, status: 'enviado' } : r); LS.set(kFila, fila);
      toast(`${pend.length} itens enviados para a analista`);
    } catch (err) { console.error(err); toast('Não foi possível enviar. Os itens continuam salvos no celular; tente de novo.'); }
    desenha();
  };
  $('#c-exp').onclick = () => exportarExcel(fila, `Contagem ${nome} ${fmtBR(pref.data).replace(/\//g, '-')}`, true);
  $('#c-copiar').onclick = async () => {
    const txt = [`${nome} · ${fmtBR(pref.data)}`, 'Armazém;Material;Descrição;Caixas;Unidades;Validade;Obs']
      .concat(fila.map(r => [r.armazem, r.material, r.descricao || '', r.qtd_caixas ?? '', r.qtd_unidades ?? '', fmtBR(r.validade), r.obs || ''].join(';'))).join('\n');
    try { await navigator.clipboard.writeText(txt); toast('Lista copiada'); } catch { toast('Não foi possível copiar'); }
  };
  desenha(); atualizaMat(); fMat.focus();
}

/* =================== ANALISTA =================== */
async function telaAnalista() {
  $('#who').textContent = 'Analista';
  const s = await DB.sessao();
  if (!s) return telaLogin();
  const f = Object.assign({ data: '', armazem: '', conferente: '', nivel: '', busca: '', aba: 'crit' }, LS.get('inv.filtros', {}));
  let dados = [];

  app.innerHTML = `
  <div class="row" style="align-items:center">
    <div style="flex:3 1 300px"><h1 id="a-titulo">Contagens recebidas</h1><p class="muted small" id="a-sub"></p></div>
    <button id="a-atual" style="flex:0 1 auto">Atualizar</button>
    <button id="a-xlsx" class="pri" style="flex:0 1 auto">Baixar Excel</button>
    <button id="a-mail" style="flex:0 1 auto">Enviar por e-mail</button>
    ${usaApi ? '<button id="a-sair" style="flex:0 1 auto">Sair</button>' : ''}
  </div>
  <div class="kpis" id="a-kpis"></div>
  <div class="card row">
    <div><label for="a-data">Data do inventário</label><select id="a-data"></select></div>
    <div><label for="a-arm">Armazém</label><select id="a-arm"><option value="">Todos</option>${(CFG.ARMAZENS || []).map(a => `<option>${esc(a)}</option>`).join('')}</select></div>
    <div><label for="a-conf">Conferente</label><select id="a-conf"><option value="">Todos</option>${(CFG.CONFERENTES || []).map(c => `<option>${esc(c)}</option>`).join('')}</select></div>
    <div><label for="a-niv">Criticidade</label><select id="a-niv"><option value="">Todas</option>${Object.entries(NIVEL_TXT).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
    <div style="flex:2 1 200px"><label for="a-busca">Buscar material ou descrição</label><input id="a-busca" type="search"></div>
  </div>
  <div class="tabs" role="tablist">
    <button role="tab" data-aba="crit">Criticidade por validade</button>
    <button role="tab" data-aba="cons">Consolidado por material</button>
    <button role="tab" data-aba="prod">Produtos</button>
    <button role="tab" data-aba="cfg">Configurações</button>
  </div>
  <div id="a-corpo"></div>`;

  const sel = { data: $('#a-data'), armazem: $('#a-arm'), conferente: $('#a-conf'), nivel: $('#a-niv'), busca: $('#a-busca') };
  Object.entries(sel).forEach(([k, el]) => { el.value = f[k]; el.oninput = () => { f[k] = el.value; LS.set('inv.filtros', f); desenhar(); }; });
  app.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { f.aba = b.dataset.aba; LS.set('inv.filtros', f); desenhar(); });
  $('#a-atual').onclick = () => carregar(true);
  $('#a-xlsx').onclick = () => exportarExcel(filtrados(), nomeArquivo());
  $('#a-mail').onclick = () => dialogoEmail(filtrados());
  if (usaApi) $('#a-sair').onclick = async () => { await DB.sair(); rota(); };

  const nomeArquivo = () => `Inventario ${f.data ? fmtBR(f.data).replace(/\//g, '-') : 'todas as datas'}${f.armazem ? ' ' + f.armazem : ''}`;

  function enriquecer(r) {
    const p = PRODUTOS.get(String(r.material));
    return { ...r, prod: p, descricao: r.descricao || p?.descricao || '', total: qtdTotal(r, p), crit: criticidade(r.validade, p) };
  }
  function filtrados() {
    const q = f.busca.trim().toLowerCase();
    return dados.filter(r => (!f.data || r.inventario_data === f.data) && (!f.armazem || r.armazem === f.armazem) && (!f.conferente || r.conferente === f.conferente)
      && (!f.nivel || r.crit.nivel === f.nivel) && (!q || String(r.material).includes(q) || r.descricao.toLowerCase().includes(q)))
      .sort((a, b) => (a.crit.dias ?? 1e9) - (b.crit.dias ?? 1e9));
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
    } catch (err) { console.error(err); if (err.status === 401) return telaLogin(); toast('Erro ao buscar os dados: ' + (err.message || err)); }
  }

  function desenhar() {
    const rows = filtrados();
    const cnt = n => rows.filter(r => r.crit.nivel === n).length;
    const ult = (CFG.CONFERENTES || []).map(c => { const r = dados.find(x => x.conferente === c && (!f.data || x.inventario_data === f.data)); return `${esc(c)}: ${r ? fmtHora(r.enviado_em) : 'nada recebido'}`; }).join(' · ');
    $('#a-sub').innerHTML = `Último envio: ${ult}`;
    $('#a-kpis').innerHTML = [
      [rows.length, 'linhas de contagem'], [new Set(rows.map(r => r.material)).size, 'materiais diferentes'],
      [cnt('vencido'), 'vencidos'], [cnt('critico'), 'críticos'], [cnt('atencao'), 'em atenção'], [rows.filter(r => r.item_novo).length, 'itens novos']
    ].map(([v, t]) => `<div class="kpi"><b>${v}</b><span>${t}</span></div>`).join('');
    app.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.aba === f.aba));
    const corpo = $('#a-corpo');
    if (f.aba === 'crit') corpo.innerHTML = tabelaCriticidade(rows);
    if (f.aba === 'cons') corpo.innerHTML = tabelaConsolidado(rows);
    if (f.aba === 'prod') return abaProdutos(corpo);
    if (f.aba === 'cfg') return abaConfig(corpo);
    corpo.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!confirm('Excluir esta linha de contagem? Ela some para todos.')) return;
      try { await DB.excluir(b.dataset.del); dados = dados.filter(r => r.id !== b.dataset.del); desenhar(); toast('Linha excluída'); } catch (e) { toast('Erro ao excluir: ' + e.message); }
    });
  }

  function tabelaCriticidade(rows) {
    if (!rows.length) return '<div class="card muted">Nenhuma contagem recebida com esses filtros.</div>';
    return `<div class="scroll"><table class="stack"><thead><tr><th class="num">Dias</th><th>Validade</th><th>Armazém</th><th>Material</th><th>Descrição</th><th class="num">Caixas</th><th class="num">Unid.</th><th class="num">Total</th><th class="num">% vida útil</th><th>Criticidade</th><th>Conferente</th><th>Recebido</th><th></th></tr></thead><tbody>
    ${rows.map(r => `<tr><td class="num d-${esc(r.armazem)}">${r.crit.dias ?? ''}</td><td>${fmtBR(r.validade)}</td><td>${esc(r.armazem)}</td><td>${esc(r.material)}</td>
      <td>${esc(r.descricao)}${r.item_novo ? ' <span class="badge n-atencao">novo</span>' : ''}${r.obs ? `<div class="small muted">${esc(r.obs)}</div>` : ''}</td>
      <td class="num">${r.qtd_caixas ?? ''}</td><td class="num">${r.qtd_unidades ?? ''}</td><td class="num">${r.total ?? '<span title="Cadastre unidades por caixa">?</span>'}</td>
      <td class="pct">${r.crit.pct != null ? Math.round(r.crit.pct * 100) + '%' : ''}</td><td>${r.validade ? badge(r.crit.nivel) : '<span class="muted small">sem validade</span>'}</td>
      <td>${esc(r.conferente)}</td><td class="small">${fmtHora(r.enviado_em)}</td><td><button data-del="${esc(r.id)}" title="Excluir linha">Excluir</button></td></tr>`).join('')}
    </tbody></table></div>`;
  }
  function consolidar(rows) {
    const m = new Map();
    rows.forEach(r => {
      const k = r.armazem + '|' + r.material;
      const g = m.get(k) || { armazem: r.armazem, material: r.material, descricao: r.descricao, cx: 0, un: 0, total: 0, semTotal: false, validades: new Set(), menor: null, nivel: 'ok', linhas: 0 };
      g.cx += Number(r.qtd_caixas) || 0; g.un += Number(r.qtd_unidades) || 0; g.linhas++;
      if (r.total == null) g.semTotal = true; else g.total += r.total;
      if (r.validade) { g.validades.add(r.validade); if (!g.menor || r.validade < g.menor) { g.menor = r.validade; g.nivel = r.crit.nivel; } }
      m.set(k, g);
    });
    return [...m.values()].sort((a, b) => a.armazem.localeCompare(b.armazem) || String(a.material).localeCompare(String(b.material)));
  }
  function tabelaConsolidado(rows) {
    const g = consolidar(rows);
    if (!g.length) return '<div class="card muted">Nada para consolidar.</div>';
    return `<p class="muted small">Soma de todas as linhas por material e armazém. É o formato para colar na aba "Contagem Física" da planilha de totalização.</p>
    <div class="scroll"><table class="stack"><thead><tr><th>Armazém</th><th>Material</th><th>Descrição</th><th class="num">Caixas</th><th class="num">Unid.</th><th class="num">Total</th><th class="num">Validades</th><th>Menor validade</th><th>Criticidade</th></tr></thead><tbody>
    ${g.map(x => `<tr><td>${esc(x.armazem)}</td><td>${esc(x.material)}</td><td>${esc(x.descricao)}</td><td class="num">${x.cx}</td><td class="num">${x.un}</td><td class="num">${x.semTotal ? '?' : x.total}</td><td class="num">${x.validades.size}</td><td>${fmtBR(x.menor)}</td><td>${x.menor ? badge(x.nivel) : ''}</td></tr>`).join('')}
    </tbody></table></div>`;
  }

  function abaProdutos(corpo) {
    const lst = [...PRODUTOS.values()].sort((a, b) => String(a.codigo).localeCompare(String(b.codigo)));
    corpo.innerHTML = `<div class="card">
      <p>O cadastro dá a descrição ao conferente e calcula a criticidade. Importe um CSV ou Excel com as colunas <b>codigo</b>, <b>descricao</b>, <b>armazem</b>, <b>vida_util_dias</b> e <b>un_por_caixa</b> (as duas últimas são opcionais).</p>
      <div class="row"><div><label for="p-arq">Importar produtos</label><input type="file" id="p-arq" accept=".csv,.xlsx,.xlsm"></div>
      <button id="p-salvar" class="pri" style="flex:0 1 auto">Salvar alterações da tabela</button></div></div>
      <p class="muted small">${lst.length} produtos cadastrados. Edite vida útil e unidades por caixa direto na tabela.</p>
      <div class="scroll"><table><thead><tr><th>Código</th><th>Descrição</th><th>Armazém</th><th class="num">Vida útil (dias)</th><th class="num">Un. por caixa</th></tr></thead><tbody>
      ${lst.map(p => `<tr data-c="${esc(p.codigo)}"><td>${esc(p.codigo)}</td><td>${esc(p.descricao)}</td>
        <td><select data-k="armazem"><option></option>${(CFG.ARMAZENS || []).map(a => `<option ${p.armazem === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></td>
        <td><input data-k="vida_util_dias" inputmode="numeric" value="${esc(p.vida_util_dias ?? '')}"></td><td><input data-k="un_por_caixa" inputmode="numeric" value="${esc(p.un_por_caixa ?? '')}"></td></tr>`).join('')}
      </tbody></table></div>`;
    $('#p-salvar').onclick = async () => {
      const rows = [...corpo.querySelectorAll('tr[data-c]')].map(tr => {
        const p = PRODUTOS.get(tr.dataset.c); const g = k => tr.querySelector(`[data-k=${k}]`).value.trim();
        return { codigo: p.codigo, descricao: p.descricao, armazem: g('armazem') || null, vida_util_dias: g('vida_util_dias') ? +g('vida_util_dias') : null, un_por_caixa: g('un_por_caixa') ? +g('un_por_caixa') : null };
      });
      try { await DB.salvarProdutos(rows); await carregar(); toast('Produtos salvos'); } catch (e) { toast('Erro ao salvar: ' + e.message); }
    };
    $('#p-arq').onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      try {
        const linhas = await lerTabela(file);
        const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
        const head = linhas[0].map(norm);
        const col = (...nomes) => head.findIndex(h => nomes.includes(h));
        const ic = col('codigo', 'material', 'cod'), id = col('descricao', 'textobrevematerial', 'produto'), ia = col('armazem', 'tipo'), iv = col('vidautildias', 'vidautil', 'shelflife'), iu = col('unporcaixa', 'unidadesporcaixa', 'upc');
        if (ic < 0 || id < 0) throw new Error('não achei as colunas codigo e descricao');
        const rows = linhas.slice(1).filter(l => l[ic] != null && String(l[ic]).trim()).map(l => {
          const arm = ia >= 0 ? String(l[ia] ?? '').trim().toUpperCase() : '';
          return { codigo: String(l[ic]).trim().replace(/\.0$/, ''), descricao: String(l[id] ?? '').replace(/\s+/g, ' ').trim(),
            armazem: (CFG.ARMAZENS || []).includes(arm) ? arm : (PRODUTOS.get(String(l[ic]).trim())?.armazem ?? null),
            vida_util_dias: iv >= 0 && l[iv] !== '' && l[iv] != null ? +l[iv] : (PRODUTOS.get(String(l[ic]).trim())?.vida_util_dias ?? null),
            un_por_caixa: iu >= 0 && l[iu] !== '' && l[iu] != null ? +l[iu] : (PRODUTOS.get(String(l[ic]).trim())?.un_por_caixa ?? null) };
        });
        await DB.salvarProdutos(rows); await carregar(); toast(`${rows.length} produtos importados`);
      } catch (err) { console.error(err); toast('Erro na importação: ' + err.message); }
    };
  }

  function abaConfig(corpo) {
    const c = cfgAnalista();
    corpo.innerHTML = `<form class="card" id="cfg-f">
      <h2 style="margin-top:0">Faixas de criticidade</h2>
      <p class="muted small">Baseadas no % de vida útil que resta (dias até vencer ÷ vida útil do produto). Produto sem vida útil cadastrada usa dias: até 15 crítico, até 45 atenção.</p>
      <div class="row"><div><label for="cfg-crit">Crítico abaixo de (%)</label><input id="cfg-crit" inputmode="numeric" value="${c.critico}"></div>
      <div><label for="cfg-aten">Atenção abaixo de (%)</label><input id="cfg-aten" inputmode="numeric" value="${c.atencao}"></div></div>
      <h2>Exportação para a planilha de totalização</h2>
      <div class="row"><div><label for="cfg-centro">Centro</label><input id="cfg-centro" value="${esc(c.centro)}" placeholder="Ex.: C035"></div>
      ${(CFG.ARMAZENS || []).map(a => `<div><label for="cfg-dep-${esc(a)}">Depósito do ${esc(a)}</label><input id="cfg-dep-${esc(a)}" value="${esc(c['dep' + a] || '')}" placeholder="Ex.: PACB"></div>`).join('')}</div>
      <h2>E-mail</h2>
      <div><label for="cfg-mail">Destinatário padrão</label><input id="cfg-mail" type="email" value="${esc(c.email)}" placeholder="nome@empresa.com.br"></div>
      <button class="pri" style="margin-top:12px">Salvar configurações</button></form>`;
    $('#cfg-f').onsubmit = e => {
      e.preventDefault();
      const n = { critico: +$('#cfg-crit').value || 20, atencao: +$('#cfg-aten').value || 35, centro: $('#cfg-centro').value.trim(), email: $('#cfg-mail').value.trim() };
      (CFG.ARMAZENS || []).forEach(a => n['dep' + a] = $(`#cfg-dep-${a}`).value.trim());
      LS.set('inv.cfg', n); dados = dados.map(enriquecer); toast('Configurações salvas');
    };
  }

  await carregar();
  timer = setInterval(() => { if (!document.hidden && f.aba !== 'prod' && f.aba !== 'cfg') carregar(); }, 20000);
}

function telaLogin() {
  app.innerHTML = `<form class="card" id="l-f" style="max-width:420px;margin:24px auto">
    <h1>Entrar como analista</h1><p class="muted small">Use a senha da analista de inventário. O primeiro acesso do dia pode levar até 1 minuto enquanto o servidor acorda.</p>
    <label for="l-pass">Senha</label><input id="l-pass" type="password" autocomplete="current-password" required>
    <button class="pri wide" style="margin-top:12px" id="l-btn">Entrar</button></form>`;
  $('#l-f').onsubmit = async e => {
    e.preventDefault(); const b = $('#l-btn'); b.disabled = true; b.textContent = 'Entrando…';
    try { await DB.entrar('', $('#l-pass').value); telaAnalista(); } catch (err) { toast('Não foi possível entrar: ' + err.message); b.disabled = false; b.textContent = 'Entrar'; }
  };
}

/* ---------- biblioteca do Excel: só baixa quando precisa ---------- */
let excelP;
function carregaExcel() {
  if (window.ExcelJS) return Promise.resolve();
  return excelP || (excelP = new Promise((ok, falha) => {
    const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
    sc.onload = ok; sc.onerror = () => { excelP = null; falha(new Error('não foi possível baixar o gerador de Excel')); }; document.head.append(sc);
  }));
}

/* ---------- leitura de CSV / Excel ---------- */
async function lerTabela(file) {
  if (/\.csv$/i.test(file.name)) {
    const txt = await file.text(); const sep = (txt.split('\n')[0].match(/;/g) || []).length >= (txt.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    return txt.split(/\r?\n/).filter(l => l.trim()).map(l => { const out = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map(s => s.trim()); });
  }
  await carregaExcel();
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets[0]; const out = [];
  ws.eachRow({ includeEmpty: false }, row => { const v = []; row.eachCell({ includeEmpty: true }, (c, i) => { let x = c.value; if (x && typeof x === 'object') x = x.result ?? x.text ?? x.richText?.map(t => t.text).join('') ?? ''; v[i - 1] = x; }); out.push(v); });
  return out;
}

/* ---------- exportação Excel ---------- */
const COR = { vencido: 'FF8B1A1A', critico: 'FFF8696B', atencao: 'FFFFC266', ok: 'FF63BE7B', FRIO: 'FFFFC7CE', SECO: 'FFFFEB9C' };
async function exportarExcel(lista, nome, doConferente) {
  toast('Gerando planilha…');
  try { await carregaExcel(); } catch (e) { return toast(e.message); }
  const rows = lista.map(r => {
    const p = PRODUTOS.get(String(r.material));
    return { ...r, descricao: r.descricao || p?.descricao || '', total: qtdTotal(r, p), crit: criticidade(r.validade, p) };
  }).sort((a, b) => (a.crit.dias ?? 1e9) - (b.crit.dias ?? 1e9));
  const c = cfgAnalista();
  const wb = new ExcelJS.Workbook(); wb.creator = 'Inventário Alvoar';
  const cab = ws => { const h = ws.getRow(1); h.font = { bold: true, color: { argb: 'FFFFFFFF' } }; h.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF12355B' } }; ws.views = [{ state: 'frozen', ySplit: 1 }]; ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columns.length } }; };
  const fill = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });

  // 1. Criticidade (mesmo formato da planilha de criticidade usada hoje)
  const w1 = wb.addWorksheet('Criticidade');
  w1.columns = [{ header: 'Dias p/ vencer', key: 'dias', width: 13 }, { header: 'Validade', key: 'val', width: 12, style: { numFmt: 'dd/mm/yy' } }, { header: 'Armazém', key: 'arm', width: 10 },
    { header: 'Validade (extenso)', key: 'ext', width: 14 }, { header: 'Material', key: 'mat', width: 10 }, { header: 'Descrição', key: 'desc', width: 44 },
    { header: 'Caixas', key: 'cx', width: 9 }, { header: 'Unidades', key: 'un', width: 10 }, { header: 'Quantidade total', key: 'tot', width: 15 },
    { header: '% vida útil', key: 'pct', width: 11, style: { numFmt: '0%' } }, { header: 'Criticidade', key: 'niv', width: 12 }, { header: 'Conferente', key: 'conf', width: 14 },
    { header: 'Data inventário', key: 'dinv', width: 14, style: { numFmt: 'dd/mm/yyyy' } }, { header: 'Observação', key: 'obs', width: 26 }];
  const asDate = iso => iso ? new Date(dUTC(iso)) : null;
  rows.forEach(r => {
    const row = w1.addRow({ dias: r.crit.dias, val: asDate(r.validade), arm: r.armazem, ext: fmtExtenso(r.validade), mat: isNaN(+r.material) ? r.material : +r.material, desc: r.descricao + (r.item_novo ? ' (item novo)' : ''),
      cx: r.qtd_caixas, un: r.qtd_unidades, tot: r.total, pct: r.crit.pct, niv: r.validade ? NIVEL_TXT[r.crit.nivel] : 'Sem validade', conf: r.conferente, dinv: asDate(r.inventario_data), obs: r.obs });
    if (COR[r.armazem]) row.getCell('dias').fill = fill(COR[r.armazem]);
    row.getCell('dias').font = { bold: true };
    if (r.validade) { row.getCell('pct').fill = fill(COR[r.crit.nivel]); row.getCell('niv').fill = fill(COR[r.crit.nivel]); if (r.crit.nivel === 'vencido') { row.getCell('pct').font = { color: { argb: 'FFFFFFFF' } }; row.getCell('niv').font = { color: { argb: 'FFFFFFFF' } }; } }
  });
  cab(w1);

  // 2. Contagem Física (colunas da aba "Contagem Física" da planilha de totalização)
  const w2 = wb.addWorksheet('Contagem Física');
  w2.columns = [{ header: 'Nº Folha', key: 'folha', width: 9 }, { header: 'Equipe', key: 'eq', width: 14 }, { header: 'Centro', key: 'centro', width: 9 }, { header: 'Depósito', key: 'dep', width: 10 },
    { header: 'Material', key: 'mat', width: 10 }, { header: 'Qtde. / Peso Líquido', key: 'qtd', width: 18 }, { header: 'Obs.', key: 'obs', width: 30 }, { header: 'Digitador', key: 'dig', width: 16 },
    { header: 'Validade', key: 'val', width: 12, style: { numFmt: 'dd/mm/yyyy' } }];
  const confs = CFG.CONFERENTES || [];
  rows.slice().sort((a, b) => String(a.conferente).localeCompare(String(b.conferente)) || String(a.material).localeCompare(String(b.material))).forEach(r => {
    w2.addRow({ folha: confs.indexOf(r.conferente) + 1 || null, eq: r.conferente, centro: c.centro || null, dep: c['dep' + r.armazem] || r.armazem, mat: isNaN(+r.material) ? r.material : +r.material,
      qtd: r.total, obs: [r.item_novo ? 'ITEM NOVO' : '', r.total == null ? `${r.qtd_caixas} cx + ${r.qtd_unidades} un (cadastrar un/caixa)` : '', r.obs || ''].filter(Boolean).join(' · ') || null, dig: 'App de contagem', val: asDate(r.validade) });
  });
  cab(w2);

  // 3. Consolidado por material
  if (!doConferente) {
    const w3 = wb.addWorksheet('Consolidado');
    w3.columns = [{ header: 'Armazém', key: 'arm', width: 10 }, { header: 'Material', key: 'mat', width: 10 }, { header: 'Descrição', key: 'desc', width: 44 }, { header: 'Caixas', key: 'cx', width: 9 },
      { header: 'Unidades', key: 'un', width: 10 }, { header: 'Quantidade total', key: 'tot', width: 15 }, { header: 'Menor validade', key: 'val', width: 14, style: { numFmt: 'dd/mm/yyyy' } }, { header: 'Nº de validades', key: 'nv', width: 14 }];
    const m = new Map();
    rows.forEach(r => { const k = r.armazem + '|' + r.material; const g = m.get(k) || { arm: r.armazem, mat: isNaN(+r.material) ? r.material : +r.material, desc: r.descricao, cx: 0, un: 0, tot: 0, semTot: false, val: null, vs: new Set() };
      g.cx += Number(r.qtd_caixas) || 0; g.un += Number(r.qtd_unidades) || 0; if (r.total == null) g.semTot = true; else g.tot += r.total; if (r.validade) { g.vs.add(r.validade); if (!g.val || r.validade < g.val) g.val = r.validade; } m.set(k, g); });
    [...m.values()].forEach(g => w3.addRow({ ...g, tot: g.semTot ? null : g.tot, val: asDate(g.val), nv: g.vs.size }));
    cab(w3);
  }

  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a'); a.href = url; a.download = nome.replace(/[^\w\- ]+/g, '').trim() + '.xlsx'; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast('Planilha baixada');
}

/* ---------- e-mail ---------- */
function dialogoEmail(lista) {
  const c = cfgAnalista();
  const rows = lista.filter(r => r.validade).sort((a, b) => a.crit.dias - b.crit.dias);
  const cont = n => lista.filter(r => r.crit.nivel === n).length;
  const datas = [...new Set(lista.map(r => r.inventario_data))].sort().map(fmtBR).join(', ');
  const top = rows.filter(r => r.crit.nivel !== 'ok').slice(0, 30);
  const corpo = [`Olá,`, ``, `Segue o resultado da contagem de inventário (${datas || 'sem data'}).`, ``,
    `Linhas contadas: ${lista.length} | Materiais: ${new Set(lista.map(r => r.material)).size}`,
    `Vencidos: ${cont('vencido')} | Críticos: ${cont('critico')} | Em atenção: ${cont('atencao')}`, ``,
    top.length ? 'Itens com validade crítica (dias para vencer · validade · armazém · material · descrição · quantidade):' : 'Nenhum item em atenção ou crítico.',
    ...top.map(r => `${r.crit.dias} dias · ${fmtBR(r.validade)} · ${r.armazem} · ${r.material} · ${r.descricao} · ${r.total ?? `${r.qtd_caixas} cx + ${r.qtd_unidades} un`}${r.crit.pct != null ? ' · ' + Math.round(r.crit.pct * 100) + '%' : ''}`),
    rows.filter(r => r.crit.nivel !== 'ok').length > 30 ? `(e mais ${rows.filter(r => r.crit.nivel !== 'ok').length - 30} itens na planilha anexa)` : '', ``,
    `A planilha completa está em anexo.`].join('\n');
  const assunto = `Inventário ${datas} - contagem e criticidade`;
  $('#dlg-body').innerHTML = `<h2 style="margin-top:0">Enviar por e-mail</h2>
    <ol class="small muted" style="padding-left:18px"><li>Baixe a planilha.</li><li>Abra o e-mail, confira o texto e anexe a planilha baixada.</li></ol>
    <label for="m-para">Para</label><input id="m-para" type="email" value="${esc(c.email)}">
    <label for="m-ass" style="margin-top:8px">Assunto</label><input id="m-ass" value="${esc(assunto)}">
    <label for="m-corpo" style="margin-top:8px">Mensagem</label><textarea id="m-corpo" rows="10">${esc(corpo)}</textarea>
    <div class="row" style="margin-top:12px"><button type="button" id="m-xlsx">1. Baixar planilha</button><button type="button" class="pri" id="m-abrir">2. Abrir e-mail</button><button type="button" id="m-copiar">Copiar texto</button><button value="x">Fechar</button></div>`;
  const dlg = $('#dlg'); dlg.showModal();
  $('#m-xlsx').onclick = () => exportarExcel(lista, `Inventario ${datas.replace(/\//g, '-')}`);
  $('#m-abrir').onclick = () => {
    let body = $('#m-corpo').value; if (body.length > 1800) body = body.slice(0, 1800) + '\n(…lista completa na planilha anexa)';
    location.href = `mailto:${encodeURIComponent($('#m-para').value.trim())}?subject=${encodeURIComponent($('#m-ass').value)}&body=${encodeURIComponent(body)}`;
  };
  $('#m-copiar').onclick = async () => { try { await navigator.clipboard.writeText($('#m-corpo').value); toast('Texto copiado'); } catch { toast('Não foi possível copiar'); } };
}

/* ---------- início ---------- */
$('#brand').textContent = CFG.EMPRESA || 'Inventário Alvoar';
// Abre a tela na hora; a lista de produtos chega depois e atualiza a descrição
rota();
carregarProdutos().then(() => { const m = document.getElementById('f-mat'); if (m && m.value) m.dispatchEvent(new Event('input')); });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
