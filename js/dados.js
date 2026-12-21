/* Inventário Alvoar · camada de dados: API (Neon) ou modo demonstração (localStorage) */
'use strict';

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

// id curto e sempre igual para o mesmo texto (linha corrigida pela recontagem no modo demonstração)
function hashTxt(t) { let a = 0x811c9dc5, b = 0x01000193; for (const ch of String(t)) { const c = ch.codePointAt(0); a = Math.imul(a ^ c, 16777619) >>> 0; b = Math.imul(b ^ c, 2246822519) >>> 0; } return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0'); }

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
  catch (e) { const err = new Error(e.name === 'AbortError' ? 'o servidor demorou para responder; tente de novo' : 'sem conexão com o servidor'); err.status = 0; err.foraDoAr = true; throw err; }
  finally { clearTimeout(t); }
  if (r.status === 401 && caminho !== '/api/login') { LS.set('inv.token', ''); }
  // 502/503/504: o servidor do Render está fora do ar ou ainda acordando (a página de erro nem é JSON)
  if ([502, 503, 504].includes(r.status) && caminho !== '/saude') { const e = new Error('servidor fora do ar no momento (' + r.status + ')'); e.status = r.status; e.foraDoAr = true; throw e; }
  if (!r.ok) { let m = r.statusText; try { m = (await r.json()).detail || m; } catch {} const e = new Error(typeof m === 'string' ? m : JSON.stringify(m)); e.status = r.status; throw e; }
  return r.json();
}

