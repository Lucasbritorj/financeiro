import { test, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import type { ContaBancaria } from '@/lib/conciliacao-bancaria';

const { rpc, ler, push } = vi.hoisted(() => ({ rpc: vi.fn(), ler: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push }) }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({
  rpc: (...args: unknown[]) => { const r = rpc(...args); return Object.assign(r, { abortSignal: () => r }); },
  from: () => { const q = { select: () => q, eq: () => q, gt: () => q, order: () => q, limit: () => Promise.resolve({ data: [], error: null }) }; return q; },
}) }));
vi.mock('@/lib/leitura-arquivo', () => ({ lerArquivoImportacao: ler, lerArquivoFatura: vi.fn(), sha256DoArquivo: async () => null }));
import ImportadorCsv from '@/components/importador-csv';
import FeedbackProvider from '@/components/feedback';

const conta = (id: string, nome: string): ContaBancaria => ({ id, nome, saldo_inicial: 0, data_inicial: '2026-01-01', fechado_ate: null, saldo_fechado: null });
const CONTAS = [conta('c1', 'Conta corrente'), conta('c2', 'Poupança')];
const tela = (props: Partial<React.ComponentProps<typeof ImportadorCsv>> = {}) => render(
  <FeedbackProvider><ImportadorCsv categorias={[]} cartoes={[{ id: 'k1', nome: 'Cartão fictício' }]} contas={CONTAS} {...props} /></FeedbackProvider>);
const escolher = (nome: string) => fireEvent.click(screen.getByRole('radio', { name: nome }));
const enviar = (nome = 'extrato.csv') => fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [new File(['x'], nome)] } });

test('CA8-CA10: três opções com nome exato e explicação separada, nenhuma marcada de início', () => {
  tela();
  const grupo = screen.getByRole('group', { name: 'O que você quer enviar?' });
  for (const [nome, explicacao] of [['Extrato do banco', /Nada vira gasto/], ['Fatura do cartão', /cartão e o mês/], ['Outra planilha', /Cria lançamentos direto/]] as const) {
    const r = within(grupo).getByRole('radio', { name: nome });
    expect(r).not.toBeChecked();
    expect(r).toHaveAccessibleDescription(explicacao);
  }
  expect(document.querySelector('input[type=file]')).toBeNull();
});

test('CA8: extrato recebe pela RPC de conta, nunca cria lote, avisa e segue para a conferência do mês com mais linhas', async () => {
  rpc.mockReset(); push.mockReset();
  rpc.mockResolvedValue({ data: {}, error: null });
  const linhas = [{ data: '2026-08-31', valor: -100, descricao: 'A' }, { data: '2026-09-03', valor: -1234, descricao: 'B' }, { data: '2026-09-04', valor: -1000, descricao: 'C' }];
  ler.mockResolvedValue({ linhas, descartadas: 1 });
  tela();
  escolher('Extrato do banco');
  fireEvent.change(screen.getByLabelText('Conta'), { target: { value: 'c2' } });
  enviar();
  await waitFor(() => expect(push).toHaveBeenCalledWith('/contas?conta=c2&mes=2026-09'));
  expect(rpc.mock.calls).toEqual([['importar_extrato_conta', { p_conta_id: 'c2', p_origem: 'CSV', p_linhas: linhas }]]);
  expect(await screen.findByText(/3 linhas lidas; 1 descartadas pelo leitor.*Nenhum gasto foi criado/)).toBeInTheDocument();
});

test('CA8: erro da RPC no extrato fica na tela e não navega', async () => {
  rpc.mockReset(); push.mockReset();
  rpc.mockResolvedValue({ data: null, error: { message: 'Conta fechada neste período.', code: 'FW409' } });
  ler.mockResolvedValue({ linhas: [{ data: '2026-09-03', valor: -1, descricao: 'B' }], descartadas: 0 });
  tela();
  escolher('Extrato do banco');
  enviar();
  expect(await screen.findByRole('alert')).toHaveTextContent(/Conta fechada/);
  expect(push).not.toHaveBeenCalled();
});

