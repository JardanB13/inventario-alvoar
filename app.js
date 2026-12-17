/* Inventário Alvoar
   - Conferentes: anotam no celular no mesmo formato da folha (Pág, Nº, código, palete, caixas, unidades, data),
     enviam para o banco ou exportam um arquivo.
   - Analista: Painel de Controle (total em unidades, válido até, dias para vencer), importa arquivos
     dos conferentes e exporta Excel.
   Banco: API no Render + Neon (config.js > API_URL) ou modo demonstração (localStorage). */
{
const CFG = window.INV_CONFIG || {};
const $ = s => document.querySelector(s);
const app = $('#app');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
const uid = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2) + Math.random().toString(16).slice(2));
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2800); }
const num = v => { if (v === '' || v == null) return null; const n = Number(String(v).replace(',', '.')); return isNaN(n) ? null : n; };
const fmtN = n => n == null ? '' : Number(n).toLocaleString('pt-BR');

/* ---------- datas ---------- */
const pad = n => String(n).padStart(2, '0');
const isoLocal = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hoje = () => isoLocal(new Date());
const dUTC = iso => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const diasEntre = (a, b) => Math.round((dUTC(b) - dUTC(a)) / 864e5);
const fmtBR = iso => iso ? iso.split('-').reverse().join('/') : '';
const fmtCurta = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${Number(d)}/${Number(m)}/${y.slice(2)}`; };
const fmtHora = ts => { if (!ts) return ''; const d = new Date(ts); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

// Data como se escreve na folha: "24-1", "05-2", "24/01", "24/1/27", "2401", "240127".
// Sem ano: usa o ano da contagem; se ficar mais de 60 dias no passado, vai para o ano seguinte.
function parseData(txt, refIso) {
  const s = String(txt || '').trim();
  if (!s) return null;
  let d, m, y = null;
  if (/\D/.test(s)) {
    const p = s.split(/\D+/).filter(Boolean);
    if (p.length < 2 || p.length > 3) return null;
    d = +p[0]; m = +p[1]; if (p[2]) y = p[2].length === 2 ? 2000 + +p[2] : +p[2];
  } else {
    if (![4, 6, 8].includes(s.length)) return null;
    d = +s.slice(0, 2); m = +s.slice(2, 4); if (s.length === 6) y = 2000 + +s.slice(4, 6); if (s.length === 8) y = +s.slice(4, 8);
  }
  const ok = yy => { const dt = new Date(Date.UTC(yy, m - 1, d)); return m >= 1 && m <= 12 && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d; };
  const semAno = y == null; if (semAno) y = +refIso.slice(0, 4);
  if (!ok(y)) return null;
  let iso = `${y}-${pad(m)}-${pad(d)}`;
  if (semAno && diasEntre(refIso, iso) < -60 && ok(y + 1)) iso = `${y + 1}-${pad(m)}-${pad(d)}`;
  return iso;
}

/* ---------- criticidade e total ---------- */
// Regra da planilha (ContFifo): % da vida útil JÁ USADA. Atenção acima de 20%, crítico acima de 35%.
const cfgAnalista = () => Object.assign({ usoAtencao: 20, usoCritico: 35, diasCritico: 15, diasAtencao: 45, centro: '', depFRIO: '', depSECO: '', email: '' }, LS.get('inv.cfg', {}));
const NIVEL_TXT = { vencido: 'Vencido', critico: 'Crítico', atencao: 'Atenção', ok: 'OK' };
function criticidade(validade, prod, refIso) {
  if (!validade) return { dias: null, pct: null, nivel: null };
  const c = cfgAnalista();
  const dias = diasEntre(refIso || hoje(), validade);
  const vu = Number(prod?.vida_util_dias) || 0;
  const pct = vu ? Math.max(0, dias / vu) : null; // fração da vida útil que resta
  const usado = pct == null ? null : (1 - pct) * 100;
  let nivel;
  if (dias < 0) nivel = 'vencido';
  else if (usado != null) nivel = usado > c.usoCritico ? 'critico' : usado > c.usoAtencao ? 'atencao' : 'ok';
  else nivel = dias <= c.diasCritico ? 'critico' : dias <= c.diasAtencao ? 'atencao' : 'ok';
  return { dias, pct, nivel };
}
const badge = n => n ? `<span class="badge n-${n}">${NIVEL_TXT[n]}</span>` : '';
// Total em unidades = palete × un/palete + caixas × un/caixa + unidades. Sem o fator cadastrado, não soma.
function qtdTotal(r, p) {
  const pal = Number(r.qtd_paletes) || 0, cx = Number(r.qtd_caixas) || 0, un = Number(r.qtd_unidades) || 0;
  const upp = Number(p?.un_por_palete) || 0, upc = Number(p?.un_por_caixa) || 0;
  if ((pal && !upp) || (cx && !upc)) return null;
  return pal * upp + cx * upc + un;
}

/* ---------- produtos de exemplo (modo demonstração e modelo de cadastro) ----------
   Unidades por caixa/palete tiradas do Painel de Controle da analista. Vida útil em branco: a cor usa os dias. */
const DEMO_PRODUTOS = [
  ['402670', 'IOG SEMI NATURAL PROT YOBEM POTE 170G', 'FRIO', 12, null], ['401860', 'IOG DESNATADO MORANGO 170G', 'FRIO', 20, null],
  ['400090', 'COALHADA LIGHT BETA 140G', 'FRIO', 24, null], ['402663', 'PEC 2 UNI COALHADA INT SAB BAN/CAN 280G', 'FRIO', 12, null],
  ['402623', 'IOG INT UVA BETANIA KIDS MERENDINHA 100G', 'FRIO', 12, null], ['401582', 'LEITE FERM DESN ADOCADO BET 170G', 'FRIO', 24, 3840],
  ['402233', 'IOG GARR PARC DESN F VERMELHAS BETA 170G', 'FRIO', 24, 3840], ['402574', 'IOGURTE POUCH PROT YOBEM 160G', 'FRIO', 10, null],
  ['402625', 'IOG INT GOIABA BETA KIDS MERENDINHA 100G', 'FRIO', 12, null], ['402575', 'IOGURTE GARR PROT YOBEM 250ML', 'FRIO', 20, null],
  ['402240', 'IOG GARR PARC DESN AMEIXA BETA 170G', 'FRIO', null, null], ['401843', 'YOBEM TRIPLO ZERO AMEIXA 170G', 'FRIO', null, null],
  ['402641', 'IOGURTE PARC DESN TRADICIONAL 900G', 'FRIO', null, null], ['401416', 'IOG GARR PARC DESN AMEIXA BETA 900G', 'FRIO', null, null],
  ['402640', 'BL FERMENTADA BANANA/MACA BAT GUT 900G', 'FRIO', null, null], ['401414', 'IOG GARR PARC DESN MORANGO BETA 900G', 'FRIO', null, null],
  ['402843', 'YOBEM TRIPLO ZERO MORANGO 1150G', 'FRIO', null, null], ['401817', 'IOG COM PREP DE MORANGO ECONOMICA 1350G', 'FRIO', null, null],
  ['402683', 'IOG SEMI MORANG C/BANANA PROT YOBEM 170G', 'FRIO', null, null], ['401059', 'LEITE UHT SEMI EDGE BETA 1L', 'SECO', null, null],
  ['400020', 'LEITE UHT INT BETA 1L', 'SECO', null, null], ['402490', 'LEITE EM PO INTEGRAL BETANIA 750G', 'SECO', null, null],
  ['600684', 'CREME CULINARIO EMBARE 200G', 'SECO', null, null], ['400108', 'LEITE EM PO BETA 200G FD 10KG', 'SECO', null, null],
  ['600594', 'DOCE LEITE PASTOSO CAMPONESA 300G', 'SECO', null, null], ['600591', 'DOCE LEITE TABLETE CAMPONESA 200G', 'SECO', null, null],
  ['402451', 'LEITE EM PO CAMPONESA 200G', 'SECO', null, null], ['600589', 'LEITE EM PO INST CAMPONESA 200G', 'SECO', null, null],
  ['600593', 'LEITE EM PO INST CAMPONESA 1000G', 'SECO', null, null]
].map(([codigo, descricao, armazem, un_por_caixa, un_por_palete]) => ({ codigo, descricao, armazem, vida_util_dias: null, un_por_caixa, un_por_palete }));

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
  async entrar(senha) { const r = await api('/api/login', { method: 'POST', body: JSON.stringify({ senha }) }); LS.set('inv.token', r.token); },
  async sair() { LS.set('inv.token', ''); }
} : {
  async produtos() { let p = LS.get('inv.demo.produtos2', null); if (!p) { p = DEMO_PRODUTOS; LS.set('inv.demo.produtos2', p); } return p; },
  async salvarProdutos(rows) { const m = new Map((await this.produtos()).map(p => [p.codigo, p])); rows.forEach(r => m.set(r.codigo, { ...m.get(r.codigo), ...r })); LS.set('inv.demo.produtos2', [...m.values()].sort((a, b) => a.codigo.localeCompare(b.codigo))); },
  async enviar(rows) { const all = LS.get('inv.demo.contagens', []); const ids = new Set(all.map(r => r.id)); let novos = 0; rows.forEach(r => { if (!ids.has(r.id)) { all.push({ ...r, enviado_em: new Date().toISOString() }); novos++; } }); LS.set('inv.demo.contagens', all); return { recebidos: rows.length, novos }; },
  async contagens() { return LS.get('inv.demo.contagens', []).slice(); },
  async excluir(id) { LS.set('inv.demo.contagens', LS.get('inv.demo.contagens', []).filter(r => r.id !== id)); },
  async sessao() { return { demo: true }; }, async entrar() {}, async sair() {}
};
$('#mode').textContent = usaApi ? 'Online' : 'Demonstração'; $('#mode').title = usaApi ? 'Conectado ao banco de dados' : 'Modo demonstração: dados só neste navegador'; if (!usaApi) $('#mode').classList.add('demo');

let PRODUTOS = new Map((LS.get('inv.cache.produtos', []) || []).map(p => [String(p.codigo), p]));
async function carregarProdutos() {
  try { const lst = await DB.produtos(); PRODUTOS = new Map(lst.map(p => [String(p.codigo), p])); LS.set('inv.cache.produtos', lst); }
  catch (e) { /* segue com a última lista guardada */ }
}

/* ---------- roteamento ---------- */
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
  $('#who').textContent = ''; document.body.dataset.arm = '';
  app.innerHTML = `<section class="inicio"><h1>Quem vai usar?</h1>
  <p class="muted">Conferentes anotam a contagem no celular. A analista recebe tudo no Painel de Controle.</p>
  <nav class="roles">
    ${(CFG.CONFERENTES || []).map((c, i) => `<a href="#conferente-${i + 1}"><span class="ico">${i + 1}</span><span><b>${esc(c)}</b><span class="muted">Anotar a contagem da folha</span></span><span class="seta" aria-hidden="true">›</span></a>`).join('')}
    <a href="#analista" class="analista"><span class="ico">A</span><span><b>Analista de inventário</b><span class="muted">Painel de Controle, importação e Excel</span></span><span class="seta" aria-hidden="true">›</span></a>
  </nav></section>`;
}

/* =================== CONFERENTE =================== */
function telaConferente(n) {
  const nome = CFG.CONFERENTES[n - 1];
  const kFila = `inv.fila.${n}`, kPref = `inv.pref.${n}`;
  let fila = LS.get(kFila, []);
  const pref = Object.assign({ armazem: CFG.ARMAZENS?.[0] || 'FRIO', data: hoje(), pagina: 1, aba: 'contagem' }, LS.get(kPref, {}));
  let editando = null;
  $('#who').textContent = nome;
  const salvaPref = () => LS.set(kPref, pref);
  const salvaFila = () => LS.set(kFila, fila);
  const daPagina = () => fila.filter(r => r.inventario_data === pref.data && Number(r.pagina) === Number(pref.pagina)).sort((a, b) => a.numero - b.numero);
  const proximoNumero = () => daPagina().reduce((mx, r) => Math.max(mx, Number(r.numero) || 0), 0) + 1;

  app.innerHTML = `
  <div class="card cab">
    <div class="row">
      <div class="arm"><label>Armazém</label><div class="seg" id="c-arm">${(CFG.ARMAZENS || []).map(a => `<button type="button" data-a="${esc(a)}">${esc(a)}</button>`).join('')}</div></div>
      <div><label for="c-data">Data do inventário</label><input type="date" id="c-data"></div>
      <div class="pag"><label for="c-pag">Página</label><div class="passo"><button type="button" id="c-pmenos" aria-label="Página anterior">−</button><input id="c-pag" inputmode="numeric"><button type="button" id="c-pmais" aria-label="Próxima página">+</button></div></div>
    </div>
  </div>
  <div class="tabs" role="tablist"><button role="tab" data-aba="contagem">Contagem</button><button role="tab" data-aba="exportar">Exportar</button></div>
  <div id="c-corpo"></div>`;

  const segs = [...app.querySelectorAll('#c-arm button')];
  const setArm = a => { pref.armazem = a; document.body.dataset.arm = a; segs.forEach(b => b.setAttribute('aria-pressed', b.dataset.a === a)); salvaPref(); };
  segs.forEach(b => b.onclick = () => setArm(b.dataset.a)); setArm(pref.armazem);
  const fData = $('#c-data'); fData.value = pref.data; fData.onchange = () => { pref.data = fData.value || hoje(); salvaPref(); desenhaAba(); };
  const fPag = $('#c-pag'); fPag.value = pref.pagina;
  const setPag = p => { pref.pagina = Math.max(1, Number(p) || 1); fPag.value = pref.pagina; salvaPref(); editando = null; desenhaAba(); };
  fPag.onchange = () => setPag(fPag.value); $('#c-pmenos').onclick = () => setPag(pref.pagina - 1); $('#c-pmais').onclick = () => setPag(pref.pagina + 1);
  app.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { pref.aba = b.dataset.aba; salvaPref(); desenhaAba(); });

  function desenhaAba() {
    app.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.aba === pref.aba));
    if (pref.aba === 'exportar') abaExportar(); else abaContagem();
  }

  /* ---- aba Contagem: mesmo formato da folha ---- */
  function abaContagem() {
    $('#c-corpo').innerHTML = `
    <form class="card folha" id="c-form" autocomplete="off">
      <div class="row">
        <div class="nro"><label for="f-num">Nº</label><input id="f-num" inputmode="numeric"></div>
        <div class="big cod"><label for="f-mat">Código</label><input id="f-mat" inputmode="numeric" placeholder="402670" required></div>
      </div>
      <div class="hint" id="f-desc"></div>
      <div id="f-novo" hidden><label for="f-novodesc">Item novo: descrição</label><input id="f-novodesc" placeholder="Descreva o produto"></div>
      <div class="qtd">
        <div><label for="f-pal">Palete</label><input id="f-pal" inputmode="decimal" placeholder="0"></div>
        <div><label for="f-cx">Caixas</label><input id="f-cx" inputmode="decimal" placeholder="0"></div>
        <div><label for="f-un">Unid.</label><input id="f-un" inputmode="decimal" placeholder="0"></div>
        <div><label>Total</label><output id="f-tot" class="tot-box">0</output></div>
      </div>
      <div class="big val"><label for="f-val">Válido até <span style="font-weight:400">(como na folha: 24-1)</span></label><input id="f-val" inputmode="numeric" placeholder="24-1"></div>
      <div class="hint" id="f-valhint"></div>
      <details class="obs"><summary>Observação</summary><input id="f-obs" placeholder="Ex.: avaria, lote, posição"></details>
      <div class="acts"><button class="pri" id="f-add">Adicionar linha</button><button type="button" id="f-cancel" hidden>Cancelar</button><button type="button" id="f-del" hidden>Excluir</button></div>
    </form>
    <div class="card">
      <div class="pg-head"><h2>Página ${esc(pref.pagina)}</h2><span class="muted small" id="c-cont"></span></div>
      <div class="scroll"><table class="tfolha"><thead><tr><th class="num">Nº</th><th>Código</th><th class="num">Palete</th><th class="num">Caixas</th><th class="num">Unid.</th><th class="num">Total</th><th>Data</th></tr></thead><tbody id="c-lista"></tbody></table></div>
      <p class="muted small" style="margin:8px 0 0">Toque numa linha para corrigir.</p>
    </div>`;
    const f = id => document.getElementById(id);
    const fNum = f('f-num'), fMat = f('f-mat'), fPal = f('f-pal'), fCx = f('f-cx'), fUn = f('f-un'), fVal = f('f-val'), fObs = f('f-obs'), fNovo = f('f-novodesc');
    function limpa() { editando = null; [fMat, fPal, fCx, fUn, fVal, fObs, fNovo].forEach(i => i.value = ''); fNum.value = proximoNumero(); f('f-add').textContent = 'Adicionar linha'; f('f-cancel').hidden = f('f-del').hidden = true; atualizaMat(); atualizaTot(); }
    function atualizaMat() {
      const p = PRODUTOS.get(fMat.value.trim());
      f('f-desc').innerHTML = !fMat.value.trim() ? '' : p ? `<b>${esc(p.descricao)}</b>${p.un_por_caixa ? ` <span class="muted">· ${p.un_por_caixa} un/cx</span>` : ''}` : '<span class="muted">Código não está no cadastro: vai como item novo.</span>';
      f('f-novo').hidden = !fMat.value.trim() || !!p;
      atualizaVal();
    }
    function atualizaVal() {
      if (!fVal.value.trim()) { f('f-valhint').innerHTML = ''; return; }
      const iso = parseData(fVal.value, pref.data);
      if (!iso) { f('f-valhint').innerHTML = '<span class="muted">Data incompleta ou inválida</span>'; return; }
      const c = criticidade(iso, PRODUTOS.get(fMat.value.trim()), pref.data);
      f('f-valhint').innerHTML = `${fmtBR(iso)} · ${c.dias} dias ${badge(c.nivel)}`;
    }
    function atualizaTot() {
      const p = PRODUTOS.get(fMat.value.trim()), t = qtdTotal({ qtd_paletes: num(fPal.value), qtd_caixas: num(fCx.value), qtd_unidades: num(fUn.value) }, p);
      const o = f('f-tot'); o.textContent = t == null ? '?' : fmtN(t); o.title = t == null ? 'Cadastre unidades por caixa/palete deste produto' : 'unidades';
    }
    fMat.oninput = () => { atualizaMat(); atualizaTot(); }; fVal.oninput = atualizaVal;
    [fPal, fCx, fUn].forEach(i => i.oninput = atualizaTot);
    fVal.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); f('f-add').click(); } });
    f('f-cancel').onclick = limpa;
    f('f-del').onclick = () => { if (!editando) return; fila = fila.filter(r => r.id !== editando.id); salvaFila(); toast('Linha excluída'); limpa(); lista(); };

    f('c-form').onsubmit = e => {
      e.preventDefault();
      const mat = fMat.value.trim().replace(/\s+/g, '');
      const pal = num(fPal.value), cx = num(fCx.value), un = num(fUn.value), nro = Number(fNum.value) || proximoNumero();
      const val = fVal.value.trim() ? parseData(fVal.value, pref.data) : null;
      if (!mat) return fMat.focus();
      if (pal == null && cx == null && un == null) { toast('Informe palete, caixas ou unidades'); return fCx.focus(); }
      if (fVal.value.trim() && !val) { toast('Data inválida. Use dia-mês, ex.: 24-1'); return fVal.focus(); }
      const repetido = daPagina().find(r => Number(r.numero) === nro && r.id !== editando?.id);
      if (repetido) { toast(`O Nº ${nro} já existe nesta página`); return fNum.focus(); }
      const p = PRODUTOS.get(mat);
      const item = {
        id: editando?.id || uid(), inventario_data: pref.data, conferente: nome, armazem: pref.armazem,
        pagina: Number(pref.pagina), numero: nro, material: mat, descricao: p?.descricao || fNovo.value.trim() || null, item_novo: !p,
        qtd_paletes: pal, qtd_caixas: cx, qtd_unidades: un, validade: val, obs: fObs.value.trim() || null,
        anotado_em: editando?.anotado_em || new Date().toISOString(), status: 'pendente'
      };
      if (editando) fila = fila.map(r => r.id === editando.id ? item : r); else fila.push(item);
      salvaFila(); toast(editando ? 'Linha corrigida' : `Linha ${nro} anotada`); limpa(); lista(); fMat.focus();
    };

    function lista() {
      const rows = daPagina();
      const pend = fila.filter(r => r.status === 'pendente').length;
      f('c-cont').textContent = `${rows.length} linhas nesta página · ${pend} para enviar`;
      f('c-lista').innerHTML = rows.length ? rows.map(r => {
        const c = criticidade(r.validade, PRODUTOS.get(r.material), r.inventario_data);
        const sel = editando?.id === r.id ? ' sel' : '';
        return `<tr data-id="${esc(r.id)}" class="l1${sel}"><td class="num nro">${esc(r.numero)}</td><td class="cod"><b>${esc(r.material)}</b>${r.status === 'enviado' ? ' <span class="enviado" title="Enviado">✓</span>' : ''}</td>
          <td class="num">${r.qtd_paletes ?? ''}</td><td class="num">${r.qtd_caixas ?? ''}</td><td class="num">${r.qtd_unidades ?? ''}</td><td class="num tot">${(t => t == null ? '?' : fmtN(t))(qtdTotal(r, PRODUTOS.get(r.material)))}</td><td class="dt n-txt-${c.nivel || ''}">${r.validade ? fmtCurta(r.validade) : ''}</td></tr>
          <tr data-id="${esc(r.id)}" class="l2${sel}"><td></td><td colspan="6" class="small muted">${esc(r.descricao || 'Item novo')}</td></tr>`;
      }).join('') : '<tr><td colspan="7" class="muted">Nenhuma linha nesta página ainda.</td></tr>';
      f('c-lista').querySelectorAll('tr[data-id]').forEach(tr => tr.onclick = () => {
        const r = fila.find(x => x.id === tr.dataset.id); editando = r;
        fNum.value = r.numero; fMat.value = r.material; fPal.value = r.qtd_paletes ?? ''; fCx.value = r.qtd_caixas ?? ''; fUn.value = r.qtd_unidades ?? '';
        fVal.value = r.validade ? fmtCurta(r.validade) : ''; fObs.value = r.obs || ''; fNovo.value = r.item_novo ? r.descricao || '' : '';
        f('f-add').textContent = `Salvar linha ${r.numero}`; f('f-cancel').hidden = f('f-del').hidden = false; atualizaMat(); atualizaTot(); lista();
        scrollTo({ top: 0, behavior: 'smooth' });
      });
    }
    limpa(); lista(); fMat.focus();
  }

  /* ---- aba Exportar ---- */
  function abaExportar() {
    const doDia = fila.filter(r => r.inventario_data === pref.data);
    const pend = fila.filter(r => r.status === 'pendente');
    const paginas = [...new Set(doDia.map(r => r.pagina))].sort((a, b) => a - b);
    $('#c-corpo').innerHTML = `
    <div class="card">
      <h2 style="margin-top:0">Contagem de ${fmtBR(pref.data)}</h2>
      <div class="kpis"><div class="kpi"><b>${doDia.length}</b><span>linhas</span></div><div class="kpi"><b>${paginas.length}</b><span>páginas${paginas.length ? ' (' + paginas.join(', ') + ')' : ''}</span></div><div class="kpi"><b>${pend.length}</b><span>ainda não enviadas</span></div></div>
    </div>
    <div class="card acoes">
      <button class="pri wide" id="e-enviar" ${pend.length ? '' : 'disabled'}>${pend.length ? `Enviar direto para a analista (${pend.length})` : 'Tudo já foi enviado'}</button>
      <p class="muted small">Vai direto para o Painel de Controle, pela internet.</p>
      <button class="wide" id="e-arquivo" ${doDia.length ? '' : 'disabled'}>Baixar arquivo da contagem (Excel)</button>
      <button class="wide" id="e-share" ${doDia.length ? '' : 'disabled'} hidden>Compartilhar arquivo (WhatsApp, e-mail…)</button>
      <p class="muted small">A analista importa este arquivo na aba <b>Importar</b> do painel. Linhas repetidas não duplicam.</p>
      <button class="wide" id="e-copiar" ${doDia.length ? '' : 'disabled'}>Copiar como texto</button>
    </div>`;
    const nomeArq = `Contagem ${nome} ${fmtBR(pref.data).replace(/\//g, '-')}`;
    $('#e-enviar').onclick = async () => {
      const b = $('#e-enviar'); b.disabled = true; b.textContent = 'Enviando…';
      try { await DB.enviar(pend.map(({ status, ...r }) => r)); const ids = new Set(pend.map(r => r.id)); fila = fila.map(r => ids.has(r.id) ? { ...r, status: 'enviado' } : r); salvaFila(); toast(`${pend.length} linhas enviadas`); }
      catch (err) { toast('Não foi possível enviar (' + err.message + '). Os dados continuam no celular; use o arquivo ou tente de novo.'); }
      abaExportar();
    };
    $('#e-arquivo').onclick = async () => { const blob = await arquivoConferente(doDia); if (blob) baixar(blob, nomeArq + '.xlsx'); };
    const podeShare = !!(navigator.canShare && navigator.canShare({ files: [new File([''], 'x.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })] }));
    if (podeShare) { $('#e-share').hidden = false; $('#e-share').onclick = async () => { const blob = await arquivoConferente(doDia); if (!blob) return; try { await navigator.share({ files: [new File([blob], nomeArq + '.xlsx', { type: blob.type })], title: nomeArq, text: `${nomeArq} · ${doDia.length} linhas` }); } catch (e) { if (e.name !== 'AbortError') toast('Não foi possível compartilhar'); } }; }
    $('#e-copiar').onclick = async () => {
      const txt = [`${nome} · ${pref.armazem} · ${fmtBR(pref.data)}`, 'PÁG;Nº;CÓD;DESCRIÇÃO;PALETE;CAIXAS;UNID;TOTAL;DATA']
        .concat(doDia.slice().sort((a, b) => a.pagina - b.pagina || a.numero - b.numero).map(r => [r.pagina, r.numero, r.material, r.descricao || '', r.qtd_paletes ?? '', r.qtd_caixas ?? '', r.qtd_unidades ?? '', qtdTotal(r, PRODUTOS.get(r.material)) ?? '', fmtCurta(r.validade)].join(';'))).join('\n');
      try { await navigator.clipboard.writeText(txt); toast('Texto copiado'); } catch { toast('Não foi possível copiar'); }
    };
  }
  desenhaAba();
}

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
    <div><label for="a-arm">Armazém</label><select id="a-arm"><option value="">Todos</option>${(CFG.ARMAZENS || []).map(a => `<option>${esc(a)}</option>`).join('')}</select></div>
    <div><label for="a-conf">Conferente</label><select id="a-conf"><option value="">Todos</option>${(CFG.CONFERENTES || []).map(c => `<option>${esc(c)}</option>`).join('')}</select></div>
    <div><label for="a-niv">Criticidade</label><select id="a-niv"><option value="">Todas</option>${Object.entries(NIVEL_TXT).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
    <div><label for="a-ord">Ordenar por</label><select id="a-ord"><option value="endereco">Endereço (Pág / Nº)</option><option value="dias">Dias para vencer</option><option value="produto">Produto</option></select></div>
    <div style="flex:2 1 200px"><label for="a-busca">Buscar produto ou descrição</label><input id="a-busca" type="search"></div>
  </div>
  <div class="tabs" role="tablist">
    <button role="tab" data-aba="painel">Painel</button>
    <button role="tab" data-aba="importar">Importar</button>
    <button role="tab" data-aba="cons">Consolidado</button>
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
    const ult = (CFG.CONFERENTES || []).map(c => { const r = dados.filter(x => x.conferente === c && (!f.data || x.inventario_data === f.data)).sort((a, b) => (b.enviado_em || '').localeCompare(a.enviado_em || ''))[0]; return `${esc(c)}: ${r ? 'recebido ' + fmtHora(r.enviado_em) : 'nada recebido'}`; }).join(' · ');
    $('#a-sub').innerHTML = ult;
    const totalUn = rows.reduce((s, r) => s + (r.total || 0), 0);
    $('#a-kpis').innerHTML = [
      [rows.length, 'linhas'], [new Set(rows.map(r => r.material)).size, 'produtos'], [fmtN(totalUn), 'unidades no total'],
      [cnt('vencido'), 'vencidos'], [cnt('critico'), 'críticos'], [cnt('atencao'), 'em atenção']
    ].map(([v, t]) => `<div class="kpi"><b>${v}</b><span>${t}</span></div>`).join('');
    app.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.aba === f.aba));
    $('.filtros').hidden = f.aba === 'importar' || f.aba === 'prod' || f.aba === 'cfg';
    const corpo = $('#a-corpo');
    if (f.aba === 'importar') return abaImportar(corpo);
    if (f.aba === 'prod') return abaProdutos(corpo);
    if (f.aba === 'cfg') return abaConfig(corpo);
    corpo.innerHTML = f.aba === 'cons' ? tabelaConsolidado(rows) : tabelaPainel(rows);
    corpo.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!confirm('Excluir esta linha? Ela some do painel para todos.')) return;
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
        <div><label for="pf-arm">Armazém</label><select id="pf-arm"><option value="">Todos</option>${(CFG.ARMAZENS || []).map(a => `<option ${PF.arm === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}<option value="-" ${PF.arm === '-' ? 'selected' : ''}>Sem armazém</option></select></div>
        <div><label for="pf-sit">Situação</label><select id="pf-sit"><option value="">Todos</option><option value="sem-cx" ${PF.sit === 'sem-cx' ? 'selected' : ''}>Sem un. por caixa</option><option value="sem-pal" ${PF.sit === 'sem-pal' ? 'selected' : ''}>Sem un. por palete</option><option value="ok" ${PF.sit === 'ok' ? 'selected' : ''}>Com fatores preenchidos</option></select></div>
        <button id="pf-ok" class="pri" style="flex:0 1 auto;align-self:end">Mostrar produtos</button>
        <button id="pf-limpar" style="flex:0 1 auto;align-self:end">Limpar</button></div></div>
      <p class="muted small" id="pf-info"></p>
      <div id="pf-lista"></div>`;
    const linhaProd = p => `<tr data-c="${esc(p.codigo)}"><td class="prod">${esc(p.codigo)}</td><td>${esc(p.descricao)}</td>
        <td><select data-k="armazem"><option></option>${(CFG.ARMAZENS || []).map(a => `<option ${p.armazem === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></td>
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
            armazem: (CFG.ARMAZENS || []).includes(arm) ? arm : (antigo.armazem ?? null),
            un_por_caixa: pega(iu, 'un_por_caixa'), un_por_palete: pega(ip, 'un_por_palete'), vida_util_dias: pega(iv, 'vida_util_dias') };
        });
        await DB.salvarProdutos(rows); await carregar(); toast(`${rows.length} produtos importados`);
      } catch (err) { console.error(err); toast('Erro na importação: ' + err.message); }
    };
  }

  function abaConfig(corpo) {
    const c = cfgAnalista();
    corpo.innerHTML = `<form class="card" id="cfg-f">
      <h2 style="margin-top:0">Cores de dias para vencer</h2>
      <p class="muted small">Regra da planilha: % da vida útil já usada (shelf life utilizado), com a vida útil da planilha do SKU. Produto sem vida útil cadastrada usa os dias.</p>
      <div class="row"><div><label for="cfg-dc">Crítico até (dias)</label><input id="cfg-dc" inputmode="numeric" value="${c.diasCritico}"></div>
      <div><label for="cfg-da">Atenção até (dias)</label><input id="cfg-da" inputmode="numeric" value="${c.diasAtencao}"></div>
      <div><label for="cfg-crit">Crítico acima de (% vida útil usada)</label><input id="cfg-crit" inputmode="numeric" value="${c.usoCritico}"></div>
      <div><label for="cfg-aten">Atenção acima de (% vida útil usada)</label><input id="cfg-aten" inputmode="numeric" value="${c.usoAtencao}"></div></div>
      <h2>Exportação para a planilha de totalização</h2>
      <div class="row"><div><label for="cfg-centro">Centro</label><input id="cfg-centro" value="${esc(c.centro)}" placeholder="Ex.: C035"></div>
      ${(CFG.ARMAZENS || []).map(a => `<div><label for="cfg-dep-${esc(a)}">Depósito do ${esc(a)}</label><input id="cfg-dep-${esc(a)}" value="${esc(c['dep' + a] || '')}" placeholder="Ex.: PACB"></div>`).join('')}</div>
      <h2>E-mail</h2>
      <div><label for="cfg-mail">Destinatário padrão</label><input id="cfg-mail" type="email" value="${esc(c.email)}" placeholder="nome@empresa.com.br"></div>
      <button class="pri" style="margin-top:12px">Salvar configurações</button></form>`;
    $('#cfg-f').onsubmit = e => {
      e.preventDefault();
      const n = { diasCritico: +$('#cfg-dc').value || 15, diasAtencao: +$('#cfg-da').value || 45, usoCritico: +$('#cfg-crit').value || 35, usoAtencao: +$('#cfg-aten').value || 20, centro: $('#cfg-centro').value.trim(), email: $('#cfg-mail').value.trim() };
      (CFG.ARMAZENS || []).forEach(a => n['dep' + a] = $(`#cfg-dep-${a}`).value.trim());
      LS.set('inv.cfg', n); dados = dados.map(enriquecer); toast('Configurações salvas');
    };
  }

  desenhar();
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

