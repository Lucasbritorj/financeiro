import { expect, test, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import RevisaoConciliacao from "@/components/revisao-conciliacao";
import type { DetalheConta } from "@/lib/conciliacao-bancaria";

const linha = { id: "l1", data: "2026-10-08", descricao: "PAGTO IMOBILIARIA", valor: -85000, movimento_id: null, ignorada: false, ambigua: false, origem: "OFX", motivo_sem_nova: null as string | null };
const detalhe = (extra: Partial<DetalheConta>): DetalheConta => ({
  conta: { id: "a", nome: "Conta", saldo_inicial: 0, data_inicial: "2026-09-01", fechado_ate: null, saldo_fechado: null },
  saldo: 0, linhas: [linha], movimentos: [], candidatos: [], faturas: [], historico: [], sem_conta: [], sem_conta_total: 0, ...extra,
});

test("CA5: a tela mostra o motivo do banco e só oferece registrar nova quando ele não existe", () => {
  const { rerender } = render(<RevisaoConciliacao detalhe={detalhe({})} atualizar={vi.fn()} />);
  expect(screen.getByRole("option", { name: "Registrar nova despesa" })).toBeInTheDocument();
  rerender(<RevisaoConciliacao detalhe={detalhe({ linhas: [{ ...linha, motivo_sem_nova: "Há boleto em aberto com este valor." }] })} atualizar={vi.fn()} />);
  expect(screen.queryByRole("option", { name: "Registrar nova despesa" })).toBeNull();
  expect(screen.getByText(/Há boleto em aberto com este valor\./)).toBeVisible();
  expect(screen.getByText(/outro gasto de igual valor/)).toBeVisible();
});

test("CA5: lançamento de mês anterior aparece com a data e o excedente é avisado", () => {
  const solto = { id: "s", descricao: "Solto de setembro", valor_total: 777, tipo: "DESPESA", forma_pagamento: "PIX", data: "2026-09-15" };
  render(<RevisaoConciliacao detalhe={detalhe({ sem_conta: [solto], sem_conta_total: 4 })} atualizar={vi.fn()} />);
  const lista = screen.getByRole("region", { name: "Lançamentos sem conta" });
  expect(within(lista).getByText(/15\/09\/2026 · Solto de setembro/)).toBeVisible();
  expect(within(lista).getByText(/E mais 3/)).toBeVisible();
});

test("CA1b: boletos mensais de mesmo valor se distinguem pelo vencimento, o mais próximo primeiro", () => {
  const boleto = { descricao: "Escola", valor_total: 85000, tipo: "DESPESA", natureza: "CONSUMO", data_compra: "2026-12-21" };
  render(<RevisaoConciliacao detalhe={detalhe({ candidatos: [{ ...boleto, id: "set", data_vencimento: "2026-09-10" }, { ...boleto, id: "out", data_vencimento: "2026-10-10" }] })} atualizar={vi.fn()} />);
  expect(screen.getAllByRole("option", { name: /^Vincular/ }).map((o) => o.textContent)).toEqual([
    "Vincular: Escola · vence em 10/10/2026", "Vincular: Escola · vence em 10/09/2026",
  ]);
});