const json = (metodo, corpo) => ({ method: metodo, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
const enc = encodeURIComponent;

/* Modo demonstração: tudo no localStorage deste navegador, com o mesmo comportamento da API */
const demo = {
  get: (k, d) => LS.get('inv.demo.' + k, d), set: (k, v) => LS.set('inv.demo.' + k, v),
  sessoes() { return this.get('inventarios', {}); },
  status(data, arm) { return this.sessoes()[data + '|' + arm]?.status || 'aberto'; },
  log(quem, acao, alvo, alvo_id, detalhe) { const a = this.get('auditoria', []); a.unshift({ id: Date.now(), quando: new Date().toISOString(), quem, acao, alvo, alvo_id, detalhe }); this.set('auditoria', a.slice(0, 200)); }
};
const CAMPOS_CORRIGIVEIS = ['inventario_data', 'armazem', 'pagina', 'numero', 'material', 'descricao', 'item_novo', 'qtd_paletes', 'qtd_caixas', 'qtd_unidades', 'validade', 'obs'];

const DB = usaApi ? {
  // cadastros públicos (tela inicial, armazéns, cores)
  cadastros: () => api('/api/cadastros', { timeout: 20000 }),
  produtos: () => api('/api/produtos', { timeout: 20000 }),
  salvarProdutos: rows => api('/api/produtos', json('POST', rows)),
  // conferente
  enviar: rows => api('/api/contagens', json('POST', rows)),
  excluirDoConferente: (conferente, ids) => api('/api/contagens/excluir', json('POST', { conferente, ids })),
  // analista
  contagens: incluirExcluidas => api('/api/contagens' + (incluirExcluidas ? '?incluir_excluidas=true' : '')),
  excluir: id => api('/api/contagens/' + enc(id), { method: 'DELETE' }),
  ocultarDatas: (data, arm, oculto = true) => api('/api/inventarios/ocultar', json('POST', { inventario_data: data || null, armazem: arm || null, oculto })),
  restaurar: id => api('/api/contagens/' + enc(id) + '/restaurar', { method: 'POST' }),
  inventarios: () => api('/api/inventarios'),
  fecharInventario: (data, arm) => api(`/api/inventarios/${data}/${enc(arm)}/fechar`, { method: 'POST' }),
  reabrirInventario: (data, arm) => api(`/api/inventarios/${data}/${enc(arm)}/reabrir`, { method: 'POST' }),
  conferentes: () => api('/api/conferentes'),
  novoConferente: nome => api('/api/conferentes', json('POST', { nome })),
  alteraConferente: (id, mud) => api('/api/conferentes/' + id, json('PATCH', mud)),
  armazens: () => api('/api/armazens'),
  alteraArmazem: (cod, mud) => api('/api/armazens/' + enc(cod), json('PATCH', mud)),
  salvarRegras: r => api('/api/config/regras', json('PUT', r)),
  exportacao: () => api('/api/config/exportacao'),
  salvarExportacao: e => api('/api/config/exportacao', json('PUT', e)),
  auditoria: () => api('/api/auditoria?limite=60'),
  // 2ª e 3ª contagem
  recontagens: (data, arm) => api(`/api/recontagens?data=${data}&armazem=${enc(arm)}`),
  salvarRecontagens: rows => api('/api/recontagens', json('POST', rows)),
  excluirRecontagem: id => api('/api/recontagens/' + enc(id), { method: 'DELETE' }),
  corrigirRecontagem: (data, arm) => api('/api/recontagens/corrigir', json('POST', { inventario_data: data, armazem: arm })),
  async sessao() { if (!LS.get('inv.token', '')) return null; try { await api('/api/sessao'); return { ok: true }; } catch { return null; } },
  async entrar(senha) { const r = await api('/api/login', json('POST', { senha })); LS.set('inv.token', r.token); },
  async sair() { LS.set('inv.token', ''); }
} : {
  async cadastros() {
    return { conferentes: demo.get('conferentes', (CFG.CONFERENTES || []).map((nome, i) => ({ id: i + 1, nome, ativo: true }))).filter(c => c.ativo !== false),
      armazens: demo.get('armazens', (CFG.ARMAZENS || []).map(codigo => ({ codigo, nome: codigo, deposito: '' }))), regras: demo.get('regras', REGRAS_PADRAO) };
  },
  async produtos() { let p = demo.get('produtos2', null); if (!p) { p = DEMO_PRODUTOS; demo.set('produtos2', p); } return p; },
  async salvarProdutos(rows) { const m = new Map((await this.produtos()).map(p => [p.codigo, p])); rows.forEach(r => m.set(r.codigo, { ...m.get(r.codigo), ...r })); demo.set('produtos2', [...m.values()].sort((a, b) => a.codigo.localeCompare(b.codigo))); return { salvos: rows.length }; },
  async enviar(rows) {
    const all = demo.get('contagens', []); const porId = new Map(all.map(r => [r.id, r])); let novos = 0, corrigidos = 0; const recusados = [];
    rows.forEach(r => {
      if (demo.status(r.inventario_data, r.armazem) === 'fechado') return recusados.push({ id: r.id, motivo: 'Inventário já foi fechado pela analista' });
      const a = porId.get(r.id);
      if (!a) { all.push({ ...r, enviado_em: new Date().toISOString() }); novos++; return; }
      if (a.conferente !== r.conferente) return recusados.push({ id: r.id, motivo: 'Esta linha pertence a outro conferente' });
      if (a.excluido_em) return recusados.push({ id: r.id, motivo: 'Esta linha foi excluída pela analista' });
      if (CAMPOS_CORRIGIVEIS.some(k => (a[k] ?? null) !== (r[k] ?? null))) { Object.assign(a, r, { atualizado_em: new Date().toISOString() }); corrigidos++; demo.log(r.conferente, 'corrigir', 'contagem', r.id); }
    });
    demo.set('contagens', all); return { recebidos: rows.length, novos, corrigidos, recusados };
  },
  async excluirDoConferente(conferente, ids) {
    const s = new Set(ids); let n = 0;
    demo.set('contagens', demo.get('contagens', []).map(r => { if (s.has(r.id) && r.conferente === conferente && !r.excluido_em) { n++; return { ...r, excluido_em: new Date().toISOString(), excluido_por: conferente }; } return r; }));
    return { excluidos: n, recusados: [] };
  },
  async contagens(incluirExcluidas) { const s = demo.sessoes(); return demo.get('contagens', []).filter(r => (incluirExcluidas || !r.excluido_em) && !s[r.inventario_data + '|' + r.armazem]?.oculto); },
  async excluir(id) { demo.set('contagens', demo.get('contagens', []).map(r => r.id === id ? { ...r, excluido_em: new Date().toISOString(), excluido_por: 'analista' } : r)); demo.log('analista', 'excluir', 'contagem', id); },
  async ocultarDatas(data, arm, oculto = true) {
    const s = demo.sessoes(); let n = 0;
    new Set(demo.get('contagens', []).filter(r => !r.excluido_em && (!data || r.inventario_data === data) && (!arm || r.armazem === arm)).map(r => r.inventario_data + '|' + r.armazem))
      .forEach(k => { s[k] = { ...(s[k] || { status: 'aberto' }), oculto }; n++; });
    demo.set('inventarios', s); demo.log('analista', oculto ? 'ocultar' : 'mostrar', 'inventario', `${data ? fmtBR(data) : 'todas as datas'} ${arm || 'todos'}`); return { inventarios: n };
  },
  async restaurar(id) { demo.set('contagens', demo.get('contagens', []).map(r => r.id === id ? { ...r, excluido_em: null, excluido_por: null } : r)); },
  async inventarios() {
    const sess = demo.sessoes(), m = new Map();
    demo.get('contagens', []).filter(r => !r.excluido_em).forEach(r => {
      const k = r.inventario_data + '|' + r.armazem;
      const s = m.get(k) || { id: k, data: r.inventario_data, armazem: r.armazem, status: sess[k]?.status || 'aberto', fechado_em: sess[k]?.fechado_em || null, oculto: !!sess[k]?.oculto, conf: new Map() };
      const c = s.conf.get(r.conferente) || { conferente: r.conferente, linhas: 0, ultimo_envio: null };
      c.linhas++; if (!c.ultimo_envio || r.enviado_em > c.ultimo_envio) c.ultimo_envio = r.enviado_em; s.conf.set(r.conferente, c); m.set(k, s);
    });
    return [...m.values()].map(({ conf, ...s }) => ({ ...s, conferentes: [...conf.values()] })).sort((a, b) => b.data.localeCompare(a.data) || a.armazem.localeCompare(b.armazem));
  },
  async fecharInventario(data, arm) { const s = demo.sessoes(); s[data + '|' + arm] = { ...s[data + '|' + arm], status: 'fechado', fechado_em: new Date().toISOString() }; demo.set('inventarios', s); demo.log('analista', 'fechar', 'inventario', data + ' ' + arm); },
  async reabrirInventario(data, arm) { const s = demo.sessoes(); s[data + '|' + arm] = { ...s[data + '|' + arm], status: 'aberto' }; demo.set('inventarios', s); demo.log('analista', 'reabrir', 'inventario', data + ' ' + arm); },
  async conferentes() { return demo.get('conferentes', (CFG.CONFERENTES || []).map((nome, i) => ({ id: i + 1, nome, ativo: true, ordem: i + 1 }))); },
  async novoConferente(nome) { const l = await this.conferentes(); if (l.some(c => c.nome === nome)) throw new Error('Já existe um conferente com esse nome'); l.push({ id: Date.now(), nome, ativo: true, ordem: l.length + 1 }); demo.set('conferentes', l); },
  async alteraConferente(id, mud) { demo.set('conferentes', (await this.conferentes()).map(c => c.id === id ? { ...c, ...mud } : c)); },
  async armazens() { return (await this.cadastros()).armazens; },
  async alteraArmazem(cod, mud) { demo.set('armazens', (await this.armazens()).map(a => a.codigo === cod ? { ...a, ...mud } : a)); },
  async salvarRegras(r) { demo.set('regras', r); return r; },
  async exportacao() { return demo.get('exportacao', { centro: '', email: '' }); },
  async salvarExportacao(e) { demo.set('exportacao', e); return e; },
  async auditoria() { return demo.get('auditoria', []); },
  // 2ª e 3ª contagem: mesmo comportamento da API (api/rotas/recontagens.py)
  async recontagens(data, arm) { return demo.get('recontagens', []).filter(r => !r.excluido_em && r.inventario_data === data && r.armazem === arm); },
  async salvarRecontagens(rows) {
    const all = demo.get('recontagens', []); const agora = new Date().toISOString(); const out = [];
    rows.forEach(x => {
      let a = all.find(r => r.id === x.id && !r.excluido_em) || all.find(r => !r.excluido_em && r.inventario_data === x.inventario_data && r.armazem === x.armazem
        && r.material === x.material && (r.validade || null) === (x.validade || null) && r.rodada === x.rodada);
      if (!a) { a = { ...x, status: 'aberta', criado_em: agora }; all.push(a); out.push(a); return; }
      const mudouQtd = ['qtd_paletes', 'qtd_caixas', 'qtd_unidades', 'validade', 'material'].some(k => (a[k] ?? null) !== (x[k] ?? null));
      Object.assign(a, { ...x, id: a.id, atualizado_em: agora }); if (mudouQtd) a.status = 'aberta'; out.push(a);
    });
    demo.set('recontagens', all); return out;
  },
  async excluirRecontagem(id) { demo.set('recontagens', demo.get('recontagens', []).map(r => r.id === id ? { ...r, excluido_em: new Date().toISOString() } : r)); },
  async corrigirRecontagem(data, arm) {
    const recs = demo.get('recontagens', []).filter(r => !r.excluido_em && r.inventario_data === data && r.armazem === arm);
    if (!recs.length) throw new Error('Nenhum item na 2ª ou 3ª contagem desta data e armazém');
    let cont = demo.get('contagens', []);
    const confs = [...new Set(cont.filter(r => !r.excluido_em && r.inventario_data === data && r.armazem === arm).map(r => r.conferente))].sort();
    if (!confs.length) throw new Error('Não há 1ª contagem desta data e armazém para corrigir');
    const agora = new Date().toISOString(); const temQtd = r => r && ['qtd_paletes', 'qtd_caixas', 'qtd_unidades'].some(k => r[k] != null);
    const grupos = new Map(); recs.forEach(r => { const k = r.material + '|' + (r.validade || ''); grupos.set(k, { ...grupos.get(k), [r.rodada]: r }); });
    let itens = 0, linhas = 0; const sem = [];
    grupos.forEach(g => {
      const fin = temQtd(g[3]) ? g[3] : temQtd(g[2]) ? g[2] : null; const ref0 = g[2] || g[3];
      if (!fin) { sem.push(ref0.material); return; }
      const rotulo = `${fin.rodada}ª contagem`, val = fin.validade || null;
      confs.forEach(conf => {
        const idNovo = 'rec-' + hashTxt(`${data}|${arm}|${fin.material}|${val || ''}|${conf}`);
        const orig = cont.filter(r => !r.excluido_em && r.id !== idNovo && r.inventario_data === data && r.armazem === arm && r.conferente === conf && r.material === fin.material && (r.validade || null) === val)
          .sort((a, b) => (a.pagina || 0) - (b.pagina || 0) || (a.numero || 0) - (b.numero || 0));
        orig.forEach(o => { o.excluido_em = agora; o.excluido_por = rotulo; demo.log('analista', 'excluir', 'contagem', o.id, { motivo: 'substituída pela ' + rotulo }); });
        const ex = cont.find(r => r.id === idNovo), ref = orig[0] || ex;
        const v = { id: idNovo, inventario_data: data, conferente: conf, armazem: arm, pagina: ref?.pagina ?? null, numero: ref?.numero ?? null, material: fin.material,
          descricao: fin.descricao || null, item_novo: !PRODUTOS.has(fin.material), qtd_paletes: fin.qtd_paletes ?? null, qtd_caixas: fin.qtd_caixas ?? null, qtd_unidades: fin.qtd_unidades ?? null,
          validade: val, obs: [rotulo, fin.obs].filter(Boolean).join(' · '), excluido_em: null, excluido_por: null };
        if (ex) Object.assign(ex, v, { atualizado_em: agora }); else cont.push({ ...v, anotado_em: agora, enviado_em: agora });
        demo.log('analista', 'corrigir', 'contagem', idNovo); linhas++;
      });
      [g[2], g[3]].filter(Boolean).forEach(r => { r.status = 'corrigida'; r.corrigido_em = agora; });
      itens++;
    });
    const todas = demo.get('recontagens', []).map(r => recs.find(x => x.id === r.id) || r);
    demo.set('contagens', cont); demo.set('recontagens', todas);
    return { itens, linhas, conferentes: confs, sem_quantidade: sem };
  },
  async sessao() { return { demo: true }; }, async entrar() {}, async sair() {}
};

let PRODUTOS = new Map((LS.get('inv.cache.produtos', []) || []).map(p => [String(p.codigo), p]));
async function carregarProdutos() {
  try { const lst = await DB.produtos(); PRODUTOS = new Map(lst.map(p => [String(p.codigo), p])); LS.set('inv.cache.produtos', lst); }
  catch (e) { /* segue com a última lista guardada */ }
}

/* ---------- cadastros: conferentes, armazéns e regras ---------- */
// Vêm do servidor; a cópia local deixa o app abrir sem sinal. Sem servidor, usa o config.js.
let CADASTROS = LS.get('inv.cache.cadastros', null) || {
  conferentes: (CFG.CONFERENTES || []).map((nome, i) => ({ id: i + 1, nome })),
  armazens: (CFG.ARMAZENS || []).map(codigo => ({ codigo, nome: codigo })),
  regras: null
};
const listaConferentes = () => CADASTROS.conferentes.map(c => c.nome);
const listaArmazens = () => CADASTROS.armazens.map(a => a.codigo);
async function carregarCadastros() {
  try {
    const c = await DB.cadastros();
    if (!c?.conferentes?.length || !c?.armazens?.length) return false;
    const mudou = JSON.stringify(c) !== JSON.stringify(CADASTROS);
    CADASTROS = c; LS.set('inv.cache.cadastros', c);
    return mudou;
  } catch (e) { return false; /* servidor antigo, dormindo ou sem sinal: segue com a cópia local */ }
}
