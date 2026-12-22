import { beforeEach, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const banco = vi.hoisted(() => ({ tabelas: {} as Record<string, unknown[]>, erro: null as string | null }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (tabela: string) => {
      let cursor = false;
      const resposta = () => banco.erro === tabela ? { data: null, error: { message: "falha simulada" } } : { data: cursor ? [] : banco.tabelas[tabela] ?? [], error: null };
      const q: Record<string, unknown> = {};
      for (const m of ["select", "is", "eq", "in", "order", "limit"]) q[m] = () => q;
      q.gt = () => { cursor = true; return q; };
      q.abortSignal = async () => resposta();
      q.then = (ok: (v: unknown) => unknown, falha: (e: unknown) => unknown) => Promise.resolve(resposta()).then(ok, falha);
      return q;
    },
  }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ rpc: vi.fn() }) }));
import Pagina from "@/app/(protegido)/categorias/sugestoes/page";

const cats = [{ id: "c1", nome: "Mercado", tipo: "DESPESA" }, { id: "c2", nome: "Salário", tipo: "RECEITA" }];
const gasto = (id: string, descricao: string, forma_pagamento: string, valor_total = 1000) => ({ id, descricao, valor_total, forma_pagamento });
beforeEach(() => { banco.erro = null; banco.tabelas = {}; });

test("lista só compras no cartão e deixa Pix e transferência de fora do texto", async () => {
  banco.tabelas = { categorias: cats, transacoes_origem: [
    gasto("1", "PADARIA ESTRELA 03/06", "CREDITO"),
    gasto("2", "PIX ENVIADO Maria da Silva", "DEBITO", 50000),
    gasto("3", "Compra no débito Mercado Sol", "DEBITO"),
    gasto("4", "TRANSFERENCIA Joao", "CREDITO"),
  ] };
  render(await Pagina());
  const texto = (screen.getByLabelText("Texto para colar no Claude") as HTMLTextAreaElement).value;
  expect(texto).toContain("PADARIA ESTRELA");
  expect(texto).toContain("MERCADO SOL");
  expect(texto).not.toMatch(/MARIA|JOAO/);
  expect(texto).toContain('["Mercado"]');
});

test("erro de consulta sobe e não vira lista vazia", async () => {
  banco.tabelas = { categorias: cats };
  banco.erro = "transacoes_origem";
  await expect(Pagina()).rejects.toThrow("falha simulada");
  banco.erro = "categorias";
  await expect(Pagina()).rejects.toThrow("falha simulada");
});

test("sem categoria nenhuma, oferece criar as padrão", async () => {
  render(await Pagina());
  expect(screen.getByRole("button", { name: "Criar categorias padrão" })).toBeVisible();
});

test("sem categoria de despesa, manda criar uma", async () => {
  banco.tabelas = { categorias: [cats[1]] };
  render(await Pagina());
  expect(screen.getByText(/Falta ao menos uma categoria de despesa/)).toBeVisible();
});

test("sem gasto, explica e leva a Enviar arquivo", async () => {
  banco.tabelas = { categorias: cats };
  render(await Pagina());
  expect(screen.getByText(/Não há compras no cartão sem categoria/)).toBeVisible();
  expect(screen.getByRole("link", { name: "Enviar arquivo" })).toHaveAttribute("href", "/importar");
});

test("CA5: a página lê as regras ativas e avisa quando uma delas já cobre o lugar", async () => {
  const u = userEvent.setup();
  banco.tabelas = { categorias: cats, transacoes_origem: [gasto("1", "PADARIA ESTRELA", "CREDITO")], regras_categorizacao: [{ id: "r1", padrao: "padaria", categoria_id: "c1", prioridade: 100 }] };
  render(await Pagina());
  await u.click(screen.getByLabelText("Cole a resposta do Claude"));
  await u.paste('[{"n":1,"lugar":"PADARIA ESTRELA","categoria":"Mercado"}]');
  await u.click(screen.getByRole("button", { name: "Conferir resposta" }));
  expect(await screen.findByText(/Já existe uma regra que leva os próximos gastos para Mercado/)).toBeVisible();
  banco.erro = "regras_categorizacao";
  await expect(Pagina()).rejects.toThrow("falha simulada");
});
