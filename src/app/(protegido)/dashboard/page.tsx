import Link from "next/link";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { nomeMes } from "@/lib/insights";
import { hojeSaoPaulo } from "@/lib/data";
import {
  MESES_HISTORICO,
  mesCorrenteSaoPaulo,
  montarCarteira,
  montarPainel,
  normalizarTransacoes,
  resolverJanela,
  type LinhaTransacao,
} from "@/lib/dashboard-dados";
import HeroNarrativo from "@/components/dashboard/hero-narrativo";
import GastosPorCategoria from "@/components/dashboard/gastos-por-categoria";
import CartoesInicio, { type EstadoCartao } from "@/components/dashboard/cartoes-inicio";
import ContasAPagarInicio from "@/components/dashboard/contas-a-pagar";
import TopDespesas from "@/components/dashboard/top-despesas";
import SeletorMes from "@/components/dashboard/seletor-mes";
import HistoricoMensal from "@/components/dashboard/historico-mensal";
import CarteiraCaixa from "@/components/dashboard/carteira-caixa";
import CartaoObservacao from "@/components/analise/cartao-observacao";
import SemearCategorias from "@/components/semear-categorias";
import AplicadorRecorrencias from "@/components/dashboard/aplicador-recorrencias";
import FechamentoMensal from "@/components/dashboard/fechamento-mensal";
import { montarFechamentoMensal } from "@/lib/fechamento-mensal";
import { lerTodasPaginas } from "@/lib/leitura-paginada";
import { cartaoFaltaConferir, cartaoFaltaPagar, cartaoGasto, contasNoPrazo } from "@/lib/inicio";
import { consultarContasAPagar, consultarFaltaConferir } from "@/lib/inicio-consulta";
import ResumoAlertas from './resumo-alertas';

