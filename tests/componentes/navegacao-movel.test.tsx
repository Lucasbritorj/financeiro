import { test, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";

const m = vi.hoisted(() => ({ pathname: "/cofrinhos" }));
vi.mock("next/navigation", () => ({ usePathname: () => m.pathname }));

const { AreasTopo, AreasInferior, AbasArea } = await import("@/components/navegacao-areas");

beforeEach(() => {
  m.pathname = "/cofrinhos";
});

// Sem CSS no jsdom as duas barras existem; no navegador só uma é exibida.
test("topo e barra inferior expõem as 5 áreas sob o mesmo nome 'Áreas'", () => {
  render(
    <>
      <AreasTopo />
      <AreasInferior />
    </>,
  );
  const navs = screen.getAllByRole("navigation", { name: "Áreas" });
  expect(navs).toHaveLength(2);
  for (const nav of navs) {
    expect(within(nav).getAllByRole("link")).toHaveLength(5);
    expect(within(nav).getByRole("link", { name: "Início" })).toHaveAttribute("href", "/dashboard");
    expect(within(nav).getByRole("link", { name: "Lançamentos" })).toHaveAttribute("href", "/transacoes");
    expect(within(nav).getByRole("link", { name: "Contas" })).toHaveAttribute("href", "/contas");
    expect(within(nav).getByRole("link", { name: "Para onde foi" })).toHaveAttribute("href", "/para-onde-foi");
    expect(within(nav).getByRole("link", { name: "Planejar" })).toHaveAttribute("href", "/planejamento");
  }
});

test("tela que é aba da área marca a área com aria-current=true", () => {
  render(<AreasTopo />);
  expect(screen.getByRole("link", { name: "Planejar" })).toHaveAttribute("aria-current", "true");
  expect(screen.getByRole("link", { name: "Contas" })).not.toHaveAttribute("aria-current");
});

test("a própria tela da área recebe aria-current=page", () => {
  m.pathname = "/planejamento";
  render(<AreasInferior />);
  expect(screen.getByRole("link", { name: "Planejar" })).toHaveAttribute("aria-current", "page");
});

test("/importar não marca nenhuma área", () => {
  m.pathname = "/importar";
  render(<AreasTopo />);
  for (const link of screen.getAllByRole("link")) expect(link).not.toHaveAttribute("aria-current");
});

test("abas da área atual: nav 'Telas de Planejar' e aba ativa com aria-current=page", () => {
  render(<AbasArea />);
  const nav = screen.getByRole("navigation", { name: "Telas de Planejar" });
  const links = within(nav).getAllByRole("link");
  expect(links.map((l) => l.textContent)).toEqual(["Planejamento", "Orçamentos", "Cofrinhos"]);
  expect(screen.getByRole("link", { name: "Cofrinhos" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: "Orçamentos" })).not.toHaveAttribute("aria-current");
  expect(screen.queryByRole("tab")).toBeNull();
});

test("área de uma aba só (Início) e /importar não mostram abas", () => {
  m.pathname = "/dashboard";
  const { rerender } = render(<AbasArea />);
  expect(screen.queryByRole("navigation")).toBeNull();
  m.pathname = "/importar";
  rerender(<AbasArea />);
  expect(screen.queryByRole("navigation")).toBeNull();
});
