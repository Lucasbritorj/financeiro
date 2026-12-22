import { test } from "node:test";
import assert from "node:assert/strict";
import { AREAS, localizar } from "../../src/lib/navegacao.ts";

test("AREAS: 5 áreas na ordem do menu, cada uma apontando para a primeira aba", () => {
  assert.deepEqual(
    AREAS.map((a) => a.rotulo),
    ["Início", "Lançamentos", "Contas", "Para onde foi", "Planejar"],
  );
  for (const a of AREAS) assert.equal(a.href, a.abas[0].href);
});

test("AREAS: os 12 endereços e rótulos de aba, na ordem da spec", () => {
  assert.deepEqual(
    AREAS.flatMap((a) => a.abas.map((t) => `${t.href}|${t.rotulo}`)),
    [
      "/dashboard|Início",
      "/transacoes|Transações",
      "/assinaturas|Assinaturas",
      "/categorias|Categorias",
      "/contas|Contas bancárias",
      "/cartoes|Cartões",
      "/faturas|Contas a pagar",
      "/para-onde-foi|Para onde foi",
      "/analise|Análise",
      "/planejamento|Planejamento",
      "/orcamentos|Orçamentos",
      "/cofrinhos|Cofrinhos",
    ],
  );
});

const ESPERADO: [string, string, string][] = [
  ["/dashboard", "Início", "/dashboard"],
  ["/transacoes", "Lançamentos", "/transacoes"],
  ["/assinaturas", "Lançamentos", "/assinaturas"],
  ["/categorias", "Lançamentos", "/categorias"],
  ["/contas", "Contas", "/contas"],
  ["/cartoes", "Contas", "/cartoes"],
  ["/faturas", "Contas", "/faturas"],
  ["/para-onde-foi", "Para onde foi", "/para-onde-foi"],
  ["/analise", "Para onde foi", "/analise"],
  ["/planejamento", "Planejar", "/planejamento"],
  ["/orcamentos", "Planejar", "/orcamentos"],
  ["/cofrinhos", "Planejar", "/cofrinhos"],
];

for (const [caminho, area, aba] of ESPERADO) {
  test(`localizar(${caminho}) cai em ${area}`, () => {
    const r = localizar(caminho);
    assert.equal(r?.area.rotulo, area);
    assert.equal(r?.aba.href, aba);
  });
}

test("localizar: subcaminho com barra pertence à mesma aba", () => {
  assert.equal(localizar("/transacoes/exportar")?.aba.href, "/transacoes");
  assert.equal(localizar("/contas/abc")?.area.rotulo, "Contas");
});

test("localizar: prefixo sem barra não confunde (/contas-x, /transacoesx)", () => {
  assert.equal(localizar("/contas-x"), null);
  assert.equal(localizar("/transacoesx"), null);
});

test("localizar: /importar e desconhecidos ficam sem área", () => {
  assert.equal(localizar("/importar"), null);
  assert.equal(localizar("/"), null);
});