test('CA8: arquivo que não pôde ser lido mostra o motivo e o que fazer, sem chamar a RPC', async () => {
  rpc.mockReset(); push.mockReset();
  ler.mockRejectedValue(new Error('PDF digitalizado ou sem texto. Marque “Ler PDF digitalizado com OCR” e tente novamente.'));
  tela();
  escolher('Extrato do banco');
  enviar('extrato.pdf');
  expect(await screen.findByRole('alert')).toHaveTextContent('Falha ao ler "extrato.pdf": PDF digitalizado ou sem texto. Marque “Ler PDF digitalizado com OCR”');
  ler.mockResolvedValue({ linhas: [], descartadas: 0 });
  enviar('vazio.csv');
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Nenhuma linha reconhecida. Confira o formato.'));
  expect(rpc).not.toHaveBeenCalled();
  expect(push).not.toHaveBeenCalled();
});

test('CA8: sem conta cadastrada o cadastro aparece ali e, depois de cadastrar, segue para o arquivo', async () => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: { id: 'nova' }, error: null });
  tela({ contas: [] });
  escolher('Extrato do banco');
  expect(document.querySelector('input[type=file]')).toBeNull();
  fireEvent.change(screen.getByLabelText('Nome da conta'), { target: { value: 'Conta do envio' } });
  fireEvent.change(screen.getByLabelText('Data de início'), { target: { value: '2026-09-01' } });
  fireEvent.click(screen.getByRole('button', { name: 'Cadastrar conta' }));
  expect(await screen.findByLabelText('Arquivo para a conta selecionada')).toBeInTheDocument();
  expect(rpc).toHaveBeenCalledWith('criar_conta_bancaria', { p_nome: 'Conta do envio', p_saldo_inicial: 0, p_data_inicial: '2026-09-01' });
  expect(screen.getByLabelText('Conta')).toHaveValue('nova');
  // Trocar de opção e voltar não pode pedir o cadastro de novo (criaria conta repetida).
  escolher('Fatura do cartão');
  escolher('Extrato do banco');
  expect(screen.queryByLabelText('Nome da conta')).toBeNull();
  expect(screen.getByLabelText('Conta')).toHaveValue('nova');
});

test('CA8: falha ao ler as contas mostra erro na opção de extrato, nunca "sem conta"', () => {
  tela({ contas: null });
  escolher('Extrato do banco');
  expect(screen.getByRole('alert')).toHaveTextContent(/Não foi possível carregar as contas/);
  expect(screen.queryByLabelText('Nome da conta')).not.toBeInTheDocument();
  expect(document.querySelector('input[type=file]')).toBeNull();
});

test('CA9: fatura segue o fluxo atual, com cartão e mês', () => {
  tela();
  escolher('Fatura do cartão');
  expect(screen.getByLabelText('Cartão da fatura')).toBeInTheDocument();
  expect(screen.getByLabelText('Mês da fatura')).toBeInTheDocument();
});

test('CA10: outra planilha avisa que cria lançamentos e manda extrato para a primeira opção', () => {
  tela();
  escolher('Outra planilha');
  expect(screen.getByText(/Esta opção cria lançamentos/)).toBeVisible();
  expect(screen.getByText(/extrato do banco.*Extrato do banco.*duas vezes/i)).toBeVisible();
  expect(screen.getByLabelText(/Arquivo do extrato/)).toBeInTheDocument();
});

test('não troca de opção enquanto o arquivo é lido', async () => {
  rpc.mockReset();
  ler.mockReturnValue(new Promise(() => {}));
  tela();
  escolher('Extrato do banco');
  enviar();
  await waitFor(() => expect(screen.getByRole('radio', { name: 'Fatura do cartão' })).toBeDisabled());
  expect(screen.getByRole('radio', { name: 'Outra planilha' })).toBeDisabled();
});
