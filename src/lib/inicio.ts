// Regras puras do Início (primeiro bloco da tela): quanto gastou, quanto falta
// pagar e o que falta conferir. Valores em centavos inteiros. Testadas em
// tests/unit/inicio.test.ts. O gasto vem de montarPainel (a mesma conta de
// Para onde foi); as consultas ficam em inicio-consulta.ts.
import { formatarCentavos } from "./money.ts";
import { deslocarMes, nomeMes } from "./insights.ts";

export type CartaoInicio = {
  rotulo: string;
  valor: string;
  contexto: string;
  /** Pinta o contexto como aviso (ex.: há conta vencida). */
  alerta?: boolean;
  link: { href: string; texto: string };
};

/** Uma linha de vw_contas_a_pagar: fatura de cartão ou boleto, por vencimento. */
export type ContaAPagar = {
  tipo: string; // FATURA | BOLETO
  origem_id: string;
  transacao_id: string | null;
  descricao: string;
  competencia: string;
  data_vencimento: string;
  status: string; // ABERTA | FECHADA | A_PAGAR
  valor: number;
};

type ContaPrazo = { data_vencimento: string; valor: number };

/**
 * Primeiro dia que fica de fora: início do mês seguinte ao exibido, nunca antes
 * do fim do mês corrente. Sem lançamento no mês novo o Início abre no anterior,
 * e a conta que vence nos próximos dias precisa aparecer mesmo assim.
 */
export function limiteContasAPagar(hoje: string, mes: string): string {
  const corrente = hoje.slice(0, 7);
  return `${deslocarMes(mes > corrente ? mes : corrente, 1)}-01`;
}

/** Contas já vencidas ou que vencem até o fim do mês exibido (ou do corrente, se o exibido já passou). */
export function contasNoPrazo<T extends ContaPrazo>(contas: readonly T[], hoje: string, mes: string) {
  const limite = limiteContasAPagar(hoje, mes);
  const lista = contas.filter((c) => c.data_vencimento < limite);
  const vencidas = lista.filter((c) => c.data_vencimento < hoje);
  return {
    lista,
    total: lista.reduce((s, c) => s + c.valor, 0),
    vencidas: { quantidade: vencidas.length, total: vencidas.reduce((s, c) => s + c.valor, 0) },
  };
}

/** Mês corrente ou futuro ainda corre: confere-se o último mês completo. Mês passado confere ele mesmo. */
export function mesDeConferencia(mes: string, mesCorrente: string): string {
  return mes >= mesCorrente ? deslocarMes(mesCorrente, -1) : mes;
}

/** Cada pendência leva o próprio mês: o cartão mostra e abre o mês certo. */
export type ItemConferir = { mes: string; texto: string };

/** Faltas do selo do mês de referência, mais as linhas de extrato do mês corrente que ainda esperam conferência. */
export function itensParaConferir(faltas: readonly string[], mesRef: string, corrente: { mesCorrente: string; pendentes: number } | null): ItemConferir[] {
  const itens = faltas.map((texto) => ({ mes: mesRef, texto }));
  if (!corrente || corrente.pendentes === 0) return itens;
  const n = corrente.pendentes;
  return [...itens, { mes: corrente.mesCorrente, texto: n === 1 ? "1 linha do extrato espera conferência." : `${n} linhas do extrato esperam conferência.` }];
}

export function cartaoGasto(a: { saidas: number; projecao: number; mes: string; mesCorrente: string }): CartaoInicio {
  const corrente = a.mes === a.mesCorrente;
  return {
    rotulo: "Você gastou",
    valor: formatarCentavos(a.saidas),
    contexto: corrente ? `Projeção de fechamento: ${formatarCentavos(a.projecao)}` : `Total de saídas de ${nomeMes(a.mes)}`,
    // Para onde foi só tem mês completo: o mês corrente fica sem ?mes=.
    link: { href: a.mes < a.mesCorrente ? `/para-onde-foi?mes=${a.mes}` : "/para-onde-foi", texto: "Para onde foi" },
  };
}

export function cartaoFaltaPagar(prazo: ReturnType<typeof contasNoPrazo>): CartaoInicio {
  const { quantidade, total } = prazo.vencidas;
  return {
    rotulo: "Falta pagar",
    valor: formatarCentavos(prazo.total),
    contexto: quantidade === 0 ? "Nada vencido" : `${quantidade} ${quantidade === 1 ? "conta vencida" : "contas vencidas"}: ${formatarCentavos(total)}`,
    alerta: quantidade > 0,
    link: { href: "/faturas", texto: "Ver contas" },
  };
}

export function cartaoFaltaConferir(a: { itens: readonly ItemConferir[]; mesRef: string; temConta: boolean }): CartaoInicio {
  const n = a.itens.length;
  const mes = a.itens[0]?.mes ?? a.mesRef;
  return {
    rotulo: "Falta conferir",
    valor: n === 0 ? "Tudo conferido" : `${n} ${n === 1 ? "item" : "itens"}`,
    contexto: n === 0 ? nomeMes(mes) : `${nomeMes(mes)}: ${a.itens[0].texto}`,
    link: { href: a.temConta ? `/contas?mes=${mes}` : "/importar", texto: a.temConta ? "Conferir" : "Enviar extrato" },
  };
}
