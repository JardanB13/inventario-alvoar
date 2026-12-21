// Testes das regras do app (criticidade, total, datas da folha e divergências).
// Rode com: node --test tests/front
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const raiz = new URL('../../', import.meta.url);
const ls = new Map();
const ctx = vm.createContext({
  window: {}, console,
  document: { querySelector: () => null },
  localStorage: { getItem: k => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, String(v)) }
});
for (const f of ['js/nucleo.js', 'js/regras.js']) vm.runInContext(fs.readFileSync(new URL(f, raiz), 'utf8'), ctx, { filename: f });
vm.runInContext('var CADASTROS = { regras: null }', ctx);
const js = code => vm.runInContext(code, ctx);

test('datas como na folha', () => {
  assert.equal(js("parseData('24-1', '2026-12-18')"), '2027-01-24');   // sem ano, vira o ano seguinte
  assert.equal(js("parseData('10-12', '2026-12-18')"), '2026-12-10');
  assert.equal(js("parseData('2401', '2026-12-18')"), '2027-01-24');
  assert.equal(js("parseData('24/1/27', '2026-12-18')"), '2027-01-24');
  assert.equal(js("parseData('31-2', '2026-12-18')"), null);
});

test('criticidade pela % de vida útil usada', () => {
  const vu = '{ vida_util_dias: 100 }';
  assert.equal(js(`criticidade('2027-03-20', ${vu}, '2026-12-18').nivel`), 'ok');       // 92 dias: 8% usada
  assert.equal(js(`criticidade('2027-02-28', ${vu}, '2026-12-18').nivel`), 'atencao');  // 72 dias: 28% usada
  assert.equal(js(`criticidade('2027-01-20', ${vu}, '2026-12-18').nivel`), 'critico');  // 33 dias: 67% usada
  assert.equal(js(`criticidade('2026-12-17', ${vu}, '2026-12-18').nivel`), 'vencido');
  // sem vida útil: usa os dias
  assert.equal(js("criticidade('2027-01-10', {}, '2026-12-18').nivel"), 'atencao');
  assert.equal(js("criticidade('2026-12-30', {}, '2026-12-18').nivel"), 'critico');
});

test('total em unidades', () => {
  assert.equal(js("qtdTotal({ qtd_paletes: 1, qtd_caixas: 2, qtd_unidades: 3 }, { un_por_palete: 100, un_por_caixa: 10 })"), 123);
  assert.equal(js("qtdTotal({ qtd_caixas: 2 }, {})"), null);
});

test('divergências entre conferentes', () => {
  const r = js(`divergencias([
    { inventario_data: '2026-12-18', armazem: 'FRIO', conferente: 'C1', material: '1', validade: '2027-01-24', qtd_caixas: 10, pagina: 1, numero: 1 },
    { inventario_data: '2026-12-18', armazem: 'FRIO', conferente: 'C2', material: '1', validade: '2027-01-24', qtd_caixas: 9, pagina: 1, numero: 4 },
    { inventario_data: '2026-12-18', armazem: 'FRIO', conferente: 'C1', material: '2', validade: null, qtd_unidades: 5 },
    { inventario_data: '2026-12-18', armazem: 'FRIO', conferente: 'C2', material: '2', validade: null, qtd_unidades: 5 },
    { inventario_data: '2026-12-18', armazem: 'FRIO', conferente: 'C1', material: '3', validade: null, qtd_unidades: 1 }
  ], ['C1', 'C2'], new Map([['1', { un_por_caixa: 12 }]]))`);
  assert.deepEqual(JSON.parse(JSON.stringify(r.map(d => [d.material, d.situacao, d.diferenca]))), [['1', 'diferente', 12], ['3', 'falta', null], ['2', 'igual', 0]]);
});

test('Físico × Sistema: códigos e números das planilhas', () => {
  assert.equal(js("normCodigo('000000000000402670')"), '402670');
  assert.equal(js("normCodigo(' 402670.0 ')"), '402670');
  assert.equal(js("normCodigo('ABC-01')"), 'ABC-01');
  assert.equal(js("numBR('1.234,5')"), 1234.5);
  assert.equal(js("numBR('1.234')"), 1234);
  assert.equal(js("numBR('12,5')"), 12.5);
  assert.equal(js("numBR('12-')"), -12);
  assert.equal(js("numBR(7)"), 7);
  assert.equal(js("numBR('?')"), null);
});

test('Físico × Sistema: acha o cabeçalho do MB52 e do Painel de Controle', () => {
  const mb52 = js(`detectarCabecalho([['Lista de estoque'], [], ['Material', 'Texto breve material', 'Centro', 'Depósito', 'Utilização livre']])`);
  assert.equal(mb52.linha, 2);
  assert.equal(mb52.cols.codigo, 0); assert.equal(mb52.cols.qtd, 4); assert.equal(mb52.cols.desc, 1); assert.equal(mb52.cols.filtro, 3);
  const painel = js(`detectarCabecalho([['Alvoar'], ['PAG', 'Nº', 'PRODUTO', 'DESCRIÇÃO', 'PALETE', 'CAIXAS', 'UNID.', 'TOTAL', 'DATA']])`);
  assert.equal(painel.cols.codigo, 2); assert.equal(painel.cols.qtd, 7);
  const conf = js(`detectarCabecalho([['Pág', 'Nº', 'Código', 'Descrição', 'Palete', 'Caixas', 'Unid.', 'Validade']])`);
  assert.equal(conf.cols.qtd, 'pcu');
});

test('Físico × Sistema: soma por material e classifica', () => {
  const r = JSON.parse(js(`(() => {
    const prods = new Map([['1', { un_por_caixa: 10 }]]);
    const fis = agregarPlanilha([['Material', 'Total'], ['1', 30], ['1', '5'], ['2', 8], ['4', 3], ['', 99]], { linha: 0, codigo: 0, qtd: 1, desc: -1, filtroCol: -1 }, prods);
    const sis = agregarPlanilha([['Material', 'Utilização livre', 'Depósito'], ['0001', '35', 'PACB'], ['2', '10', 'PACB'], ['3', '4', 'PACB'], ['2', '50', 'OUTRO']],
      { linha: 0, codigo: 0, qtd: 1, desc: -1, filtroCol: 2, filtroVal: 'PACB' }, prods);
    return JSON.stringify(confrontar(fis, sis, prods).map(x => [x.material, x.fisico, x.sistema, x.dif, x.situacao]));
  })()`));
  // pendências primeiro, da maior diferença para a menor
  assert.deepEqual(r, [['3', null, 4, -4, 'so_sistema'], ['4', 3, null, 3, 'so_fisico'], ['2', 8, 10, -2, 'falta'], ['1', 35, 35, 0, 'ok']]);
});
