// Destino do dinheiro em uma janela de meses e cortes possíveis em reais.
// Lógica pura e determinística, testada em tests/unit/para-onde-foi.test.ts.
// Valores em centavos inteiros. Mesma regra de consumo do Dashboard: quitação
// de fatura não é gasto, porque as compras já contam na competência.
import type { TransacaoInsight } from "./insights.ts";

export type Estabelecimento = {
  chave: string;
  total: number;
  porMes: number[];
  /** Compras que variam. Valor idêntico uma vez em cada mês é parcela ou conta fixa. */
  comprasVariaveis: number;
  gastoVariavel: number;
};
export type Grupo = {
  /** null = sem categoria. */
  id: string | null;
  nome: string;
  total: number;
  porMes: number[];
  estabelecimentos: Estabelecimento[];
};
export type Destinos = { meses: string[]; totais: number[]; total: number; semCategoria: number; grupos: Grupo[] };

export type Corte = {
  /** Categoria (ou lugar, quando sem categoria) de onde sai o corte. */
  grupo: string;
  nome: string;
  valor: number;
  media: number;
} & ({ regra: "MELHOR_MES"; menor: number; mesMenor: string } | { regra: "METADE"; lugar: string; comprasMes: number });

const CORTE_MINIMO = 2000;
const COMPRAS_FREQUENTES = 4;
const PREFIXOS = /^(?:PIX (?:TRANSF|QRS|QR CODE|ENVIADO|ENVIADA)|COMPRA(?: NO)?(?: CARTAO)?(?: DE)?(?: DEBITO)?|PAG|MP|PG|EC)\b[\s*:-]*/;

/** Junta grafias do mesmo lugar: acento, data, parcela e prefixo do banco. */
export function chaveEstabelecimento(descricao: string): string {
  const base = descricao.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
  if (/^IFD\b|^IFOOD\b/.test(base)) return "IFOOD";
  const limpo = base
    .replace(/\(?\b(?:PARCELA|PARC\.?)?\s*\d{1,2}\s?\/\s?\d{1,2}(?:\/\d{2,4})?\b\)?/g, " ")
    .replace(PREFIXOS, "")
    .replace(/\b\d{3,}\b/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s*\-:]+|[\s*\-:]+$/g, "");
  return limpo || base || "SEM DESCRICAO";
}

const soma = (valores: number[]) => valores.reduce((s, v) => s + v, 0);

export function montarDestinos(transacoes: readonly TransacaoInsight[], meses: string[]): Destinos {
  const grupos = new Map<string | null, { nome: string; lugares: Map<string, number[][]> }>();
  for (const t of transacoes) {
    const i = meses.indexOf(t.data_compra.slice(0, 7));
    if (i < 0 || t.tipo !== "DESPESA" || (t.natureza ?? "CONSUMO") !== "CONSUMO") continue;
    const id = t.categoria?.id ?? null;
    const g = grupos.get(id) ?? { nome: t.categoria?.nome ?? "Sem categoria", lugares: new Map() };
    grupos.set(id, g);
    const chave = chaveEstabelecimento(t.descricao);
    const lugar = g.lugares.get(chave) ?? meses.map(() => []);
    g.lugares.set(chave, lugar);
    lugar[i].push(t.valor_total);
  }
  const montados = [...grupos].map(([id, g]): Grupo => {
    const estabelecimentos = [...g.lugares].map(([chave, valores]): Estabelecimento => {
      const fixo = (v: number) => valores.every((mes) => mes.filter((x) => x === v).length === 1);
      const variaveis = valores.flat().filter((v) => !fixo(v));
      const porMes = valores.map(soma);
      return { chave, porMes, total: soma(porMes), comprasVariaveis: variaveis.length, gastoVariavel: soma(variaveis) };
    }).sort((a, b) => b.total - a.total || a.chave.localeCompare(b.chave));
    const porMes = meses.map((_, i) => soma(estabelecimentos.map((e) => e.porMes[i])));
    return { id, nome: g.nome, porMes, total: soma(porMes), estabelecimentos };
  }).sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));
  const totais = meses.map((_, i) => soma(montados.map((g) => g.porMes[i])));
  return { meses, totais, total: soma(totais), semCategoria: montados.find((g) => g.id === null)?.total ?? 0, grupos: montados };
}

/** Até três cortes, cada um de um grupo diferente: nenhuma despesa conta em dois. */
export function sugerirCortes(d: Destinos): Corte[] {
  const n = d.meses.length;
  if (!n) return [];
  // Sem categoria mistura assuntos; ali cada lugar é avaliado sozinho.
  const unidades = d.grupos.flatMap((g) => g.id !== null
    ? [{ grupo: g.id, nome: g.nome, porMes: g.porMes, lugares: g.estabelecimentos }]
    : g.estabelecimentos.map((e) => ({ grupo: `lugar:${e.chave}`, nome: e.chave, porMes: e.porMes, lugares: [e] })));
  return unidades.flatMap((u): Corte[] => {
    const opcoes: Corte[] = [];
    const media = Math.floor(soma(u.porMes) / n);
    const menor = Math.min(...u.porMes);
    if (menor > 0) opcoes.push({ grupo: u.grupo, nome: u.nome, regra: "MELHOR_MES", valor: media - menor, media, menor, mesMenor: d.meses[u.porMes.indexOf(menor)] });
    for (const e of u.lugares) {
      if (e.comprasVariaveis < COMPRAS_FREQUENTES * n) continue;
      const mediaLugar = Math.floor(e.gastoVariavel / n);
      opcoes.push({ grupo: u.grupo, nome: u.nome, regra: "METADE", lugar: e.chave, valor: Math.floor(mediaLugar / 2), media: mediaLugar, comprasMes: Math.round(e.comprasVariaveis / n) });
    }
    const melhor = opcoes.sort((a, b) => b.valor - a.valor)[0];
    return melhor && melhor.valor >= CORTE_MINIMO ? [melhor] : [];
  }).sort((a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome)).slice(0, 3);
}

export type LancamentoSolto = { data: string | null; valor_total: number; forma_pagamento: string };

/** Conferido = contas fechadas, faturas importadas e nenhum lançamento fora das contas. */
export function seloMes(cobertura: { mes: string; completo: boolean; faltas: string[] }, soltos: readonly LancamentoSolto[]) {
  const n = soltos.filter((s) => s.forma_pagamento !== "DINHEIRO" && s.data?.slice(0, 7) === cobertura.mes).length;
  const faltas = n ? [`${n} ${n === 1 ? "lançamento não está" : "lançamentos não estão"} em nenhuma conta e pode haver repetição.`, ...cobertura.faltas] : cobertura.faltas;
  return { mes: cobertura.mes, conferido: cobertura.completo && n === 0, faltas };
}
