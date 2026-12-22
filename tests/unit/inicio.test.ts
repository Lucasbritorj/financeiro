import { test } from 'node:test';
import assert from 'node:assert/strict';
import { montarPainel, normalizarTransacoes, resolverJanela, type LinhaTransacao } from '../../src/lib/dashboard-dados.ts';
import { montarDestinos } from '../../src/lib/para-onde-foi.ts';
import { contasNoPrazo, limiteContasAPagar, mesDeConferencia, itensParaConferir, cartaoFaltaConferir, cartaoFaltaPagar, cartaoGasto } from '../../src/lib/inicio.ts';

const linha = (descricao: string, valor_total: number, data_compra: string, extra: Partial<LinhaTransacao> = {}): LinhaTransacao =>
  ({ descricao, valor_total, tipo: 'DESPESA', data_compra, natureza: 'CONSUMO', categorias: null, ...extra });

test('CA5: "Você gastou" é igual ao total do mês em Para onde foi, com receita e quitação de fatura no meio', () => {
  const linhas = [
    linha('Mercado', 10001, '2026-11-02'),
    linha('Padaria', 333, '2026-11-20'),
    linha('Fatura paga', 99999, '2026-11-10', { natureza: 'LIQUIDACAO_FATURA' }),
    linha('Salário', 500000, '2026-11-05', { tipo: 'RECEITA' }),
    linha('Outro mês', 700, '2026-10-31'),
  ];
  const transacoes = normalizarTransacoes(linhas);
  const janela = resolverJanela({ mesQuery: '2026-11', mesComDados: '2026-11', mesCorrente: '2026-12' });
  const painel = montarPainel({ transacoes, janela, hojeISO: '2026-12-22' });
  const destinos = montarDestinos(transacoes, ['2026-09', '2026-10', '2026-11']);
  assert.equal(painel.resumo.saidas, 10334);
  assert.equal(painel.resumo.saidas, destinos.totais[2]);
});

const conta = (data_vencimento: string, valor: number) => ({ data_vencimento, valor });

test('CA5: falta pagar soma o vencido e o que vence até o último dia do mês exibido', () => {
  const contas = [
    conta('2026-11-28', 134000),  // vencida
    conta('2026-12-21', 1000),    // vencida (ontem)
    conta('2026-12-22', 2000),    // vence hoje, dentro do mês
    conta('2026-12-31', 5000),    // último dia do mês
    conta('2027-01-01', 70000),   // depois do mês: fora
  ];
  const r = contasNoPrazo(contas, '2026-12-22', '2026-12');
  assert.equal(r.total, 142000);
  assert.equal(r.lista.length, 4);
  assert.deepEqual(r.vencidas, { quantidade: 2, total: 135000 });
});

test('CA5: mês passado inclui tudo que já venceu; mês futuro inclui até o fim dele', () => {
  const contas = [conta('2026-10-05', 100), conta('2026-12-01', 200), conta('2027-01-10', 400), conta('2027-02-01', 800)];
  assert.equal(contasNoPrazo(contas, '2026-12-22', '2026-10').total, 300);
  assert.equal(contasNoPrazo(contas, '2026-12-22', '2027-01').total, 700);
});

test('CA4: virada de mês sem lançamento: Início abre em dezembro e mostra a fatura que vence em 8 de janeiro', () => {
  const r = contasNoPrazo([conta('2027-01-08', 150000)], '2027-01-02', '2026-12');
  assert.equal(r.total, 150000);
  assert.deepEqual(r.vencidas, { quantidade: 0, total: 0 });
});

test('CA5: o limite da consulta é exatamente a fronteira da regra (nada de .limit(8))', () => {
  assert.equal(limiteContasAPagar('2026-12-22', '2026-12'), '2027-01-01');
  assert.equal(limiteContasAPagar('2026-12-22', '2026-10'), '2027-01-01');
  assert.equal(limiteContasAPagar('2026-12-22', '2027-01'), '2027-02-01');
  const contas = [conta('2026-12-21', 1), conta('2026-12-22', 2), conta('2027-01-01', 4)];
  const limite = limiteContasAPagar('2026-12-22', '2026-12');
  assert.deepEqual(contasNoPrazo(contas, '2026-12-22', '2026-12').lista, contas.filter((c) => c.data_vencimento < limite));
});

