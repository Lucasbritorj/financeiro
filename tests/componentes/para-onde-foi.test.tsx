import { expect, test, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { deslocarMes } from "@/lib/insights";
import { mesCorrenteSaoPaulo } from "@/lib/dashboard-dados";

const banco = vi.hoisted(() => ({ tabelas: {} as Record<string, unknown[]>, erro: null as string | null }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (tabela: string) => {
      let cursor = false;
      const q: Record<string, unknown> = {};
      for (const m of ["select", "gte", "lt", "is", "eq", "or", "order", "limit"]) q[m] = () => q;
      q.gt = () => { cursor = true; return q; };
      q.abortSignal = async () => banco.erro === tabela ? { data: null, error: { message: "falha simulada" } } : { data: cursor ? [] : banco.tabelas[tabela] ?? [], error: null };
      return q;
    },
  }),
}));
import Pagina from "@/app/(protegido)/para-onde-foi/page";

const ultimo = deslocarMes(mesCorrenteSaoPaulo(), -1);
const meses = [deslocarMes(ultimo, -2), deslocarMes(ultimo, -1), ultimo];
const lazer = { id: "c1", nome: "Lazer", cor: null, orcamento_mensal: null };
const mov = (id: string, mes: string, valor_total: number, categorias: unknown = lazer) => ({ id, descricao: "BAR", valor_total, tipo: "DESPESA", data_compra: `${mes}-10`, natureza: "CONSUMO", categorias });
const conferidas = () => ({
  vw_movimentos_competencia: [mov("1", meses[0], 10000), mov("2", meses[1], 40000), mov("3", meses[2], 70000), mov("4", meses[2], 5000, null)],
  contas_bancarias: [{ id: "a", nome: "Conta A", data_inicial: "2020-01-01", fechado_ate: "2099-01-31" }],
});

test("CA7/CA8/CA9: totais, corte em reais e meses conferidos", async () => {
  banco.erro = null; banco.tabelas = conferidas();
  render(await Pagina());
  const totais = screen.getByRole("region", { name: "Total por mês" });
  expect(within(totais).getAllByText("conferido")).toHaveLength(3);
  expect(within(totais).getByText(/750,00/)).toBeVisible();
  const cortes = screen.getByRole("region", { name: "Onde cortar" });
  expect(within(cortes).getByRole("heading", { name: "Lazer" })).toBeVisible();
  expect(within(cortes).getAllByText(/300,00/).length).toBeGreaterThan(0);
  expect(within(cortes).queryByText(/Prévia/)).toBeNull();
});

test("CA9/CA10: lançamento sem conta gera prévia e sem categoria leva à classificação", async () => {
  banco.erro = null;
  banco.tabelas = { ...conferidas(), vw_lancamentos_sem_conta: [
    { id: "s1", data: `${ultimo}-10`, competencia: `${ultimo}-10`, em_aberto: false, valor_total: 5000, tipo: "DESPESA", forma_pagamento: "PIX" },
    { id: "s2", data: `${ultimo}-11`, competencia: `${ultimo}-11`, em_aberto: false, valor_total: 1234, tipo: "DESPESA", forma_pagamento: "DINHEIRO" }] };
  render(await Pagina());
  expect(screen.getAllByText("parcial")).toHaveLength(1);
  expect(screen.getByText(/Prévia: há mês parcial/)).toBeVisible();
  expect(screen.getByText(/12,34 foram lançados em dinheiro vivo/)).toBeVisible();
  const link = screen.getByRole("link", { name: "Classificar estes gastos" }).getAttribute("href")!;
  expect(link).toContain("categoria=sem");
  expect(link).toContain(`ate=${ultimo}-`);
  expect(link).not.toContain("de=");
  expect(screen.getByRole("link", { name: "Categorizar com ajuda da IA" })).toHaveAttribute("href", "/categorias/sugestoes");
});

test("sem dados orienta a importar; mês futuro volta ao último completo", async () => {
  banco.erro = null; banco.tabelas = {};
  render(await Pagina({ searchParams: Promise.resolve({ mes: "2099-01" }) }));
  expect(screen.getByText(/Nenhum gasto nestes três meses/)).toBeVisible();
  expect(screen.getByRole("link", { name: "Mês anterior" })).toHaveAttribute("href", `/para-onde-foi?mes=${meses[1]}`);
});

test("erro de consulta não vira zero", async () => {
  banco.tabelas = conferidas(); banco.erro = "vw_lancamentos_sem_conta";
  await expect(Pagina()).rejects.toThrow("falha simulada");
});

test("CA8: mês sem gasto lançado fica fora da média, e a tela diz quais entraram", async () => {
  banco.erro = null;
  banco.tabelas = { ...conferidas(), vw_movimentos_competencia: [mov("1", meses[0], 10000), mov("3", meses[2], 70000)] };
  render(await Pagina());
  const cortes = screen.getByRole("region", { name: "Onde cortar" });
  expect(within(cortes).getAllByText(/300,00/).length).toBeGreaterThan(0);
  expect(within(cortes).getByText(/Médias calculadas só com os meses que têm gasto lançado/)).toBeVisible();
});

test("CA8: com um só mês lançado, a tela avisa que não separa parcela nem conta fixa", async () => {
  banco.erro = null;
  banco.tabelas = { ...conferidas(), vw_movimentos_competencia: [mov("1", meses[2], 70000)] };
  render(await Pagina());
  expect(within(screen.getByRole("region", { name: "Onde cortar" })).getByText(/Com um só mês não dá para separar parcela e conta fixa/)).toBeVisible();
});
