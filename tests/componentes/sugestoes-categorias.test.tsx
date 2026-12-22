import { beforeEach, expect, test, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SugestoesCategorias from "@/components/sugestoes-categorias";
import type { Lugar } from "@/lib/assistente/categorias";

const rpc = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ rpc }) }));

const LUGARES: Lugar[] = [
  { n: 1, nome: "MERCADO SOL", ids: ["c"], total: 9000, padrao: null, regraAtual: null },
  { n: 2, nome: "PADARIA ESTRELA", ids: ["a", "b"], total: 4000, padrao: "PADARIA ESTRELA", regraAtual: null },
];
const CATEGORIAS = [{ id: "cat-merc", nome: "Mercado" }, { id: "cat-saude", nome: "Saúde" }];
const RESPOSTA = JSON.stringify([
  { n: 1, lugar: "MERCADO SOL", categoria: "Mercado" },
  { n: 2, lugar: "PADARIA ESTRELA", categoria: "Mercado" },
]);

function tela(extra: Partial<React.ComponentProps<typeof SugestoesCategorias>> = {}) {
  return <SugestoesCategorias lugares={LUGARES} ficaram={0} categorias={CATEGORIAS} regrasAtivas={0} {...extra} />;
}
const textoCopiado = () => (screen.getByLabelText("Texto para colar no Claude") as HTMLTextAreaElement).value;
async function conferir(u: ReturnType<typeof userEvent.setup>, resposta = RESPOSTA) {
  await u.click(screen.getByLabelText("Cole a resposta do Claude"));
  await u.paste(resposta);
  await u.click(screen.getByRole("button", { name: "Conferir resposta" }));
}

beforeEach(() => {
  rpc.mockReset();
  refresh.mockReset();
  rpc.mockReturnValue({ abortSignal: () => Promise.resolve({ data: { classificadas: 3, ignoradas: 0, regras_criadas: 1, regras_nao_criadas: 1 }, error: null }) });
});

test("CA1: desmarcar um lugar tira o nome do texto copiado", async () => {
  const u = userEvent.setup();
  render(tela());
  expect(textoCopiado()).toContain("MERCADO SOL");
  expect(textoCopiado()).toContain("PADARIA ESTRELA");
  await u.click(screen.getByRole("checkbox", { name: /MERCADO SOL/ }));
  expect(textoCopiado()).not.toContain("MERCADO SOL");
  expect(textoCopiado()).toContain("PADARIA ESTRELA");
  await u.click(screen.getByRole("button", { name: "Marcar todos" }));
  expect(textoCopiado()).toContain("MERCADO SOL");
  await u.click(screen.getByRole("button", { name: "Desmarcar todos" }));
  expect(screen.getByRole("button", { name: "Copiar texto" })).toBeDisabled();
});

test("CA2: o texto copiado não leva valor, id nem data", () => {
  render(tela());
  const t = textoCopiado();
  for (const proibido of ["9000", "90,00", '"ids"', "total"]) expect(t).not.toContain(proibido);
});

test("CA3: resposta ilegível mostra erro e não abre a revisão", async () => {
  const u = userEvent.setup();
  render(tela());
  await conferir(u, "Desculpe, não consegui.");
  expect(await screen.findByRole("alert")).toHaveTextContent(/Não consegui ler/);
  expect(screen.queryByRole("button", { name: "Aplicar" })).toBeNull();
  expect(screen.queryAllByRole("combobox")).toHaveLength(0);
});

test("CA3: a revisão mostra valor, quantidade, regra e o que foi descartado", async () => {
  const u = userEvent.setup();
  render(tela());
  await conferir(u, JSON.stringify([{ n: 1, lugar: "MERCADO SOL", categoria: "Mercado" }, { n: 7, lugar: "OUTRO", categoria: "Mercado" }]));
  const revisao = await screen.findByRole("region", { name: "Revisar" });
  expect(within(revisao).getByText(/90,00/)).toBeVisible();
  expect(within(revisao).getByText(/1 gasto\b/)).toBeVisible();
  expect(within(revisao).getByText(/regra não será criada/i)).toBeVisible();
  expect(within(revisao).getByText(/1 linha descartada/)).toBeVisible();
  expect(within(revisao).getByText(/1 lugar sem resposta/)).toBeVisible();
});

test("CA4: trocar a categoria na revisão muda o que é gravado, e 'Não classificar' fica de fora", async () => {
  const u = userEvent.setup();
  render(tela());
  await conferir(u);
  await u.selectOptions(await screen.findByLabelText("Categoria de MERCADO SOL"), "cat-saude");
  await u.selectOptions(screen.getByLabelText("Categoria de PADARIA ESTRELA"), "");
  await u.click(screen.getByRole("button", { name: "Aplicar" }));
  await waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));
  expect(rpc).toHaveBeenCalledWith("aplicar_categorias_sugeridas", { p_itens: [{ categoria_id: "cat-saude", transacao_ids: ["c"], padrao: null }] });
});

test("CA5: lugar com regra segue com o padrão no payload", async () => {
  const u = userEvent.setup();
  render(tela());
  await conferir(u);
  expect(await screen.findByText(/próximos gastos entram sozinhos/i)).toBeVisible();
  await u.click(screen.getByRole("button", { name: "Aplicar" }));
  await waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));
  expect(rpc.mock.calls[0][1].p_itens).toEqual([
    { categoria_id: "cat-merc", transacao_ids: ["c"], padrao: null },
    { categoria_id: "cat-merc", transacao_ids: ["a", "b"], padrao: "PADARIA ESTRELA" },
  ]);
});

