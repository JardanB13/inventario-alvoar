/* Inventário Alvoar · arquivos: leitura de planilhas, Excel do conferente e da analista, e-mail */
'use strict';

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
// Todas as abas de uma planilha (Físico × Sistema): [{ nome, linhas }]. Aceita .xlsx, .xls, .csv e .txt (SAP).
async function lerPlanilhas(file) {
  if (/\.(csv|txt)$/i.test(file.name)) {
    const txt = (await file.text()).replace(/^\ufeff/, ''); const l0 = txt.split('\n').find(l => l.trim()) || '';
    const sep = [';', '\t', ',', '|'].map(c => [c, l0.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
    const linhas = txt.split(/\r?\n/).filter(l => l.trim()).map(l => { const out = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map(x => x.trim()); });
    return [{ nome: file.name, linhas }];
  }
  const buf = await file.arrayBuffer();
  try {
    await carregaExcel();
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
    return wb.worksheets.map(ws => {
      const out = [];
      ws.eachRow({ includeEmpty: true }, (row, n) => {
        const v = [];
        row.eachCell({ includeEmpty: true }, (c, i) => {
          let x = c.value;
          if (x instanceof Date) x = isoUTC(x);
          else if (x && typeof x === 'object') { x = x.result ?? x.text ?? x.richText?.map(t => t.text).join('') ?? ''; if (x instanceof Date) x = isoUTC(x); }
          v[i - 1] = x;
        });
        out[n - 1] = v;
      });
      return { nome: ws.name, linhas: Array.from(out, l => l || []) };
    }).filter(a => a.linhas.length);
  } catch (e) {
    await carregaSheetJS();
    const wb = XLSX.read(buf, { type: 'array', cellDates: true });
    return wb.SheetNames.map(n => ({ nome: n, linhas: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null, blankrows: true })
      .map(l => l.map(x => x instanceof Date ? isoSheet(x) : x)) })).filter(a => a.linhas.length);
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
    const arm = String(g(l, I.arm) ?? '').trim().toUpperCase() || p?.armazem || (listaArmazens()[0] || 'FRIO');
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
// recontagem (opcional): itens da 2ª/3ª contagem já aplicados, para a aba "Recontagem"
async function exportarExcel(lista, nome, recontagem) {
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

  if (recontagem && recontagem.length) {
    const w4 = wb.addWorksheet('Recontagem');
    w4.columns = [{ header: 'Produto', key: 'mat', width: 10 }, { header: 'Descrição', key: 'desc', width: 44 }, { header: 'Validade', key: 'val', width: 12, style: { numFmt: 'dd/mm/yyyy' } },
      { header: '1ª contagem', key: 'c1', width: 34 }, { header: '2ª contagem', key: 'c2', width: 12, style: { numFmt: '#,##0' } }, { header: '3ª contagem', key: 'c3', width: 12, style: { numFmt: '#,##0' } },
      { header: 'Quantidade corrigida', key: 'fin', width: 20, style: { numFmt: '#,##0' } }, { header: 'Valeu a', key: 'rod', width: 12 }];
    recontagem.forEach(r => w4.addRow({ mat: codNum(r.material), desc: r.descricao, val: asDate(r.validade), c1: r.primeira, c2: r.segunda, c3: r.terceira, fin: r.final, rod: `${r.rodada}ª contagem` }));
    cabXL(w4);
  }

  baixar(new Blob([await wb.xlsx.writeBuffer()], { type: XL }), nome + '.xlsx');
  toast('Planilha baixada');
}

// Excel do Físico × Sistema
async function exportarConfronto(rows, nome, info) {
  toast('Gerando planilha…');
  try { await carregaExcel(); } catch (e) { return toast(e.message); }
  const wb = new ExcelJS.Workbook(); wb.creator = 'Inventário Alvoar';
  const ws = wb.addWorksheet('Físico x Sistema');
  ws.columns = [{ header: 'Produto', key: 'mat', width: 12 }, { header: 'Descrição', key: 'desc', width: 44 },
    { header: 'Físico', key: 'fis', width: 12, style: { numFmt: '#,##0.###' } }, { header: 'Sistema', key: 'sis', width: 12, style: { numFmt: '#,##0.###' } },
    { header: 'Diferença (físico - sistema)', key: 'dif', width: 16, style: { numFmt: '#,##0.###;[Red]-#,##0.###' } }, { header: 'Diferença %', key: 'pct', width: 12, style: { numFmt: '0.0"%"' } },
    { header: 'Situação', key: 'sit', width: 20 }];
  const COR = { ok: 'FFD9F2E3', sobra: 'FFFFE8C2', falta: 'FFFFD6D3', so_fisico: 'FFFFE8C2', so_sistema: 'FFFFD6D3', conferir: 'FFE5E7EB' };
  rows.forEach(r => {
    const row = ws.addRow({ mat: isNaN(+r.material) ? r.material : +r.material, desc: r.descricao, fis: r.fisico, sis: r.sistema, dif: r.dif, pct: r.pct, sit: SIT_FXS[r.situacao][0] });
    row.getCell('sit').fill = fillXL(COR[r.situacao]);
  });
  cabXL(ws);
  const wi = wb.addWorksheet('Origem');
  wi.columns = [{ header: 'Item', key: 'k', width: 22 }, { header: 'Valor', key: 'v', width: 60 }];
  (info || []).forEach(([k, v]) => wi.addRow({ k, v }));
  cabXL(wi);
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
