import { test, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
import FeedbackProvider from '@/components/feedback';
import CartoesInicio from '@/components/dashboard/cartoes-inicio';
import ContasAPagarInicio from '@/components/dashboard/contas-a-pagar';
import GastosPorCategoria from '@/components/dashboard/gastos-por-categoria';
import CarteiraCaixa from '@/components/dashboard/carteira-caixa';

const gasto = { ok: true as const, cartao: { rotulo: 'Você gastou', valor: 'R$ 5.155,00', contexto: 'Projeção de fechamento: R$ 8.000,00', link: { href: '/para-onde-foi', texto: 'Para onde foi' } } };
const pagar = { ok: true as const, cartao: { rotulo: 'Falta pagar', valor: 'R$ 3.960,00', contexto: '3 contas vencidas: R$ 2.000,00', alerta: true, link: { href: '/faturas', texto: 'Ver contas' } } };
const conferir = { ok: true as const, cartao: { rotulo: 'Falta conferir', valor: '2 itens', contexto: 'novembro: Conferir extrato de Conta A.', link: { href: '/contas', texto: 'Conferir' } } };

test('CA4: três cartões são regiões com nome exato, cada um com valor, contexto e link', () => {
  render(<CartoesInicio cartoes={[gasto, pagar, conferir]} />);
  const g = screen.getByRole('region', { name: 'Você gastou' });
  expect(g).toHaveTextContent('R$ 5.155,00');
  expect(g).toHaveTextContent('Projeção de fechamento');
  expect(within(g).getByRole('link', { name: /Para onde foi/ })).toHaveAttribute('href', '/para-onde-foi');
  expect(screen.getByRole('region', { name: 'Falta pagar' })).toHaveTextContent('3 contas vencidas');
  expect(within(screen.getByRole('region', { name: 'Falta conferir' })).getByRole('link', { name: /Conferir/ })).toHaveAttribute('href', '/contas');
});

test('CA4: consulta que falhou mostra Indisponível só naquele cartão, nunca R$ 0,00', () => {
  render(<CartoesInicio cartoes={[gasto, { ok: false, rotulo: 'Falta pagar', mensagem: 'Não foi possível ler as contas a pagar.', link: { href: '/faturas', texto: 'Ver contas' } }, conferir]} />);
  const c = screen.getByRole('region', { name: 'Falta pagar' });
  expect(c).toHaveTextContent('Indisponível');
  expect(within(c).getByRole('alert')).toHaveTextContent('Não foi possível ler as contas a pagar.');
  expect(c).not.toHaveTextContent('R$');
  expect(screen.getByRole('region', { name: 'Você gastou' })).toHaveTextContent('R$ 5.155,00');
  expect(screen.getByRole('region', { name: 'Falta conferir' })).not.toHaveTextContent('Indisponível');
});

const conta = (descricao: string, valor: number, data_vencimento: string) => ({ tipo: 'BOLETO', origem_id: descricao, transacao_id: null, descricao, competencia: '2026-12-01', data_vencimento, status: 'A_PAGAR', valor });

test('CA6: Contas a pagar é uma região com o total, só o vencido e o mês, e atalho para todas', () => {
  render(<FeedbackProvider><ContasAPagarInicio contas={[conta('Internet', 12000, '2026-12-28'), conta('Luz', 15000, '2026-11-28')]} total={27000} hoje="2026-12-22" /></FeedbackProvider>);
  const r = screen.getByRole('region', { name: 'Contas a pagar' });
  expect(r).toHaveTextContent('R$ 270,00');
  expect(within(r).getByText('Luz')).toBeInTheDocument();
  expect(within(r).getByText(/venceu/)).toBeInTheDocument();
  expect(within(r).getByRole('link', { name: 'Ver todas' })).toHaveAttribute('href', '/faturas');
});

test('falha na lista de contas aparece na seção, sem total', () => {
  render(<ContasAPagarInicio contas={null} total={0} hoje="2026-12-22" />);
  const r = screen.getByRole('region', { name: 'Contas a pagar' });
  expect(within(r).getByRole('alert')).toHaveTextContent('Indisponível');
  expect(r).not.toHaveTextContent('R$');
});

test('CA6: gastos por categoria em barras, do maior para o menor, com valor e percentual em texto', () => {
  const cat = (nome: string, gasto: number, cor: string | null) => ({ id: nome, nome, cor, gasto, orcamento: null });
  render(<GastosPorCategoria categorias={[cat('Lazer', 2500, '#112233'), cat('Moradia', 7500, null)]} />);
  const itens = within(screen.getByRole('region', { name: 'Gastos por categoria' })).getAllByRole('listitem');
  expect(itens.map((i) => i.querySelector('a')?.textContent)).toEqual(['Moradia', 'Lazer']);
  expect(itens[0]).toHaveTextContent('R$ 75,00');
  expect(itens[0]).toHaveTextContent('75%');
  expect(itens[1]).toHaveTextContent('25%');
  expect(itens[0].querySelector('.envelope-trilha > i')).toHaveStyle({ width: '75%', background: 'var(--grafite)' });
});

test('gastos por categoria mantêm o limite do orçamento e avisam a partir de 80% e quando estoura', () => {
  const cat = (nome: string, gasto: number, orcamento: number | null) => ({ id: nome, nome, cor: null, gasto, orcamento });
  render(<GastosPorCategoria categorias={[cat('Mercado', 9000, 10000), cat('Lazer', 7999, 10000), cat('Moradia', 10001, 10000), cat('Outros', 100, null)]} />);
  const item = (nome: string) => screen.getByRole('link', { name: nome }).closest('li')!;
  expect(item('Mercado')).toHaveTextContent(/80% ou mais do orçamento.*R\$\s90,00 de R\$\s100,00/);
  expect(item('Lazer')).not.toHaveTextContent('orçamento');
  expect(item('Moradia')).toHaveTextContent('estourou o orçamento');
  expect(item('Outros')).not.toHaveTextContent(' de ');
});

test('carteira que falhou ao carregar mostra erro e não saldo zero', () => {
  render(<CarteiraCaixa carteira={null} />);
  expect(screen.getByRole('alert')).toHaveTextContent(/Indisponível/);
  expect(screen.queryByText(/R\$/)).not.toBeInTheDocument();
});
