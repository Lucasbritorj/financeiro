import { expect, test, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { deslocarMes, nomeMes, resumoDoMes } from "@/lib/insights";
import { mesCorrenteSaoPaulo } from "@/lib/dashboard-dados";
const mocks = vi.hoisted(() => ({ select: vi.fn(), analisar: vi.fn(), from: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: (t:string)=>{mocks.from(t);return {select:mocks.select};}, rpc: mocks.rpc }) }));
vi.mock("@/lib/analise", async (original) => ({ ...(await original<typeof import("@/lib/analise")>()), analisarFinancas: mocks.analisar }));
import AnalisePage from "@/app/(protegido)/analise/page";

test("a página preserva natureza na consulta e nos cálculos", async () => {
  const linhas = [
    { id: "1", descricao: "Compra", valor_total: 10000, tipo: "DESPESA", data_compra: "2026-10-01", natureza: "CONSUMO", categorias: null },
    { id: "2", descricao: "Quitação", valor_total: 10000, tipo: "DESPESA", data_compra: "2026-10-02", natureza: "LIQUIDACAO_FATURA", categorias: null },
  ];
  let chamadas = 0;
  const builder = { gte: () => builder, gt: () => builder, lt: () => builder, order: () => builder, limit: () => builder,
    abortSignal: async () => ({ data: chamadas++ === 0 ? linhas : [], error: null }),
    then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: linhas, error: null }).then(resolve),
  };
  mocks.select.mockReturnValue(builder);
  mocks.analisar.mockReturnValue([]);
  render(await AnalisePage());
  expect(screen.getByRole("heading", { name: "Análise" })).toBeVisible();
  expect(mocks.select.mock.calls[0][0]).toContain("natureza");
  expect(mocks.from).toHaveBeenCalledWith('vw_movimentos_competencia');
  expect(resumoDoMes(mocks.analisar.mock.calls[0][0], "2026-10").saidas).toBe(10000);
});

test('CA11: mês escolhido navega dentro de Análise',async()=>{
 const q={gte:()=>q,gt:()=>q,lt:()=>q,order:()=>q,limit:()=>q,abortSignal:async()=>({data:[],error:null})};
 mocks.select.mockReturnValue(q);mocks.analisar.mockReturnValue([]);
 render(await AnalisePage({searchParams:Promise.resolve({mes:'2026-09'})}));
 expect(screen.getByRole('link',{name:'Mês anterior'})).toHaveAttribute('href','/analise?mes=2026-08');
});

// --- Resumo para a IA (CA7 a CA11) -------------------------------------------------
type Linha = Record<string, unknown>;
const CAT = { id: "c1", nome: "Mercado", cor: null, orcamento_mensal: 50000 };
const MOVIMENTOS: Linha[] = [
  { id: "01", descricao: "Padaria da Esquina Ltda", valor_total: 30000, tipo: "DESPESA", data_compra: "2026-07-10", natureza: "CONSUMO", categorias: CAT },
  { id: "02", descricao: "Padaria da Esquina Ltda", valor_total: 40000, tipo: "DESPESA", data_compra: "2026-10-05", natureza: "CONSUMO", categorias: CAT },
  { id: "03", descricao: "Padaria da Esquina Ltda", valor_total: 123456, tipo: "DESPESA", data_compra: "2026-11-05", natureza: "CONSUMO", categorias: CAT },
  { id: "04", descricao: "Salario Empresa Alfa", valor_total: 400000, tipo: "RECEITA", data_compra: "2026-11-05", natureza: "CONSUMO", categorias: null },
];
/** Banco falso que honra o filtro de data e a paginação por cursor. */
function bancoFalso(tabelas: Record<string, Linha[] | string>, previsao: { data: unknown; error: unknown } = { data: { caixa: 100000, reservado: 0, eventos: [] }, error: null }) {
  mocks.select.mockImplementation(() => {
    const tabela = String(mocks.from.mock.lastCall?.[0]);
    const filtros: Array<(l: Linha) => boolean> = [];
    let depois = false;
    const b = {
      gte: (c: string, v: string) => { if (c === "data_compra") filtros.push((l) => String(l[c]) >= v); return b; },
      lt: (c: string, v: string) => { if (c === "data_compra") filtros.push((l) => String(l[c]) < v); return b; },
      gt: () => { depois = true; return b; },
      is: () => b, eq: () => b, or: () => b, order: () => b, limit: () => b,
      abortSignal: async () => {
        const dados = tabelas[tabela] ?? [];
        if (typeof dados === "string") return { data: null, error: { message: dados } };
        return { data: depois ? [] : dados.filter((l) => filtros.every((f) => f(l))), error: null };
      },
    };
    return b;
  });
  mocks.rpc.mockReturnValue({ abortSignal: async () => previsao });
  mocks.analisar.mockReturnValue([]);
}
const tabelasUsadas = () => new Set(mocks.from.mock.calls.map((c) => c[0]));

