/* Inventário Alvoar · regras do negócio: criticidade, total em unidades e divergências */
'use strict';

/* ---------- criticidade ---------- */
// Regra da planilha (ContFifo): % da vida útil JÁ USADA (shelf life utilizado).
// Atenção acima de 20% usada, crítico acima de 35%, vencido depois da data.
// Produto sem vida útil cadastrada usa os dias que faltam (crítico até 15, atenção até 45).
// Os limites vêm do servidor (inv_config "regras"), com cópia local para funcionar sem sinal.
const REGRAS_PADRAO = { usoAtencao: 20, usoCritico: 35, diasCritico: 15, diasAtencao: 45 };
const cfgAnalista = () => Object.assign({ ...REGRAS_PADRAO, centro: '', depFRIO: '', depSECO: '', email: '' },
  LS.get('inv.cfg', {}), (typeof CADASTROS !== 'undefined' && CADASTROS.regras) || {});
const NIVEL_TXT = { vencido: 'Vencido', critico: 'Crítico', atencao: 'Atenção', ok: 'OK' };
function criticidade(validade, prod, refIso) {
  if (!validade) return { dias: null, pct: null, nivel: null };
  const c = cfgAnalista();
  const dias = diasEntre(refIso || hoje(), validade);
  const vu = Number(prod?.vida_util_dias) || 0;
  const resta = vu ? Math.max(0, dias / vu) : null;   // fração da vida útil que ainda resta
  const usado = resta == null ? null : (1 - resta) * 100; // % já usada
  let nivel;
  if (dias < 0) nivel = 'vencido';
  else if (usado != null) nivel = usado > c.usoCritico ? 'critico' : usado > c.usoAtencao ? 'atencao' : 'ok';
  else nivel = dias <= c.diasCritico ? 'critico' : dias <= c.diasAtencao ? 'atencao' : 'ok';
  return { dias, pct: resta, usado, nivel };
}
const badge = n => n ? `<span class="badge n-${n}">${NIVEL_TXT[n]}</span>` : '';

/* ---------- total em unidades ---------- */
// palete × un/palete + caixas × un/caixa + unidades. Sem o fator cadastrado, não soma (mostra "?").
function qtdTotal(r, p) {
  const pal = Number(r.qtd_paletes) || 0, cx = Number(r.qtd_caixas) || 0, un = Number(r.qtd_unidades) || 0;
  const upp = Number(p?.un_por_palete) || 0, upc = Number(p?.un_por_caixa) || 0;
  if ((pal && !upp) || (cx && !upc)) return null;
  return pal * upp + cx * upc + un;
}

/* ---------- divergências entre conferentes ---------- */
// Compara, para cada data + armazém + produto + validade, o que cada conferente contou.
// "diferente": as quantidades não batem; "falta": um dos conferentes não contou o item.
// Quando falta o fator de conversão, compara palete, caixas e unidades separados.
function divergencias(rows, nomes, produtos) {
  const grupos = new Map();
  rows.forEach(r => {
    const k = [r.inventario_data, r.armazem, r.material, r.validade || ''].join('|');
    const g = grupos.get(k) || { inventario_data: r.inventario_data, armazem: r.armazem, material: r.material, validade: r.validade || null,
      descricao: r.descricao || produtos?.get(String(r.material))?.descricao || '', por: {} };
    const p = produtos?.get(String(r.material));
    const c = g.por[r.conferente] || { paletes: 0, caixas: 0, unidades: 0, total: 0, semTotal: false, linhas: 0, enderecos: [] };
    c.paletes += Number(r.qtd_paletes) || 0; c.caixas += Number(r.qtd_caixas) || 0; c.unidades += Number(r.qtd_unidades) || 0;
    const t = qtdTotal(r, p); if (t == null) c.semTotal = true; else c.total += t;
    c.linhas++; if (r.pagina != null) c.enderecos.push(`${r.pagina}/${r.numero ?? '?'}`);
    g.por[r.conferente] = c; grupos.set(k, g);
  });
  const quem = nomes && nomes.length ? nomes : [...new Set(rows.map(r => r.conferente))].sort();
  const out = [];
  grupos.forEach(g => {
    const contados = quem.filter(n => g.por[n]);
    if (!contados.length) return;
    let situacao = 'igual', diferenca = null;
    if (contados.length < quem.length) situacao = 'falta';
    else {
      const vals = contados.map(n => g.por[n]);
      const semTotal = vals.some(v => v.semTotal);
      const chave = v => semTotal ? `${v.paletes}|${v.caixas}|${v.unidades}` : String(v.total);
      if (new Set(vals.map(chave)).size > 1) situacao = 'diferente';
      if (!semTotal && vals.length === 2) diferenca = vals[0].total - vals[1].total;
    }
    out.push({ ...g, conferentes: quem, contados, situacao, diferenca });
  });
  const peso = { diferente: 0, falta: 1, igual: 2 };
  return out.sort((a, b) => peso[a.situacao] - peso[b.situacao] || String(a.material).localeCompare(String(b.material)) || String(a.validade).localeCompare(String(b.validade)));
}

