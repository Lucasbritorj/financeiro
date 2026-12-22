import { test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const m = vi.hoisted(() => ({ pathname: "/dashboard" }));
vi.mock("next/navigation", () => ({ usePathname: () => m.pathname }));

const MenuConta = (await import("@/components/menu-conta")).default;

beforeEach(() => {
  m.pathname = "/dashboard";
});

// Função (não elemento): cada chamada cria um elemento novo, senão o rerender não renderiza.
const ui = () => (
  <>
    <p>fora do menu</p>
    <MenuConta email="pessoa.com.um.nome.muito.longo@exemplo.com.br">
      <button type="button">Sair</button>
    </MenuConta>
  </>
);
function montar() {
  return render(ui());
}

function resumo() {
  return screen.getByLabelText("Minha conta");
}
function detalhes() {
  return resumo().closest("details") as HTMLDetailsElement;
}
async function abrir(user: ReturnType<typeof userEvent.setup>) {
  await user.click(resumo());
  await waitFor(() => expect(detalhes().open).toBe(true));
}

test("o resumo se chama 'Minha conta' e o e-mail e o Sair ficam dentro do menu", () => {
  montar();
  expect(resumo().tagName).toBe("SUMMARY");
  expect(detalhes().open).toBe(false);
  expect(detalhes()).toContainElement(screen.getByText("pessoa.com.um.nome.muito.longo@exemplo.com.br"));
  expect(detalhes()).toContainElement(screen.getByRole("button", { name: "Sair" }));
});

test("Esc fecha o menu e devolve o foco ao resumo", async () => {
  const user = userEvent.setup();
  montar();
  await abrir(user);
  screen.getByRole("button", { name: "Sair" }).focus();
  await user.keyboard("{Escape}");
  expect(detalhes().open).toBe(false);
  expect(resumo()).toHaveFocus();
});

test("clicar fora fecha; clicar dentro mantém aberto", async () => {
  const user = userEvent.setup();
  montar();
  await abrir(user);
  fireEvent.pointerDown(screen.getByRole("button", { name: "Sair" }));
  expect(detalhes().open).toBe(true);
  fireEvent.pointerDown(screen.getByText("fora do menu"));
  expect(detalhes().open).toBe(false);
});

test("navegar para outra tela fecha o menu", async () => {
  const user = userEvent.setup();
  const { rerender } = montar();
  await abrir(user);
  m.pathname = "/transacoes";
  rerender(ui());
  expect(detalhes().open).toBe(false);
});