test("CA9: com gasto no mês há o botão, e as consultas extras não rodam antes do clique", async () => {
  bancoFalso({ vw_movimentos_competencia: MOVIMENTOS });
  render(await AnalisePage({ searchParams: Promise.resolve({ mes: "2026-11" }) }));
  expect(screen.getByRole("link", { name: "Resumo para a IA" })).toHaveAttribute("href", "/analise?mes=2026-11&resumo=1");
  expect([...tabelasUsadas()]).toEqual(["vw_movimentos_competencia"]);
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect(screen.queryByRole("textbox")).toBeNull();
});

test("CA7 e CA8: mostra o texto inteiro, já em reais, sem descrição de lançamento, e a frase educativa", async () => {
  bancoFalso({ vw_movimentos_competencia: MOVIMENTOS });
  render(await AnalisePage({ searchParams: Promise.resolve({ mes: "2026-11", resumo: "1" }) }));
  const texto = (screen.getByRole("textbox", { name: /Texto do resumo/ }) as HTMLTextAreaElement).value;
  expect(texto).toContain("RESUMO DO MÊS PARA ANÁLISE: novembro de 2026");
  expect(texto).toContain("Saídas: R$ 1.234,56");
  expect(texto).toContain("Entradas: R$ 4.000,00");
  // O histórico lê além da janela de 4 meses da Análise: julho aparece, setembro é mês sem dado.
  expect(texto).toContain("julho de 2026 (PARCIAL): saídas R$ 300,00, sem renda lançada");
  expect(texto).toContain("setembro de 2026: sem dados no app");
  // Mês encerrado, mas sem extrato nem conta: também é parcial.
  expect(texto).toContain("novembro de 2026 (PARCIAL: falta conferir extrato ou fatura)");
  expect(texto).toContain("Nenhuma conta cadastrada");
  expect(texto).toContain("Menor saldo no período: R$ 1.000,00");
  expect(texto).not.toContain("Padaria");
  expect(texto).not.toContain("Alfa");
  expect(screen.getByText(/não é recomendação de investimento/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Copiar texto" })).toBeEnabled();
  expect(screen.queryByRole("link", { name: "Resumo para a IA" })).toBeNull();
});

test("CA9: a previsão que falha vira 'Previsão indisponível' e o resto do texto segue", async () => {
  bancoFalso({ vw_movimentos_competencia: MOVIMENTOS }, { data: null, error: { message: "Rede" } });
  render(await AnalisePage({ searchParams: Promise.resolve({ mes: "2026-11", resumo: "1" }) }));
  const texto = (screen.getByRole("textbox", { name: /Texto do resumo/ }) as HTMLTextAreaElement).value;
  expect(texto).toContain("Previsão indisponível");
  expect(texto).toContain("Saídas: R$ 1.234,56");
});

test("falha em outra consulta do resumo mostra alerta claro e a Análise continua", async () => {
  bancoFalso({ vw_movimentos_competencia: MOVIMENTOS, contas_bancarias: "falha de rede" });
  render(await AnalisePage({ searchParams: Promise.resolve({ mes: "2026-11", resumo: "1" }) }));
  expect(within(screen.getByRole("alert")).getByText(/Não foi possível montar o resumo/)).toBeVisible();
  expect(screen.getByRole("heading", { name: "Análise" })).toBeVisible();
  expect(screen.queryByRole("textbox")).toBeNull();
});

test("CA9: sem gasto no mês não há botão, a tela explica o que falta e nada extra é consultado", async () => {
  bancoFalso({ vw_movimentos_competencia: [MOVIMENTOS[0]] });
  render(await AnalisePage({ searchParams: Promise.resolve({ mes: "2026-11", resumo: "1" }) }));
  expect(screen.queryByRole("link", { name: "Resumo para a IA" })).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.getByText(/Não há gasto lançado em novembro/)).toBeVisible();
  expect(screen.getByRole("link", { name: "Contas" })).toHaveAttribute("href", "/contas");
  expect(screen.getByRole("link", { name: "importe a fatura" })).toHaveAttribute("href", "/importar");
  expect([...tabelasUsadas()]).toEqual(["vw_movimentos_competencia"]);
});

test("CA9: o mês corrente vai marcado como parcial e os cortes, como prévia quando falta conferir", async () => {
  const corrente = mesCorrenteSaoPaulo();
  bancoFalso({ vw_movimentos_competencia: [{ ...MOVIMENTOS[2], data_compra: `${corrente}-02` }, { ...MOVIMENTOS[2], id: "09", data_compra: `${deslocarMes(corrente, -1)}-02` }] });
  render(await AnalisePage({ searchParams: Promise.resolve({ resumo: "1" }) }));
  const texto = (screen.getByRole("textbox", { name: /Texto do resumo/ }) as HTMLTextAreaElement).value;
  expect(texto).toMatch(/\(PARCIAL: o mês ainda não acabou\)/);
  expect(texto).toContain("Aviso: prévia. Algum desses meses ainda não está conferido");
});

test("CA9: mês do histórico só fica sem a marca PARCIAL quando extrato e fatura foram conferidos", async () => {
  bancoFalso({ vw_movimentos_competencia: MOVIMENTOS, contas_bancarias: [{ id: "a", nome: "Conta A", data_inicial: "2020-01-01", fechado_ate: "2026-07-31" }] });
  render(await AnalisePage({ searchParams: Promise.resolve({ mes: "2026-11", resumo: "1" }) }));
  const texto = (screen.getByRole("textbox", { name: /Texto do resumo/ }) as HTMLTextAreaElement).value;
  expect(texto).toContain("julho de 2026: saídas R$ 300,00, sem renda lançada");
  expect(texto).toContain("outubro de 2026 (PARCIAL): saídas R$ 400,00");
});

test("CA9: mês futuro na URL não vira mês completo: os cortes param no mês anterior ao corrente", async () => {
  const corrente = mesCorrenteSaoPaulo();
  const futuro = deslocarMes(corrente, 2);
  const passado = deslocarMes(corrente, -1);
  bancoFalso({ vw_movimentos_competencia: [corrente, passado, futuro].map((m, i) => ({ ...MOVIMENTOS[2], id: `2${i}`, data_compra: `${m}-02` })) });
  render(await AnalisePage({ searchParams: Promise.resolve({ mes: futuro, resumo: "1" }) }));
  const texto = (screen.getByRole("textbox", { name: /Texto do resumo/ }) as HTMLTextAreaElement).value;
  const usados = texto.split("\n").find((l) => l.startsWith("Meses usados na média")) ?? "";
  expect(usados).toBe(`Meses usados na média: ${nomeMes(passado)} de ${passado.slice(0, 4)}.`);
  expect(texto).toMatch(/\(PARCIAL: o mês ainda não acabou\)/);
});
