import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chaveEstabelecimento, mesesComGasto, montarDestinos, seloMes, sugerirCortes } from '../../src/lib/para-onde-foi.ts';
import { resumoDoMes, type TransacaoInsight } from '../../src/lib/insights.ts';

const MESES = ['2026-09', '2026-10', '2026-11'];
const cat = (id: string) => ({ id, nome: id, cor: null, orcamento_mensal: null });
const gasto = (descricao: string, valor_total: number, data_compra: string, categoria: TransacaoInsight['categoria'] = null, extra: Partial<TransacaoInsight> = {}): TransacaoInsight =>
  ({ descricao, valor_total, tipo: 'DESPESA', data_compra, natureza: 'CONSUMO', categoria, ...extra });

test('CA7: soma por mês é igual às saídas do Dashboard, sem receita nem quitação de fatura', () => {
  const t = [
    gasto('Mercado', 10001, '2026-09-02', cat('Mercado')),
    gasto('Mercado', 333, '2026-10-02', cat('Mercado')),
    gasto('Avulso', 500, '2026-10-05'),
    gasto('Fatura', 99999, '2026-10-10', null, { natureza: 'LIQUIDACAO_FATURA' }),
    gasto('Salário', 500000, '2026-10-05', null, { tipo: 'RECEITA' }),
    gasto('Fora da janela', 700, '2026-08-31'),
  ];
  const d = montarDestinos(t, MESES);
  assert.deepEqual(d.totais, MESES.map((m) => resumoDoMes(t, m).saidas));
  assert.equal(d.total, 10834);
  assert.equal(d.grupos.reduce((s, g) => s + g.total, 0), d.total);
  for (const g of d.grupos) assert.equal(g.estabelecimentos.reduce((s, e) => s + e.total, 0), g.total);
});

test('CA7: mesmo lugar com data, parcela ou acento diferente vira um estabelecimento', () => {
  const nomes = ['PIX QRS PADARIA SÃO JOÃO 03/09', 'Padaria Sao Joao', 'COMPRA DEBITO PADARIA SAO JOAO 12/10', 'PADARIA SAO JOAO (2/3)', 'PADARIA SAO JOAO PARC 02/03'];
  assert.deepEqual([...new Set(nomes.map(chaveEstabelecimento))], ['PADARIA SAO JOAO']);
  assert.equal(chaveEstabelecimento('IFD*RESTAURANTE A'), 'IFOOD');
  assert.equal(chaveEstabelecimento('99'), '99', 'nome só com números não some');
  assert.notEqual(chaveEstabelecimento('PIX TRANSF ANA'), chaveEstabelecimento('PIX TRANSF BIA'));
});

test('CA8: voltar ao melhor mês usa média menos o menor mês, em centavos inteiros', () => {
  const c = cat('Restaurantes');
  const d = montarDestinos([gasto('A', 30000, '2026-09-02', c), gasto('B', 60000, '2026-10-02', c), gasto('C', 90001, '2026-11-02', c)], MESES);
  const [corte] = sugerirCortes(d);
  assert.equal(corte.regra, 'MELHOR_MES');
  assert.equal(corte.media, 60000);
  assert.equal(corte.valor, 30000);
  assert.equal(corte.mesMenor, '2026-09');
  assert.ok(Number.isSafeInteger(corte.valor));
});

test('CA8: compra frequente e estável sugere metade das vezes', () => {
  const c = cat('Delivery');
  const t = MESES.flatMap((m) => [1, 5, 9, 13, 17, 21].map((dia) => gasto('IFD*X', 5000, `${m}-${String(dia).padStart(2, '0')}`, c)));
  const [corte] = sugerirCortes(montarDestinos(t, MESES));
  assert.equal(corte.regra, 'METADE');
  assert.equal(corte.valor, 15000);
  assert.equal(corte.comprasMes, 6);
});

test('CA8: conta fixa, parcela e gasto eventual não viram corte', () => {
  const fixas = MESES.flatMap((m) => [gasto('Aluguel', 200000, `${m}-05`, cat('Moradia')),
    ...[1000, 2000, 3000, 4000, 5000].map((v) => gasto('LOJA PARC 01/10', v, `${m}-10`, cat('Compras')))]);
  const eventual = gasto('Passagem', 300000, '2026-10-07', cat('Viagem'));
  assert.deepEqual(sugerirCortes(montarDestinos([...fixas, eventual], MESES)), []);
});

test('CA8: no máximo três, do maior para o menor, e uma categoria só entra uma vez', () => {
  const t = ['A', 'B', 'C', 'D'].flatMap((nome, i) => {
    const c = cat(nome);
    return [gasto(nome, 10000, '2026-09-02', c), gasto(nome, 10000 + (i + 1) * 9000, '2026-10-02', c),
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((dia) => gasto(nome, 1000, `2026-11-${String(dia).padStart(2, '0')}`, c))];
  });
  const cortes = sugerirCortes(montarDestinos(t, MESES));
  assert.equal(cortes.length, 3);
  assert.equal(new Set(cortes.map((c) => c.grupo)).size, 3);
  assert.deepEqual(cortes.map((c) => c.valor), [...cortes.map((c) => c.valor)].sort((a, b) => b - a));
});

