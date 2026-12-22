import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mesComMaisLinhas, selecaoDeContas } from '../../src/lib/extrato-envio.ts';

test('CA8: o mês de conferência é o que tem mais linhas no arquivo', () => {
  const linhas = [{ data: '2026-08-31' }, { data: '2026-09-03' }, { data: '2026-09-04' }];
  assert.equal(mesComMaisLinhas(linhas, '2026-12'), '2026-09');
});

test('CA8: empate fica com o mês mais antigo, em qualquer ordem das linhas', () => {
  assert.equal(mesComMaisLinhas([{ data: '2026-10-02' }, { data: '2026-09-30' }], '2026-12'), '2026-09');
  assert.equal(mesComMaisLinhas([{ data: '2026-09-30' }, { data: '2026-10-02' }], '2026-12'), '2026-09');
});

test('CA8: sem linhas com data válida cai no mês de referência', () => {
  assert.equal(mesComMaisLinhas([], '2026-12'), '2026-12');
  assert.equal(mesComMaisLinhas([{ data: 'lixo' }, { data: '2026-13-01' }], '2026-12'), '2026-12');
});

const contas = [{ id: 'a1' }, { id: 'b2' }];

test('CA8: ?conta e ?mes válidos viram a seleção inicial de Contas', () => {
  assert.deepEqual(selecaoDeContas({ conta: 'b2', mes: '2026-09' }, contas), { conta: 'b2', mes: '2026-09' });
});

test('CA8: conta fora da lista do usuário e mês inexistente são ignorados', () => {
  assert.deepEqual(selecaoDeContas({ conta: 'de-outro', mes: '2026-13' }, contas), { conta: undefined, mes: undefined });
  assert.deepEqual(selecaoDeContas({ conta: 'a1', mes: '1999-12' }, contas), { conta: 'a1', mes: undefined });
  assert.deepEqual(selecaoDeContas({ mes: '2100-01' }, contas), { conta: undefined, mes: undefined });
  assert.deepEqual(selecaoDeContas({}, contas), { conta: undefined, mes: undefined });
});