/* ---------- arquivos ---------- */
let excelP;
function carregaExcel() {
  if (window.ExcelJS) return Promise.resolve();
  return excelP || (excelP = new Promise((ok, falha) => {
    const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
    sc.onload = ok; sc.onerror = () => { excelP = null; falha(new Error('não foi possível baixar o gerador de Excel')); }; document.head.append(sc);
  }));
}
function baixar(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = nome.replace(/[^\w\- .À-ú]+/g, '').trim(); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const normCab = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

async function lerTabela(file) {
  if (/\.csv$/i.test(file.name)) {
    const txt = (await file.text()).replace(/^\ufeff/, ''); const l0 = txt.split('\n')[0];
    const sep = (l0.match(/;/g) || []).length >= (l0.match(/,/g) || []).length ? ';' : ',';
    return txt.split(/\r?\n/).filter(l => l.trim()).map(l => { const out = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map(s => s.trim()); });
  }
  const buf = await file.arrayBuffer();
  // Leitor principal: ExcelJS. Se o arquivo tiver algo que ele não entende (comentários, formatos de outros programas, .xls),
  // usa o SheetJS, que lê praticamente qualquer planilha.
  try {
    await carregaExcel();
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
    const ws = wb.getWorksheet('Contagem') || wb.worksheets[0]; const out = [];
    ws.eachRow({ includeEmpty: false }, row => {
      const v = [];
      row.eachCell({ includeEmpty: true }, (c, i) => {
        let x = c.value;
        if (x instanceof Date) x = isoUTC(x);
        else if (x && typeof x === 'object') { x = x.result ?? x.text ?? x.richText?.map(t => t.text).join('') ?? ''; if (x instanceof Date) x = isoUTC(x); }
        v[i - 1] = x;
      });
      out.push(v);
    });
    return out;
  } catch (e) {
    console.warn('ExcelJS não leu o arquivo, tentando SheetJS:', e);
    await carregaSheetJS();
    const wb = XLSX.read(buf, { type: 'array', cellDates: true });
    const ws = wb.Sheets['Contagem'] || wb.Sheets[wb.SheetNames[0]];
    return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false })
      .map(l => l.map(x => x instanceof Date ? isoSheet(x) : x));
  }
}
const isoUTC = x => `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
// SheetJS devolve datas no fuso local; arredonda para o dia mais próximo para não perder um dia
const isoSheet = x => { const d = new Date(x.getTime() + 12 * 3600e3); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
let sheetP = null;
function carregaSheetJS() {
  if (window.XLSX) return Promise.resolve();
  return sheetP || (sheetP = new Promise((ok, falha) => {
    const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    sc.onload = ok; sc.onerror = () => { sheetP = null; falha(new Error('não foi possível baixar o leitor de planilhas')); }; document.head.append(sc);
  }));
}

// Converte as linhas do arquivo do conferente (ou CSV equivalente) em contagens
function linhasParaContagens(linhas) {
  const hi = linhas.findIndex(l => (l || []).map(normCab).some(h => ['codigo', 'cod', 'material', 'produto'].includes(h)));
  if (hi < 0) return { rows: [], erros: ['cabeçalho não encontrado (precisa da coluna Código)'] };
  const head = linhas[hi].map(normCab);
  const col = (...n) => head.findIndex(h => n.includes(h));
  const I = { id: col('id'), data: col('datainventario', 'datadoinventario'), conf: col('conferente', 'equipe'), arm: col('armazem'), pag: col('pag', 'pagina', 'folha', 'nfolha'),
    nro: col('n', 'no', 'numero', 'linha'), cod: col('codigo', 'cod', 'material', 'produto'), desc: col('descricao'), pal: col('palete', 'paletes', 'pallet'),
    cx: col('caixas', 'cx'), un: col('unid', 'unidades', 'un'), val: col('validade', 'data', 'validoate', 'fabricacao'), obs: col('obs', 'observacao'), anot: col('anotadoem') };
  const g = (l, i) => i >= 0 ? l[i] : null;
  const rows = [], erros = [];
  linhas.slice(hi + 1).forEach((l, k) => {
    const cod = String(g(l, I.cod) ?? '').trim().replace(/\.0$/, ''); if (!cod) return;
    const dataInv = String(g(l, I.data) ?? '').trim();
    const inv = /^\d{4}-\d{2}-\d{2}$/.test(dataInv) ? dataInv : (parseData(dataInv, hoje()) || hoje());
    const valTxt = String(g(l, I.val) ?? '').trim();
    const val = /^\d{4}-\d{2}-\d{2}$/.test(valTxt) ? valTxt : (valTxt ? parseData(valTxt, inv) : null);
    const pal = num(g(l, I.pal)), cx = num(g(l, I.cx)), un = num(g(l, I.un));
    if (pal == null && cx == null && un == null) { erros.push(`linha ${hi + k + 2} (${cod}) sem quantidade`); return; }
    if (valTxt && !val) { erros.push(`linha ${hi + k + 2} (${cod}) com data inválida`); }
    const p = PRODUTOS.get(cod);
    const conf = String(g(l, I.conf) ?? '').trim() || 'Importado';
    const arm = String(g(l, I.arm) ?? '').trim().toUpperCase() || p?.armazem || (CFG.ARMAZENS || ['FRIO'])[0];
    const pag = num(g(l, I.pag)), nro = num(g(l, I.nro));
    const id = String(g(l, I.id) ?? '').trim() || `imp-${conf}-${inv}-${pag ?? 0}-${nro ?? k}-${cod}`.replace(/\s+/g, '_').slice(0, 64);
    rows.push({ id, inventario_data: inv, conferente: conf, armazem: arm, pagina: pag, numero: nro, material: cod,
      descricao: p?.descricao || String(g(l, I.desc) ?? '').trim().replace(/^\(item.*\)$/i, '') || null, item_novo: !p, qtd_paletes: pal, qtd_caixas: cx, qtd_unidades: un,
      validade: val, obs: String(g(l, I.obs) ?? '').trim() || null, anotado_em: String(g(l, I.anot) ?? '').trim() || null });
  });
  return { rows, erros };
}

const XL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const asDate = iso => iso ? new Date(dUTC(iso)) : null;
const cabXL = ws => { const h = ws.getRow(1); h.font = { bold: true, color: { argb: 'FFFFFFFF' } }; h.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0E2A5A' } }; ws.views = [{ state: 'frozen', ySplit: 1 }]; ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columns.length } }; };
const fillXL = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const COR_DIAS = { vencido: 'FF8B1A1A', critico: 'FFF8696B', atencao: 'FFFCC17C', ok: 'FFFFE38A' };

// Arquivo que o conferente exporta e a analista importa (aba "Contagem", uma linha por linha da folha)
async function arquivoConferente(rows) {
  toast('Gerando arquivo…');
  try { await carregaExcel(); } catch (e) { toast(e.message); return null; }
  const wb = new ExcelJS.Workbook(); wb.creator = 'Inventário Alvoar';
  const ws = wb.addWorksheet('Contagem');
  ws.columns = [{ header: 'Pág', key: 'pag', width: 6 }, { header: 'Nº', key: 'nro', width: 6 }, { header: 'Código', key: 'cod', width: 10 }, { header: 'Descrição', key: 'desc', width: 42 },
    { header: 'Palete', key: 'pal', width: 8 }, { header: 'Caixas', key: 'cx', width: 8 }, { header: 'Unid.', key: 'un', width: 8 }, { header: 'Total', key: 'tot', width: 9, style: { numFmt: '#,##0' } }, { header: 'Validade', key: 'val', width: 12, style: { numFmt: 'dd/mm/yyyy' } },
    { header: 'Obs', key: 'obs', width: 24 }, { header: 'Conferente', key: 'conf', width: 14 }, { header: 'Armazém', key: 'arm', width: 9 },
    { header: 'Data inventário', key: 'dinv', width: 14 }, { header: 'Anotado em', key: 'anot', width: 22 }, { header: 'ID', key: 'id', width: 38 }];
  rows.slice().sort((a, b) => (a.pagina || 0) - (b.pagina || 0) || (a.numero || 0) - (b.numero || 0)).forEach(r => ws.addRow({
    pag: r.pagina, nro: r.numero, cod: isNaN(+r.material) ? r.material : +r.material, desc: r.descricao || '', pal: r.qtd_paletes, cx: r.qtd_caixas, un: r.qtd_unidades, tot: qtdTotal(r, PRODUTOS.get(String(r.material))),
    val: asDate(r.validade), obs: r.obs, conf: r.conferente, arm: r.armazem, dinv: r.inventario_data, anot: r.anotado_em, id: r.id }));
  cabXL(ws);
  return new Blob([await wb.xlsx.writeBuffer()], { type: XL });
}

// Excel da analista: Painel de Controle + Contagem Física + Consolidado
async function exportarExcel(lista, nome) {
  toast('Gerando planilha…');
  try { await carregaExcel(); } catch (e) { return toast(e.message); }
  const c = cfgAnalista();
  const rows = lista.map(r => { const p = PRODUTOS.get(String(r.material)); return { ...r, item_novo: !p, descricao: p?.descricao || r.descricao || '', total: qtdTotal(r, p), crit: criticidade(r.validade, p) }; });
  const wb = new ExcelJS.Workbook(); wb.creator = 'Inventário Alvoar';
  const codNum = m => isNaN(+m) ? m : +m;

  // Aba no mesmo layout do Painel de Controle da analista (cabeçalho, grupos ENDEREÇO / PRODUTO / QUANTIDADE / VÁLIDO ATÉ / DIAS)
  const w1 = wb.addWorksheet('Painel de Controle', { views: [{ state: 'frozen', ySplit: 6, showGridLines: false }] });
  const AZUL = 'FF002060', AZUL_ESC = 'FF0B1F44', VERM = 'FFC00000', AZ_DIAS = 'FF000080', BORDA = { style: 'thin', color: { argb: 'FFBFBFBF' } };
  const bordas = { top: BORDA, left: BORDA, bottom: BORDA, right: BORDA };
  [6, 6, 13, 46, 11, 11, 11, 11, 12, 15].forEach((wd, i) => { w1.getColumn(i + 1).width = wd; });
  w1.mergeCells('A1:C3'); Object.assign(w1.getCell('A1'), { value: 'Alvoar', font: { name: 'Arial', size: 30, bold: true, color: { argb: 'FF1B1F5E' } }, alignment: { vertical: 'bottom', horizontal: 'left', indent: 1 } });
  w1.mergeCells('A4:C4'); Object.assign(w1.getCell('A4'), { value: 'lácteos', font: { name: 'Arial', size: 14, color: { argb: 'FF1B1F5E' } }, alignment: { vertical: 'top', horizontal: 'left', indent: 2 } });
  w1.mergeCells('D1:G4'); Object.assign(w1.getCell('D1'), { value: 'Painel de Controle', font: { name: 'Calibri', size: 30, bold: true }, alignment: { vertical: 'middle', horizontal: 'center' } });
  w1.mergeCells('I1:J1'); Object.assign(w1.getCell('I1'), { value: { formula: 'TODAY()', result: new Date(dUTC(hoje())) }, numFmt: 'dd-mmm-yy', font: { name: 'Arial', size: 10, bold: true }, alignment: { horizontal: 'center' } });
  [1, 2, 3, 4].forEach(i => { w1.getRow(i).height = 22; });
  // linha 5: grupos
  const grupo = (rng, txt, cor) => { w1.mergeCells(rng); const cl = w1.getCell(rng.split(':')[0]); Object.assign(cl, { value: txt, font: { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }, fill: fillXL(cor), alignment: { horizontal: 'center', vertical: 'middle' }, border: bordas }); };
  grupo('A5:B5', 'ENDEREÇO', AZUL_ESC); grupo('C5:D5', 'PRODUTO', AZUL); grupo('E5:H5', 'QUANTIDADE', AZUL);
  grupo('I5:I5', 'VALIDO ATÉ', VERM); grupo('J5:J5', 'DIAS', AZ_DIAS);
  // linha 6: colunas
  const CAB = ['PAG', 'Nº', 'PRODUTO', 'DESCRIÇÃO', 'PALETE', 'CAIXAS', 'UNID.', 'TOTAL', 'DATA', 'Dias p Venc'];
  const r6 = w1.getRow(6); r6.height = 22;
  CAB.forEach((t, i) => Object.assign(r6.getCell(i + 1), { value: t, font: { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } },
    fill: fillXL(i === 8 ? VERM : i === 9 ? AZ_DIAS : i < 2 ? AZUL_ESC : AZUL), alignment: { horizontal: 'center', vertical: 'middle' }, border: bordas }));
  const ord = rows.slice().sort((a, b) => (a.pagina || 0) - (b.pagina || 0) || (a.numero || 0) - (b.numero || 0) || String(a.conferente).localeCompare(String(b.conferente)));
  ord.forEach((r, k) => {
    const n = 7 + k, row = w1.getRow(n); row.height = 20;
    const vals = [r.pagina, r.numero, codNum(r.material), r.descricao || '(item novo, sem cadastro)', r.qtd_paletes || null, r.qtd_caixas || null, r.qtd_unidades || null,
      r.total != null ? r.total : '?', asDate(r.validade),
      r.validade ? { formula: `IF(I${n}="","",I${n}-$I$1)`, result: r.crit.dias } : null];
    vals.forEach((v, i) => { const cl = row.getCell(i + 1); cl.value = v; cl.border = bordas; cl.alignment = { horizontal: 'center', vertical: 'middle' }; cl.font = { name: 'Arial', size: 10 }; });
    Object.assign(row.getCell(1), { fill: fillXL('FF000000'), font: { name: 'Arial', size: 10, color: { argb: 'FFFFFFFF' } } });
    row.getCell(2).font = { name: 'Arial', size: 10, bold: true };
    row.getCell(3).font = { name: 'Arial', size: 12, bold: true };
    Object.assign(row.getCell(4), { fill: fillXL('FFF2F2F2'), alignment: { horizontal: 'left', vertical: 'middle' } });
    [5, 6, 7].forEach(i => { row.getCell(i).font = { name: 'Arial', size: 12, bold: true }; });
    Object.assign(row.getCell(8), { numFmt: '#,##0', font: { name: 'Arial', size: 10, color: { argb: 'FF808080' } }, alignment: { horizontal: 'right', vertical: 'middle' }, fill: fillXL('FFF2F2F2') });
    row.getCell(9).numFmt = 'd/m/yy';
    Object.assign(row.getCell(10), { numFmt: '0 "dias"', font: { name: 'Arial', size: 10, bold: true } });
  });
  const ult = 6 + Math.max(ord.length, 1);
  w1.autoFilter = { from: { row: 6, column: 1 }, to: { row: ult, column: 10 } };
  // cores dos dias como no Painel: escala vermelho→amarelo (menos dias = mais vermelho); vencido em vermelho escuro
  w1.addConditionalFormatting({ ref: `J7:J${ult}`, rules: [
    { type: 'cellIs', operator: 'lessThan', formulae: ['0'], priority: 1, style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FF8B1A1A' } }, font: { color: { argb: 'FFFFFFFF' }, bold: true } } },
    { type: 'colorScale', priority: 2, cfvo: [{ type: 'min' }, { type: 'max' }], color: [{ argb: 'FFF8696B' }, { argb: 'FFFFEB84' }] }] });
  w1.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '5:6' };

  const w2 = wb.addWorksheet('Contagem Física');
  w2.columns = [{ header: 'Nº Folha', key: 'folha', width: 9 }, { header: 'Equipe', key: 'eq', width: 14 }, { header: 'Centro', key: 'centro', width: 9 }, { header: 'Depósito', key: 'dep', width: 10 },
    { header: 'Material', key: 'mat', width: 10 }, { header: 'Qtde. / Peso Líquido', key: 'qtd', width: 18 }, { header: 'Obs.', key: 'obs', width: 30 }, { header: 'Digitador', key: 'dig', width: 16 },
    { header: 'Validade', key: 'val', width: 12, style: { numFmt: 'dd/mm/yyyy' } }];
  rows.slice().sort((a, b) => String(a.conferente).localeCompare(String(b.conferente)) || (a.pagina || 0) - (b.pagina || 0) || (a.numero || 0) - (b.numero || 0)).forEach(r => w2.addRow({
    folha: r.pagina, eq: r.conferente, centro: c.centro || null, dep: c['dep' + r.armazem] || r.armazem, mat: codNum(r.material), qtd: r.total,
    obs: [r.item_novo ? 'ITEM NOVO' : '', r.total == null ? `${r.qtd_paletes || 0} pal + ${r.qtd_caixas || 0} cx + ${r.qtd_unidades || 0} un (cadastrar un/caixa ou un/palete)` : '', r.obs || ''].filter(Boolean).join(' · ') || null,
    dig: 'App de contagem', val: asDate(r.validade) }));
  cabXL(w2);

  const w3 = wb.addWorksheet('Consolidado');
  w3.columns = [{ header: 'Armazém', key: 'arm', width: 10 }, { header: 'Produto', key: 'mat', width: 10 }, { header: 'Descrição', key: 'desc', width: 44 }, { header: 'Palete', key: 'pal', width: 8 },
    { header: 'Caixas', key: 'cx', width: 9 }, { header: 'Unid.', key: 'un', width: 9 }, { header: 'Total', key: 'tot', width: 10, style: { numFmt: '#,##0' } },
    { header: 'Menor validade', key: 'val', width: 14, style: { numFmt: 'dd/mm/yyyy' } }, { header: 'Nº de validades', key: 'nv', width: 14 }];
  const m = new Map();
  rows.forEach(r => { const k = r.armazem + '|' + r.material; const g = m.get(k) || { arm: r.armazem, mat: codNum(r.material), desc: r.descricao, pal: 0, cx: 0, un: 0, tot: 0, semTot: false, val: null, vs: new Set() };
    g.pal += Number(r.qtd_paletes) || 0; g.cx += Number(r.qtd_caixas) || 0; g.un += Number(r.qtd_unidades) || 0; if (r.total == null) g.semTot = true; else g.tot += r.total;
    if (r.validade) { g.vs.add(r.validade); if (!g.val || r.validade < g.val) g.val = r.validade; } m.set(k, g); });
  [...m.values()].forEach(g => w3.addRow({ ...g, pal: g.pal || null, cx: g.cx || null, un: g.un || null, tot: g.semTot ? null : g.tot, val: asDate(g.val), nv: g.vs.size }));
  cabXL(w3);

  baixar(new Blob([await wb.xlsx.writeBuffer()], { type: XL }), nome + '.xlsx');
  toast('Planilha baixada');
}

/* ---------- e-mail ---------- */
function dialogoEmail(lista) {
  const c = cfgAnalista();
  const rows = lista.filter(r => r.validade).sort((a, b) => a.crit.dias - b.crit.dias);
  const cont = n => lista.filter(r => r.crit.nivel === n).length;
  const datas = [...new Set(lista.map(r => r.inventario_data))].sort().map(fmtBR).join(', ');
  const top = rows.filter(r => r.crit.nivel && r.crit.nivel !== 'ok').slice(0, 30);
  const corpo = [`Olá,`, ``, `Segue o resultado da contagem de inventário (${datas || 'sem data'}).`, ``,
    `Linhas: ${lista.length} | Produtos: ${new Set(lista.map(r => r.material)).size} | Unidades: ${fmtN(lista.reduce((s, r) => s + (r.total || 0), 0))}`,
    `Vencidos: ${cont('vencido')} | Críticos: ${cont('critico')} | Em atenção: ${cont('atencao')}`, ``,
    top.length ? 'Itens com validade crítica (dias para vencer · válido até · produto · descrição · total):' : 'Nenhum item em atenção ou crítico.',
    ...top.map(r => `${r.crit.dias} dias · ${fmtCurta(r.validade)} · ${r.material} · ${r.descricao} · ${r.total != null ? fmtN(r.total) + ' un' : `${r.qtd_paletes || 0} pal ${r.qtd_caixas || 0} cx ${r.qtd_unidades || 0} un`}`),
    rows.filter(r => r.crit.nivel && r.crit.nivel !== 'ok').length > 30 ? `(e mais itens na planilha anexa)` : '', ``, `A planilha completa (Painel de Controle) está em anexo.`].join('\n');
  const assunto = `Inventário ${datas} - Painel de Controle`;
  $('#dlg-body').innerHTML = `<h2 style="margin-top:0">Enviar por e-mail</h2>
    <ol class="small muted" style="padding-left:18px"><li>Baixe a planilha.</li><li>Abra o e-mail, confira o texto e anexe a planilha baixada.</li></ol>
    <label for="m-para">Para</label><input id="m-para" type="email" value="${esc(c.email)}">
    <label for="m-ass" style="margin-top:8px">Assunto</label><input id="m-ass" value="${esc(assunto)}">
    <label for="m-corpo" style="margin-top:8px">Mensagem</label><textarea id="m-corpo" rows="10">${esc(corpo)}</textarea>
    <div class="row" style="margin-top:12px"><button type="button" id="m-xlsx">1. Baixar planilha</button><button type="button" class="pri" id="m-abrir">2. Abrir e-mail</button><button type="button" id="m-copiar">Copiar texto</button><button value="x">Fechar</button></div>`;
  const dlg = $('#dlg'); if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  $('#m-xlsx').onclick = () => exportarExcel(lista, `Painel de Controle ${datas.replace(/\//g, '-')}`);
  $('#m-abrir').onclick = () => {
    let body = $('#m-corpo').value; if (body.length > 1800) body = body.slice(0, 1800) + '\n(…lista completa na planilha anexa)';
    location.href = `mailto:${encodeURIComponent($('#m-para').value.trim())}?subject=${encodeURIComponent($('#m-ass').value)}&body=${encodeURIComponent(body)}`;
  };
  $('#m-copiar').onclick = async () => { try { await navigator.clipboard.writeText($('#m-corpo').value); toast('Texto copiado'); } catch { toast('Não foi possível copiar'); } };
}

/* ---------- início ---------- */
$('#brand-nome').textContent = CFG.EMPRESA || 'Inventário Alvoar';
// Abre a tela na hora; a lista de produtos chega depois e atualiza a descrição
rota();
carregarProdutos().then(() => { const m = document.getElementById('f-mat'); if (m && m.value) m.dispatchEvent(new Event('input')); });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