test("só os lugares marcados entram na conferência", async () => {
  const u = userEvent.setup();
  render(tela());
  await u.click(screen.getByRole("checkbox", { name: /MERCADO SOL/ }));
  await conferir(u);
  expect(await screen.findByLabelText("Categoria de PADARIA ESTRELA")).toBeVisible();
  expect(screen.queryByLabelText("Categoria de MERCADO SOL")).toBeNull();
  expect(screen.getByText(/1 linha descartada/)).toBeVisible();
});

test("mudar a seleção depois de conferir invalida a revisão", async () => {
  const u = userEvent.setup();
  render(tela());
  await conferir(u);
  await screen.findByRole("button", { name: "Aplicar" });
  await u.click(screen.getByRole("checkbox", { name: /MERCADO SOL/ }));
  expect(screen.queryByRole("button", { name: "Aplicar" })).toBeNull();
});

test("erro da RPC mostra a mensagem e preserva a revisão", async () => {
  const u = userEvent.setup();
  render(tela());
  rpc.mockReturnValueOnce({ abortSignal: () => Promise.resolve({ data: null, error: { code: "FW404", message: "Categoria não encontrada.", hint: "Atualize a tela." } }) });
  await conferir(u);
  await u.selectOptions(await screen.findByLabelText("Categoria de MERCADO SOL"), "cat-saude");
  await u.click(screen.getByRole("button", { name: "Aplicar" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/Categoria não encontrada\..*Atualize a tela\./);
  expect(refresh).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Categoria de MERCADO SOL")).toHaveValue("cat-saude");
  expect(screen.getByRole("button", { name: "Aplicar" })).toBeEnabled();
});

test("duplo clique em Aplicar chama a RPC uma vez", async () => {
  const u = userEvent.setup();
  render(tela());
  let liberar: (v: unknown) => void = () => {};
  rpc.mockReturnValue({ abortSignal: () => new Promise((r) => { liberar = r; }) });
  await conferir(u);
  const botao = await screen.findByRole("button", { name: "Aplicar" });
  await u.dblClick(botao);
  expect(rpc).toHaveBeenCalledTimes(1);
  liberar({ data: { classificadas: 3, ignoradas: 0, regras_criadas: 1, regras_nao_criadas: 1 }, error: null });
  await screen.findByRole("status", { name: "Resultado da gravação" });
});

test("sucesso mostra os números e a mensagem sobrevive ao refresh que esvazia a lista", async () => {
  const u = userEvent.setup();
  const { rerender } = render(tela());
  await conferir(u);
  await u.click(await screen.findByRole("button", { name: "Aplicar" }));
  const aviso = await screen.findByRole("status", { name: "Resultado da gravação" });
  expect(aviso).toHaveTextContent(/3 gastos classificados/);
  expect(aviso).toHaveTextContent(/0 ignorados/);
  expect(aviso).toHaveTextContent(/1 regra criada/);
  expect(aviso).toHaveTextContent(/1 não criada/);
  expect(refresh).toHaveBeenCalledOnce();
  rerender(tela({ lugares: [] }));
  expect(screen.getByRole("status", { name: "Resultado da gravação" })).toHaveTextContent(/3 gastos classificados/);
  expect(screen.getByRole("link", { name: /Enviar arquivo|importar/i })).toHaveAttribute("href", "/importar");
});

test("avisa quantos lugares ficaram de fora", () => {
  render(tela({ ficaram: 7 }));
  expect(screen.getByText(/7 lugares ficaram de fora/)).toBeVisible();
  expect(screen.getByText(/conforme os desta lista ganharem categoria/)).toBeVisible();
});

test("o texto colado e os nomes nunca viram HTML", async () => {
  const u = userEvent.setup();
  const hostil: Lugar[] = [{ n: 1, nome: "<IMG SRC=X ONERROR=ALERT(1)>", ids: ["z"], total: 100, padrao: null, regraAtual: null }];
  const { container } = render(tela({ lugares: hostil }));
  await conferir(u, JSON.stringify([{ n: 1, lugar: "<IMG SRC=X ONERROR=ALERT(1)>", categoria: "Mercado" }]));
  await screen.findByRole("button", { name: "Aplicar" });
  expect(container.querySelector("img")).toBeNull();
});

test("CA5: quando já existe regra para o nome, a tela não promete regra nova e diz para onde ela leva", async () => {
  const u = userEvent.setup();
  render(tela({ lugares: [LUGARES[0], { ...LUGARES[1], padrao: null, regraAtual: "cat-saude" }] }));
  await conferir(u);
  expect(await screen.findByText(/Já existe uma regra que leva os próximos gastos para Saúde/)).toBeVisible();
  expect(screen.queryByText(/próximos gastos entram sozinhos/i)).toBeNull();
});

test("CA5: no limite de 200 regras a tela avisa antes de gravar", async () => {
  const u = userEvent.setup();
  render(tela({ regrasAtivas: 200 }));
  await conferir(u);
  expect(await screen.findByText(/limite de 200 regras/)).toBeVisible();
  expect(screen.queryByText(/próximos gastos entram sozinhos/i)).toBeNull();
});

test("CA5: o resultado explica por que uma regra não foi criada", async () => {
  const u = userEvent.setup();
  render(tela());
  await conferir(u);
  await u.click(await screen.findByRole("button", { name: "Aplicar" }));
  expect(await screen.findByRole("status", { name: "Resultado da gravação" })).toHaveTextContent(/já existe uma regra.*limite de 200 regras/);
});
