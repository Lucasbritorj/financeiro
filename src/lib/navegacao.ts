// Mapa do menu: 5 áreas, cada uma com suas telas em abas. Puro (sem I/O) para
// o cabeçalho, as abas e a barra inferior concordarem sobre "onde estou".
// /importar não pertence a área: é o botão "Enviar arquivo".

export type Aba = { href: string; rotulo: string };
export type Area = { href: string; rotulo: string; abas: Aba[] };

function area(rotulo: string, abas: Aba[]): Area {
  return { rotulo, href: abas[0].href, abas };
}

export const AREAS: Area[] = [
  area("Início", [{ href: "/dashboard", rotulo: "Início" }]),
  area("Lançamentos", [
    { href: "/transacoes", rotulo: "Transações" },
    { href: "/assinaturas", rotulo: "Assinaturas" },
    { href: "/categorias", rotulo: "Categorias" },
  ]),
  area("Contas", [
    { href: "/contas", rotulo: "Contas bancárias" },
    { href: "/cartoes", rotulo: "Cartões" },
    { href: "/faturas", rotulo: "Contas a pagar" },
  ]),
  area("Para onde foi", [
    { href: "/para-onde-foi", rotulo: "Para onde foi" },
    { href: "/analise", rotulo: "Análise" },
  ]),
  area("Planejar", [
    { href: "/planejamento", rotulo: "Planejamento" },
    { href: "/orcamentos", rotulo: "Orçamentos" },
    { href: "/cofrinhos", rotulo: "Cofrinhos" },
  ]),
];

/** Pathname igual ao href ou dentro dele ("/contas/x"); "/contas-x" não conta. */
export function noCaminho(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Área e aba da tela atual; null para /importar e endereços fora do mapa. */
export function localizar(pathname: string): { area: Area; aba: Aba } | null {
  for (const a of AREAS) {
    const aba = a.abas.find((t) => noCaminho(pathname, t.href));
    if (aba) return { area: a, aba };
  }
  return null;
}
