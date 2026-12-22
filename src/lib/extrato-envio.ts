// Regras puras do envio de extrato: para qual mês levar a pessoa depois do
// recebimento e quais valores de ?conta=/?mes= a tela de Contas aceita.
// Testada em tests/unit/extrato-envio.test.ts.

const MES_REAL = /^20\d{2}-(0[1-9]|1[0-2])$/;

/** Mês (AAAA-MM) com mais linhas; empate fica com o mais antigo. Sem data válida, `padrao`. */
export function mesComMaisLinhas(linhas: readonly { data: string }[], padrao: string): string {
  const contagem = new Map<string, number>();
  for (const l of linhas) {
    const mes = l.data.slice(0, 7);
    if (MES_REAL.test(mes)) contagem.set(mes, (contagem.get(mes) ?? 0) + 1);
  }
  let melhor = padrao;
  let maior = 0;
  for (const [mes, n] of contagem) {
    if (n > maior || (n === maior && mes < melhor)) { melhor = mes; maior = n; }
  }
  return melhor;
}

/** Valor inicial de Contas vindo da URL: conta só se for do próprio usuário, mês só se for real. */
export function selecaoDeContas(
  pedido: { conta?: string; mes?: string },
  contas: readonly { id: string }[],
): { conta: string | undefined; mes: string | undefined } {
  return {
    conta: contas.some((c) => c.id === pedido.conta) ? pedido.conta : undefined,
    mes: pedido.mes !== undefined && MES_REAL.test(pedido.mes) ? pedido.mes : undefined,
  };
}
