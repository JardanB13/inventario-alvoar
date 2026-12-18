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