type Prazo = ReturnType<typeof contasNoPrazo>;
// Cada cartão depende de uma consulta: se ela falhou (prazo/conferir nulos),
// só aquele cartão vira "Indisponível".
function montarCartoes(a: { saidas: number; projecao: number; mes: string; mesCorrente: string; prazo: Prazo | null; conferir: Parameters<typeof cartaoFaltaConferir>[0] | null }): EstadoCartao[] {
  return [
    { ok: true, cartao: cartaoGasto(a) },
    a.prazo
      ? { ok: true, cartao: cartaoFaltaPagar(a.prazo) }
      : { ok: false, rotulo: "Falta pagar", mensagem: "Não foi possível ler as contas a pagar. Tente de novo em instantes.", link: { href: "/faturas", texto: "Ver contas" } },
    a.conferir
      ? { ok: true, cartao: cartaoFaltaConferir(a.conferir) }
      : { ok: false, rotulo: "Falta conferir", mensagem: "Não foi possível ler as contas e faturas para conferir. Tente de novo em instantes.", link: { href: "/contas", texto: "Conferir" } },
  ];
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  const supabase = await createClient();
  const sp = await searchParams;

  // Descobre o mês mais recente com lançamento (a competência mais alta):
  // limita o avanço do seletor e, se já passou, é o default do dashboard.
  const { data: ultimaTx, error: ultimoErro } = await supabase
    .from("vw_movimentos_competencia")
    .select("data_compra")
    .order("data_compra", { ascending: false })
    .limit(1)
    .abortSignal(AbortSignal.timeout(15000)).maybeSingle();
  if(ultimoErro)throw ultimoErro;

  const mesCorrente = mesCorrenteSaoPaulo();
  const hoje = hojeSaoPaulo();
  const janela = resolverJanela({
    mesQuery: sp.mes,
    mesComDados: ultimaTx?.data_compra?.slice(0, 7) ?? null,
    mesCorrente,
  });

  // A janela do histórico já cobre o comparativo do herói e a análise.
  // gastoPorCategoria/resumoDoMes filtram por mês, então o histórico extra não
  // contamina as categorias nem os cartões.
  const [data, categoriasRes, carteiraRes, [contasRes, conferirRes], cofrinhosRes, limitesRes] = await Promise.all([
    lerTodasPaginas((cursor, tamanho) => {
      let consulta = supabase
      .from("vw_movimentos_competencia")
      .select(
        // `natureza` (0023) é o que impede o pagamento de fatura importado do
        // extrato de somar junto com as compras que ele quita.
        "id, descricao, valor_total, tipo, data_compra, natureza, categorias"
      )
      .gte("data_compra", janela.inicioJanela)
      .lt("data_compra", janela.fimJanela)
      .order("id").limit(tamanho);
      if (cursor) consulta = consulta.gt("id", cursor);
      return consulta.abortSignal(AbortSignal.timeout(15000));
    }),
    supabase.from("categorias").select("id, orcamento_mensal"),
    // Carteira (regime de caixa): uma linha só. Contas a pagar = faturas de
    // cartão não pagas ∪ boletos pendentes, unificadas por vencimento.
    supabase.from("vw_carteira").select("*").maybeSingle(),
    // Cada consulta que pode falhar sozinha vira erro explícito no seu cartão.
    Promise.allSettled([
      consultarContasAPagar(supabase, hoje, janela.mes),
      consultarFaltaConferir(supabase, janela.mes, mesCorrente),
    ]),
    supabase
      .from("cofrinhos")
      .select("saldo_atual, valor_alvo, data_alvo")
      .eq("arquivado", false),
    supabase.from('orcamentos_mensais').select('categoria_id,limite').eq('mes',janela.mes+'-01'),
  ]);

  const { mes } = janela;
  const { categorias, despesas, historico, frase, stats, destaque, resumo, projecao } = montarPainel({
    transacoes: normalizarTransacoes(data as LinhaTransacao[]),
    janela,
    hojeISO: hoje,
  });
  // Erro de leitura não é carteira zerada: a seção mostra "Indisponível".
  const carteira = carteiraRes.error ? null : montarCarteira(carteiraRes.data);
  const precisaSemear = !categoriasRes.error && (categoriasRes.data?.length ?? 0) === 0;
  const prazo = contasRes.status === "fulfilled" ? contasNoPrazo(contasRes.value, hoje, mes) : null;
  const cartoes = montarCartoes({ saidas: resumo.saidas, projecao, mes, mesCorrente, prazo, conferir: conferirRes.status === "fulfilled" ? conferirRes.value : null });

  const limitesPorCategoria=new Map((limitesRes.data??[]).map(o=>[o.categoria_id,o.limite]));
  const fechamento = categoriasRes.error || cofrinhosRes.error || limitesRes.error
    ? null
    : montarFechamentoMensal({
        realizado: resumo.saidas,
        projecao,
        categorias: (categoriasRes.data ?? []).map(c=>({...c,orcamento_mensal:limitesPorCategoria.has(c.id)?limitesPorCategoria.get(c.id)!:c.orcamento_mensal})),
        cofrinhos: cofrinhosRes.data ?? [],
      });
  const temDestaque = destaque && destaque.id !== "estavel";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="serifa text-2xl font-medium">Início</h1>
        <SeletorMes mes={mes} proximoAtivo={janela.proximoAtivo} />
      </div>

      <CartoesInicio cartoes={cartoes} />
      <AplicadorRecorrencias />

      {precisaSemear && <SemearCategorias />}

      <p className="text-sm" style={{color:'var(--grafite)'}}>Despesas do cartão pelo mês da cobrança; movimentos à vista pela data. Previsões ficam separadas.</p>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <ContasAPagarInicio contas={prazo?.lista ?? null} total={prazo?.total ?? 0} hoje={hoje} />
        <GastosPorCategoria categorias={categorias} />
      </div>

      <Suspense fallback={<p role="status" className="text-sm">Consultando pontos de atenção…</p>}><ResumoAlertas/></Suspense>

      {temDestaque && (
        <Link href="/analise" className="group block mb-2 transition-transform hover:scale-[1.01]">
          <CartaoObservacao observacao={destaque} interativo />
        </Link>
      )}

      <FechamentoMensal fechamento={fechamento} mes={nomeMes(mes)} />

      <HeroNarrativo frase={frase} stats={stats} />

      <CarteiraCaixa carteira={carteira} />

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {/* Histórico Mensal */}
        <section className="vidro-soberano p-6 md:col-span-2 lg:col-span-2 flex flex-col">
          <header className="mb-5 flex items-baseline justify-between">
            <h2 className="serifa text-lg font-medium">Histórico</h2>
            <span className="text-xs" style={{ color: "var(--grafite)" }}>
              últimos {MESES_HISTORICO} meses · clique para navegar
            </span>
          </header>
          <div className="flex-1">
            <HistoricoMensal pontos={historico} mesSelecionado={mes} />
          </div>
        </section>

        <section className="vidro-soberano min-w-0 p-6 md:col-span-2 lg:col-span-1 flex flex-col">
          <header className="mb-5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className="serifa text-lg font-medium">Maiores despesas</h2>
            <span className="text-xs" style={{ color: "var(--grafite)" }}>
              top 5 · {nomeMes(mes)} ·{" "}
              <Link href="/transacoes" className="underline-offset-2 hover:underline" style={{ color: "var(--ouro)" }}>
                ver todas
              </Link>
            </span>
          </header>
          <div className="min-w-0 flex-1">
            <TopDespesas despesas={despesas} />
          </div>
        </section>
      </div>
    </div>
  );
}