test('CA8/CA10: sem categoria, cada lugar é avaliado separado e o total fica visível', () => {
  const t = [gasto('BAR', 10000, '2026-09-02'), gasto('BAR', 20000, '2026-10-02'), gasto('BAR', 30000, '2026-11-02'),
    gasto('POSTO', 30000, '2026-09-02'), gasto('POSTO', 20000, '2026-10-02'), gasto('POSTO', 10000, '2026-11-02')];
  const d = montarDestinos(t, MESES);
  assert.equal(d.semCategoria, 120000);
  assert.deepEqual(sugerirCortes(d).map((c) => c.valor), [10000, 10000], 'juntar os dois esconderia a variação');
});

test('CA8: corte abaixo de R$ 20 e janela vazia não aparecem', () => {
  const c = cat('Café');
  assert.deepEqual(sugerirCortes(montarDestinos([gasto('X', 1000, '2026-09-02', c), gasto('X', 2000, '2026-10-02', c), gasto('X', 3000, '2026-11-02', c)], MESES)), []);
  assert.deepEqual(sugerirCortes(montarDestinos([], MESES)), []);
});

test('CA9: lançamento sem conta deixa o mês parcial; dinheiro vivo não', () => {
  const completo = { mes: '2026-10', completo: true, faltas: [] };
  const solto = { data: '2026-10-05', competencia: '2026-10-05', em_aberto: false, forma_pagamento: 'PIX' };
  assert.equal(seloMes(completo, []).conferido, true);
  assert.equal(seloMes(completo, [{ ...solto, forma_pagamento: 'DINHEIRO' }]).conferido, true);
  assert.equal(seloMes(completo, [{ ...solto, data: '2026-11-05', competencia: '2026-11-05' }]).conferido, true);
  // Boleto de outubro pago em novembro conta como gasto de outubro.
  assert.equal(seloMes(completo, [{ ...solto, data: '2026-11-05' }]).conferido, false);
  assert.match(seloMes(completo, [{ ...solto, data: '2026-11-05', em_aberto: true }]).faltas[0], /1 boleto em aberto/);
  assert.equal(seloMes(completo, [{ ...solto, competencia: '2026-09-01', em_aberto: true }]).conferido, true);
  const parcial = seloMes(completo, [solto, solto]);
  assert.equal(parcial.conferido, false);
  assert.match(parcial.faltas[0], /2 lançamentos/);
  assert.equal(seloMes({ mes: '2026-10', completo: false, faltas: ['Conferir fatura de X.'] }, []).conferido, false);
});

test('CA8: mês sem gasto lançado não entra na média nem vira melhor mês', () => {
  const c = cat('Restaurantes');
  const d = montarDestinos([gasto('A', 30000, '2026-09-02', c), gasto('B', 60000, '2026-11-02', c)], MESES);
  assert.deepEqual(mesesComGasto(d), ['2026-09', '2026-11']);
  const [corte] = sugerirCortes(d);
  assert.equal(corte.media, 45000);
  assert.equal(corte.valor, 15000);
  assert.equal(corte.regra === 'MELHOR_MES' && corte.mesMenor, '2026-09');
});

test('CA8: com um só mês lançado, a média é a desse mês, não um terço dela', () => {
  const c = cat('Delivery');
  const t = [1, 5, 9, 13, 17, 21].map((dia) => gasto('IFD*X', 5000 + dia, `2026-11-${String(dia).padStart(2, '0')}`, c));
  const [corte] = sugerirCortes(montarDestinos(t, MESES));
  assert.equal(corte.regra === 'METADE' && corte.comprasMes, 6);
  assert.equal(corte.media, 30066);
  assert.equal(corte.valor, 15033);
});

test('CA8: conta fixa continua fixa quando falta um mês da janela', () => {
  const t = ['2026-09', '2026-11'].flatMap((m) => [1000, 2000, 3000, 4000, 5000].map((v) => gasto('LOJA PARC 01/10', v, `${m}-10`, cat('Compras'))));
  assert.deepEqual(sugerirCortes(montarDestinos(t, MESES)), []);
});

test('CA8: compra marcada como parcela nunca é compra que varia, mesmo com um só mês', () => {
  const t = [1, 2, 3, 4].map((k) => gasto(`MAGALU PARC 0${k}/12`, 20000 + k, '2026-11-10', cat('Compras')));
  assert.deepEqual(sugerirCortes(montarDestinos(t, MESES)), []);
  const extenso = [1, 2, 3, 4].map((k) => gasto(`MAGALU (Parcela ${k} / 12)`, 20000 + k, '2026-11-10', cat('Compras')));
  assert.deepEqual(sugerirCortes(montarDestinos(extenso, MESES)), []);
});
