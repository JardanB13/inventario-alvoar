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