test('CA4: conferir usa o mês completo anterior ao corrente; mês passado usa ele mesmo', () => {
  assert.equal(mesDeConferencia('2026-12', '2026-12'), '2026-11');
  assert.equal(mesDeConferencia('2027-02', '2026-12'), '2026-11');
  assert.equal(mesDeConferencia('2026-09', '2026-12'), '2026-09');
  assert.equal(mesDeConferencia('2026-11', '2026-12'), '2026-11');
});

test('CA4: itens para conferir somam as faltas do selo e as linhas pendentes do mês corrente', () => {
  const faltas = ['Conferir extrato de Conta A.', 'Conferir fatura de Cartão B.'];
  const doMes = faltas.map((texto) => ({ mes: '2026-11', texto }));
  assert.deepEqual(itensParaConferir(faltas, '2026-11', { mesCorrente: '2026-12', pendentes: 3 }), [
    ...doMes, { mes: '2026-12', texto: '3 linhas do extrato esperam conferência.' }]);
  assert.deepEqual(itensParaConferir(faltas, '2026-11', { mesCorrente: '2026-12', pendentes: 1 }).at(-1), { mes: '2026-12', texto: '1 linha do extrato espera conferência.' });
  assert.deepEqual(itensParaConferir(faltas, '2026-11', { mesCorrente: '2026-12', pendentes: 0 }), doMes);
  assert.deepEqual(itensParaConferir(faltas, '2026-11', null), doMes);
});

test('CA4: cartão de conferência mostra quantidade, mês e a primeira falta, e abre Contas naquele mês', () => {
  const item = (texto: string, mes = '2026-11') => ({ mes, texto });
  const c = cartaoFaltaConferir({ itens: [item('Conferir extrato de Conta A.'), item('Conferir fatura de Cartão B.'), item('x')], mesRef: '2026-11', temConta: true });
  assert.deepEqual(c, { rotulo: 'Falta conferir', valor: '3 itens', contexto: 'novembro: Conferir extrato de Conta A.', link: { href: '/contas?mes=2026-11', texto: 'Conferir' } });
  // Novembro todo conferido e só dezembro pendente: o cartão fala de dezembro.
  const soCorrente = cartaoFaltaConferir({ itens: [item('1 linha do extrato espera conferência.', '2026-12')], mesRef: '2026-11', temConta: true });
  assert.deepEqual([soCorrente.valor, soCorrente.contexto, soCorrente.link.href], ['1 item', 'dezembro: 1 linha do extrato espera conferência.', '/contas?mes=2026-12']);
  const zero = cartaoFaltaConferir({ itens: [], mesRef: '2026-11', temConta: true });
  assert.equal(zero.valor, 'Tudo conferido');
  assert.equal(zero.contexto, 'novembro');
  assert.equal(cartaoFaltaConferir({ itens: [item('Cadastre e confira suas contas bancárias.')], mesRef: '2026-11', temConta: false }).link.href, '/importar');
});

test('CA4: cartão de gasto: projeção só no mês corrente, link com ?mes só em mês passado', () => {
  const atual = cartaoGasto({ saidas: 515500, projecao: 800000, mes: '2026-12', mesCorrente: '2026-12' });
  assert.deepEqual(atual, { rotulo: 'Você gastou', valor: 'R$\u00a05.155,00', contexto: 'Projeção de fechamento: R$\u00a08.000,00', link: { href: '/para-onde-foi', texto: 'Para onde foi' } });
  const passado = cartaoGasto({ saidas: 12345, projecao: 12345, mes: '2026-11', mesCorrente: '2026-12' });
  assert.equal(passado.valor, 'R$\u00a0123,45');
  assert.equal(passado.contexto, 'Total de saídas de novembro');
  assert.equal(passado.link.href, '/para-onde-foi?mes=2026-11');
});

test('CA4: cartão de falta pagar mostra quanto está vencido', () => {
  const lista = [conta('2026-11-28', 134000), conta('2026-12-31', 5000)];
  const c = cartaoFaltaPagar(contasNoPrazo(lista, '2026-12-22', '2026-12'));
  assert.deepEqual(c, { rotulo: 'Falta pagar', valor: 'R$\u00a01.390,00', contexto: '1 conta vencida: R$\u00a01.340,00', alerta: true, link: { href: '/faturas', texto: 'Ver contas' } });
  const nada = cartaoFaltaPagar(contasNoPrazo([conta('2026-12-31', 5000)], '2026-12-22', '2026-12'));
  assert.equal(nada.contexto, 'Nada vencido');
  assert.equal(nada.alerta, false);
});
