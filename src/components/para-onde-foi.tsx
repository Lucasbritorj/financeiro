import Link from "next/link";
import { nomeMes } from "@/lib/insights";
import { formatarCentavos } from "@/lib/money";
import { mesesComGasto, type Corte } from "@/lib/para-onde-foi";
import type { DadosParaOndeFoi } from "@/lib/para-onde-foi-consulta";

const LUGARES_VISIVEIS = 8;
const suave = { color: "var(--grafite)" };

function explicar(c: Corte): string {
  return c.regra === "MELHOR_MES"
    ? `Sua média é ${formatarCentavos(c.media)} por mês. Em ${nomeMes(c.mesMenor)} foram ${formatarCentavos(c.menor)}. Voltar a esse nível gera a diferença.`
    : `São cerca de ${c.comprasMes} compras por mês em ${c.lugar}, média de ${formatarCentavos(c.media)}. Ir metade das vezes gera a diferença.`;
}

export default function ParaOndeFoi({ dados }: { dados: DadosParaOndeFoi }) {
  const { destinos: d, cortes, selos, dinheiroVivo, ate } = dados;
  const previa = selos.some((s) => !s.conferido);
  const usados = mesesComGasto(d);
  // Sem data inicial: parcela de compra antiga também entra neste total.
  const semCategoria = `/transacoes?categoria=sem&tipo=DESPESA&ate=${ate}`;
  return (
    <>
      <section aria-label="Total por mês" className="grid gap-3 sm:grid-cols-3">
        {selos.map((s, i) => (
          <div key={s.mes} className="vidro-soberano grid min-w-0 content-start gap-2 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="serifa text-lg">{nomeMes(s.mes)}</h2>
              <span className={`selo ${s.conferido ? "selo-aberta" : "selo-fechada"}`}>{s.conferido ? "conferido" : "parcial"}</span>
            </div>
            <p className="numero-soberano text-2xl">{formatarCentavos(d.totais[i])}</p>
            {!s.conferido && (
              <details className="text-sm" style={suave}>
                <summary className="cursor-pointer">O que falta conferir</summary>
                <ul className="mt-2 grid gap-1">{s.faltas.map((f) => <li key={f} className="break-words">{f}</li>)}</ul>
                <Link href="/contas" className="mt-2 inline-block underline">Conferir contas</Link>
              </details>
            )}
          </div>
        ))}
      </section>

      {d.total === 0 ? (
        <p className="text-sm" style={suave}>
          Nenhum gasto nestes três meses. <Link href="/contas" className="underline">Receba o extrato</Link> e <Link href="/importar" className="underline">importe a fatura</Link> para ver o destino do dinheiro.
        </p>
      ) : (
        <>
          <section aria-label="Onde cortar" className="grid gap-3">
            <h2 className="serifa text-xl">Onde cortar</h2>
            {previa && <p className="text-sm" style={{ color: "var(--ouro)" }}>Prévia: há mês parcial. Extrato ou fatura que falta pode parecer economia.</p>}
            {usados.length < d.meses.length && <p className="text-sm" style={suave}>Médias calculadas só com os meses que têm gasto lançado: {usados.map(nomeMes).join(" e ")}.{usados.length === 1 && " Com um só mês não dá para separar parcela e conta fixa das compras que variam: confira antes de cortar."}</p>}
            {cortes.length ? (
              <>
                <p className="text-sm" style={suave}>
                  Somados: <span className="numero-soberano" style={{ color: "var(--giz)" }}>{formatarCentavos(cortes.reduce((s, c) => s + c.valor, 0))}</span> por mês.
                </p>
                <ol className="grid gap-3">
                  {cortes.map((c) => (
                    <li key={c.grupo} className="vidro-soberano flex flex-wrap items-start justify-between gap-3 p-5">
                      <div className="min-w-0 flex-1 basis-56">
                        <h3 className="break-words font-medium">{c.nome}</h3>
                        <p className="mt-1 text-sm" style={suave}>{explicar(c)}</p>
                      </div>
                      <p className="numero-soberano shrink-0 text-xl" style={{ color: "var(--verde)" }}>{formatarCentavos(c.valor)} <span className="text-sm">por mês</span></p>
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <p className="text-sm" style={suave}>Nenhum corte claro: os gastos estão estáveis ou só aparecem em parte dos meses.</p>
            )}
          </section>

          {d.semCategoria > 0 && (
            <p className="text-sm" style={suave}>
              <span className="numero-soberano" style={{ color: "var(--giz)" }}>{formatarCentavos(d.semCategoria)}</span> estão sem categoria. <Link href={semCategoria} className="underline">Classificar estes gastos</Link> ou <Link href="/categorias/sugestoes" className="underline">Categorizar com ajuda da IA</Link>.
            </p>
          )}
          {dinheiroVivo > 0 && (
            <p className="text-sm" style={suave}>
              {formatarCentavos(dinheiroVivo)} foram lançados em dinheiro vivo. Se o saque também entrou como despesa, esse valor está contado duas vezes.
            </p>
          )}

          <section aria-label="Destino por categoria" className="grid gap-3">
            <h2 className="serifa text-xl">Destino por categoria</h2>
            {d.grupos.map((g) => (
              <details key={g.id ?? "sem"} className="vidro-soberano min-w-0 p-5">
                <summary className="cursor-pointer">
                  <span className="inline-flex w-[calc(100%-1.5rem)] flex-wrap justify-between gap-x-3 align-top">
                    <span className="min-w-0 break-words font-medium">{g.nome}</span>
                    <span className="numero-soberano">{formatarCentavos(g.total)}</span>
                  </span>
                  <span aria-hidden className="mt-2 flex h-1.5 overflow-hidden rounded-full" style={{ background: "var(--pergaminho-2)" }}>
                    <span style={{ flexGrow: g.total, background: "var(--ouro)" }} />
                    <span style={{ flexGrow: d.grupos[0].total - g.total }} />
                  </span>
                </summary>
                <dl className="mt-4 grid grid-cols-3 gap-2 text-sm">
                  {d.meses.map((m, i) => (
                    <div key={m} className="min-w-0"><dt style={suave}>{nomeMes(m)}</dt><dd className="numero-soberano break-words">{formatarCentavos(g.porMes[i])}</dd></div>
                  ))}
                </dl>
                <h3 className="mt-4 text-sm" style={suave}>Onde</h3>
                <ul className="mt-2 grid gap-2 text-sm">
                  {g.estabelecimentos.slice(0, LUGARES_VISIVEIS).map((e) => (
                    <li key={e.chave} className="flex flex-wrap justify-between gap-x-3"><span className="min-w-0 break-words">{e.chave}</span><span className="numero-soberano">{formatarCentavos(e.total)}</span></li>
                  ))}
                  {g.estabelecimentos.length > LUGARES_VISIVEIS && (
                    <li className="flex flex-wrap justify-between gap-x-3" style={suave}><span>Outros {g.estabelecimentos.length - LUGARES_VISIVEIS} lugares</span><span className="numero-soberano">{formatarCentavos(g.estabelecimentos.slice(LUGARES_VISIVEIS).reduce((s, e) => s + e.total, 0))}</span></li>
                  )}
                </ul>
              </details>
            ))}
          </section>
        </>
      )}
    </>
  );
}