/* ---------- Físico × Sistema ---------- */
// Confronta a planilha da contagem com a do sistema (SAP MB52, Protheus…), somando por material.
const normTxt = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
// Código do material: sem espaços, sem ".0" do Excel e sem os zeros à esquerda do SAP (000000000000402670)
function normCodigo(v) {
  let s = String(v ?? '').trim().replace(/\s+/g, '').replace(/\.0+$/, '');
  if (/^\d+$/.test(s)) s = s.replace(/^0+(?=\d)/, '');
  return s;
}
// Número como vem das planilhas brasileiras: 1.234,5 · 1234,5 · 1.234 · 12- (negativo do SAP)
function numBR(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  let s = String(v ?? '').trim().replace(/\s+/g, '');
  if (!s) return null;
  let neg = false;
  if (/^[\d.,]+-$/.test(s)) { neg = true; s = s.slice(0, -1); }
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return isNaN(n) ? null : (neg ? -n : n);
}
// Nomes de coluna conhecidos, na ordem de preferência
const COLS_FXS = {
  codigo: ['codigo', 'material', 'produto', 'cod', 'sku', 'codmaterial', 'codigodomaterial', 'codproduto', 'codigoproduto', 'item'],
  qtd: ['total', 'utilizacaolivre', 'qtdepesoliquido', 'saldoatual', 'saldoemestoque', 'saldo', 'estoque', 'emestoque', 'qtdatual', 'quantidade', 'qtde', 'qtd', 'qtdestoque', 'estoquetotal', 'livre', 'contagem', 'fisico'],
  desc: ['descricao', 'textobrevematerial', 'textobrevedematerial', 'descricaodomaterial', 'descricaoproduto', 'desc', 'nome'],
  pal: ['palete', 'paletes', 'pallet'], cx: ['caixas', 'cx'], un: ['unid', 'unidades', 'un'],
  filtro: ['equipe', 'conferente', 'deposito', 'armazem', 'dep', 'centro', 'local']
};
// Acha a linha do cabeçalho (nas 30 primeiras) e as colunas de código, quantidade e descrição
function detectarCabecalho(linhas) {
  let melhor = null;
  (linhas || []).slice(0, 30).forEach((l, i) => {
    const cels = (l || []).map(normTxt);
    const acha = nomes => { for (const n of nomes) { const k = cels.indexOf(n); if (k >= 0) return k; } return -1; };
    const cols = Object.fromEntries(Object.entries(COLS_FXS).map(([k, nomes]) => [k, acha(nomes)]));
    if (cols.qtd < 0) cols.qtd = cels.findIndex(c => /^(qtd|quant|saldo)/.test(c));
    if (cols.codigo < 0) return;
    const pontos = Object.values(cols).filter(x => x >= 0).length;
    if (!melhor || pontos > melhor.pontos) melhor = { linha: i, cols, pontos };
  });
  if (!melhor) return { linha: 0, cols: { codigo: -1, qtd: -1, desc: -1, pal: -1, cx: -1, un: -1, filtro: -1 } };
  // sem coluna de total mas com palete/caixas/unid. (arquivo do conferente): soma pelo cadastro
  if (melhor.cols.qtd < 0 && [melhor.cols.pal, melhor.cols.cx, melhor.cols.un].some(x => x >= 0)) melhor.cols.qtd = 'pcu';
  return { linha: melhor.linha, cols: melhor.cols };
}
// Soma a quantidade por material. cfg: { linha, codigo, qtd ('pcu' = palete+caixas+unid.), desc, pal, cx, un, filtroCol, filtroVal }
function agregarPlanilha(linhas, cfg, produtos) {
  const m = new Map();
  (linhas || []).slice(cfg.linha + 1).forEach(l => {
    if (!l) return;
    const cod = normCodigo(l[cfg.codigo]);
    if (!cod || !/\d/.test(cod)) return; // linhas de total, títulos e vazias
    if (cfg.filtroCol >= 0 && cfg.filtroVal && String(l[cfg.filtroCol] ?? '').trim() !== cfg.filtroVal) return;
    let q;
    if (cfg.qtd === 'pcu') {
      const r = { qtd_paletes: numBR(l[cfg.pal]), qtd_caixas: numBR(l[cfg.cx]), qtd_unidades: numBR(l[cfg.un]) };
      q = r.qtd_paletes == null && r.qtd_caixas == null && r.qtd_unidades == null ? 0 : qtdTotal(r, produtos?.get(cod));
    } else q = numBR(l[cfg.qtd]);
    const g = m.get(cod) || { qtd: 0, desc: '', linhas: 0, semQtd: 0 };
    if (q == null) g.semQtd++; else g.qtd += q;
    if (!g.desc && cfg.desc >= 0 && l[cfg.desc] != null) g.desc = String(l[cfg.desc]).replace(/\s+/g, ' ').trim();
    g.linhas++; m.set(cod, g);
  });
  return m;
}
// Compara físico × sistema por material. situacao: ok | sobra | falta | so_fisico | so_sistema | conferir
function confrontar(fis, sis, produtos) {
  const out = [];
  new Set([...fis.keys(), ...sis.keys()]).forEach(cod => {
    const f = fis.get(cod), s = sis.get(cod);
    const fq = f ? Math.round(f.qtd * 1000) / 1000 : 0, sq = s ? Math.round(s.qtd * 1000) / 1000 : 0;
    const dif = Math.round((fq - sq) * 1000) / 1000;
    let situacao;
    if (f?.semQtd) situacao = 'conferir';
    else if (dif === 0) situacao = 'ok';
    else if (!s) situacao = 'so_fisico';
    else if (!f) situacao = 'so_sistema';
    else situacao = dif > 0 ? 'sobra' : 'falta';
    out.push({ material: cod, descricao: produtos?.get(cod)?.descricao || f?.desc || s?.desc || '', fisico: f ? fq : null, sistema: s ? sq : null,
      dif, pct: sq ? dif / sq * 100 : null, situacao, semQtd: f?.semQtd || 0 });
  });
  const peso = { conferir: 0, falta: 1, sobra: 1, so_sistema: 1, so_fisico: 1, ok: 2 };
  return out.sort((a, b) => peso[a.situacao] - peso[b.situacao] || Math.abs(b.dif) - Math.abs(a.dif) || String(a.material).localeCompare(String(b.material)));
}
const SIT_FXS = { ok: ['Bateu', 'ok'], sobra: ['Sobra', 'atencao'], falta: ['Falta', 'critico'], so_fisico: ['Só no físico', 'atencao'], so_sistema: ['Só no sistema', 'critico'], conferir: ['Conferir quantidade', 'falta'] };
