import { test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import FeedbackProvider from "@/components/feedback";

vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ rpc: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { default: NovoLancamento } = await import("@/components/novo-lancamento");

function montar() {
  render(
    <FeedbackProvider>
      <NovoLancamento cartoes={[{ id: "c1", nome: "Nubank" }]} categorias={[]}>
        <a href="/transacoes/exportar">Exportar CSV</a>
      </NovoLancamento>
    </FeedbackProvider>,
  );
  return userEvent.setup();
}

const botao = () => screen.getByRole("button", { name: "Novo lançamento" });
// O formulário fica montado e escondido (hidden), então só aparece na árvore quando aberto.
const formulario = () => screen.queryByRole("form", { name: "Nova transação" });

test("abre fechado: formulário fora da árvore, botão com aria-expanded=false", () => {
  montar();
  expect(botao()).toHaveAttribute("aria-expanded", "false");
  expect(formulario()).toBeNull();
  expect(screen.getByRole("link", { name: "Exportar CSV" })).toBeInTheDocument();
});

test("clicar abre o formulário e põe o foco no primeiro campo (Tipo)", async () => {
  const user = montar();
  await user.click(botao());
  expect(botao()).toHaveAttribute("aria-expanded", "true");
  expect(formulario()).toBeInTheDocument();
  expect(screen.getByLabelText("Tipo")).toHaveFocus();
  expect(botao().getAttribute("aria-controls")).toBe(formulario()!.parentElement!.id);
});

test("Esc dentro do formulário fecha e devolve o foco ao botão", async () => {
  const user = montar();
  await user.click(botao());
  await user.click(screen.getByLabelText(/Descrição/));
  await user.keyboard("{Escape}");
  expect(formulario()).toBeNull();
  expect(botao()).toHaveAttribute("aria-expanded", "false");
  expect(botao()).toHaveFocus();
});

test("clicar de novo no botão também fecha", async () => {
  const user = montar();
  await user.click(botao());
  await user.click(botao());
  expect(formulario()).toBeNull();
});

test("fechar não perde o que foi digitado: ao reabrir o valor continua", async () => {
  const user = montar();
  await user.click(botao());
  await user.type(screen.getByLabelText(/Descrição/), "Mercado");
  await user.type(screen.getByLabelText(/^Valor/), "89,90");
  await user.keyboard("{Escape}");
  await user.click(botao());
  expect(screen.getByLabelText(/Descrição/)).toHaveValue("Mercado");
  expect(screen.getByLabelText(/^Valor/)).toHaveValue("89,90");
});
