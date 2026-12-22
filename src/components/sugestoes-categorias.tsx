"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import CopiarTexto from "@/components/copiar-texto";
import { lerResposta, montarTexto, type Lugar } from "@/lib/assistente/categorias";
import { mensagemDeErro } from "@/lib/erros";
import { formatarCentavos } from "@/lib/money";
import { createClient } from "@/lib/supabase/client";

type Categoria = { id: string; nome: string };
type Revisao = { lugares: Lugar[]; respondidos: Set<number>; descartadas: number; semResposta: number };
type Resultado = { classificadas: number; ignoradas: number; regras_criadas: number; regras_nao_criadas: number };

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const suave = { color: "var(--grafite)" } as const;
/** Mesmo teto de aplicar_categorias_sugeridas no banco. */
const MAX_REGRAS = 200;

/**
 * Categorizar gastos com a ajuda do Claude, por copiar e colar. O app não envia nada:
 * monta o texto, confere a resposta colada e só grava depois da revisão.
 * O resultado fica aqui (e não na página) para não sumir quando o refresh esvazia a lista.
 */
export default function SugestoesCategorias({ lugares, ficaram, categorias, regrasAtivas }: { lugares: Lugar[]; ficaram: number; categorias: Categoria[]; regrasAtivas: number }) {
  const router = useRouter();
  // Pelo nome: depois do refresh a numeração muda, mas o lugar desmarcado continua o mesmo.
  const [desmarcados, setDesmarcados] = useState<Set<string>>(new Set());
  const [resposta, setResposta] = useState("");
  const [erroResposta, setErroResposta] = useState<string | null>(null);
  const [revisao, setRevisao] = useState<Revisao | null>(null);
  const [escolha, setEscolha] = useState<Record<number, string>>({});
  const [erroGravar, setErroGravar] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [aplicando, setAplicando] = useState(false);
  const emAndamento = useRef(false);

  const marcados = useMemo(() => lugares.filter((l) => !desmarcados.has(l.nome)), [lugares, desmarcados]);
  const texto = useMemo(() => (marcados.length ? montarTexto(marcados, categorias.map((c) => c.nome)) : ""), [marcados, categorias]);

  function mudarSelecao(proximo: Set<string>) {
    setDesmarcados(proximo);
    setRevisao(null);
    setErroGravar(null);
  }
  function alternar(nome: string) {
    const proximo = new Set(desmarcados);
    if (!proximo.delete(nome)) proximo.add(nome);
    mudarSelecao(proximo);
  }
  const todosMarcados = marcados.length === lugares.length;

  function conferir() {
    try {
      const r = lerResposta(resposta, marcados, categorias);
      setErroResposta(null);
      setErroGravar(null);
      setResultado(null);
      setEscolha(Object.fromEntries([...r.escolhas].map(([n, id]) => [n, id ?? ""])));
      setRevisao({ lugares: marcados, respondidos: new Set(r.escolhas.keys()), descartadas: r.descartadas, semResposta: r.semResposta });
    } catch (e) {
      setErroResposta(mensagemDeErro(e));
    }
  }

  const linhas = revisao ? revisao.lugares.filter((l) => revisao.respondidos.has(l.n)) : [];
  const itens = linhas.filter((l) => escolha[l.n]).map((l) => ({ categoria_id: escolha[l.n], transacao_ids: l.ids, padrao: l.padrao }));

  // As regras são criadas na ordem da lista, até o teto.
  const comRegra = new Set(linhas.filter((l) => escolha[l.n] && l.padrao).slice(0, Math.max(0, MAX_REGRAS - regrasAtivas)).map((l) => l.n));
  function avisoDaRegra(l: Lugar): string {
    if (!escolha[l.n]) return "Nada será gravado neste lugar.";
    if (l.regraAtual) {
      const nome = categorias.find((c) => c.id === l.regraAtual)?.nome;
      return nome ? `Já existe uma regra que leva os próximos gastos para ${nome}. Nenhuma nova será criada.` : "Já existe uma regra com este nome em Categorias. Nenhuma nova será criada.";
    }
    if (!l.padrao) return "A regra não será criada: o nome é curto ou genérico, ou não identifica só este lugar.";
    return comRegra.has(l.n) ? "Os próximos gastos entram sozinhos." : `A regra não será criada: você chegou ao limite de ${MAX_REGRAS} regras.`;
  }

  async function aplicar() {
    if (emAndamento.current || itens.length === 0) return;
    emAndamento.current = true;
    setAplicando(true);
    setErroGravar(null);
    try {
      const { data, error } = await createClient().rpc("aplicar_categorias_sugeridas", { p_itens: itens }).abortSignal(AbortSignal.timeout(15000));
      if (error) throw error;
      const r = (data ?? {}) as Partial<Resultado>;
      setResultado({ classificadas: r.classificadas ?? 0, ignoradas: r.ignoradas ?? 0, regras_criadas: r.regras_criadas ?? 0, regras_nao_criadas: r.regras_nao_criadas ?? 0 });
      setRevisao(null);
      setResposta("");
      router.refresh();
    } catch (e) {
      setErroGravar(mensagemDeErro(e));
    } finally {
      emAndamento.current = false;
      setAplicando(false);
    }
  }

  return (
    <div className="grid min-w-0 gap-6">
      {resultado && (
        <p role="status" aria-label="Resultado da gravação" className="vidro-soberano min-w-0 break-words p-4 text-sm">
          Pronto: {plural(resultado.classificadas, "gasto classificado", "gastos classificados")}, {plural(resultado.ignoradas, "ignorado", "ignorados")}, {plural(resultado.regras_criadas, "regra criada", "regras criadas")} e {plural(resultado.regras_nao_criadas, "não criada", "não criadas")}.
          {resultado.ignoradas > 0 && " Ignorados são gastos que já tinham categoria ou não eram compra no cartão."}
          {resultado.regras_nao_criadas > 0 && ` Regra não é criada quando o nome é curto ou genérico, quando já existe uma regra para ele ou no limite de ${MAX_REGRAS} regras.`}
        </p>
      )}

      {lugares.length === 0 && ficaram === 0 && (
        <p className="vidro-soberano p-4 text-sm" style={suave}>
          Não há compras no cartão sem categoria. Para trazer gastos novos, use <Link href="/importar" className="underline">Enviar arquivo</Link>.
        </p>
      )}

      {lugares.length > 0 && (
        <>
          <section aria-labelledby="passo-1" className="vidro-soberano grid min-w-0 gap-4 p-4">
            <h2 id="passo-1" className="serifa text-lg font-medium">1. Escolha os lugares e copie o texto</h2>
            <p className="text-sm" style={suave}>
              Só entram compras no cartão. Se algum nome for de pessoa ou de clínica, desmarque: ele não vai no texto.
            </p>
            {ficaram > 0 && (
              <p className="text-sm" style={suave}>
                {plural(ficaram, "lugar ficou de fora", "lugares ficaram de fora")} desta vez (limite de 100 lugares e 2.000 gastos). Os próximos aparecem aqui conforme os desta lista ganharem categoria.
              </p>
            )}
            <div>
              <button type="button" className="botao-fantasma text-sm" onClick={() => mudarSelecao(todosMarcados ? new Set(lugares.map((l) => l.nome)) : new Set())}>
                {todosMarcados ? "Desmarcar todos" : "Marcar todos"}
              </button>
            </div>
            <fieldset className="grid min-w-0 gap-1">
              <legend className="mb-1 text-sm">Lugares que vão no texto ({marcados.length} de {lugares.length})</legend>
              {lugares.map((l) => (
                <label key={l.nome} className="flex min-w-0 items-start gap-2 py-1 text-sm">
                  <input type="checkbox" className="mt-1" checked={!desmarcados.has(l.nome)} onChange={() => alternar(l.nome)} />
                  <span className="min-w-0 break-words">{l.nome}</span>
                  <span className="ml-auto shrink-0 text-xs" style={suave}>{plural(l.ids.length, "gasto", "gastos")}</span>
                </label>
              ))}
            </fieldset>
            <CopiarTexto texto={texto} rotulo="Texto para colar no Claude" desabilitado={marcados.length === 0} />
          </section>

          <section aria-labelledby="passo-2" className="vidro-soberano grid min-w-0 gap-3 p-4">
            <h2 id="passo-2" className="serifa text-lg font-medium">2. Cole a resposta do Claude</h2>
            <label className="grid min-w-0 gap-1 text-sm">
              Cole a resposta do Claude
              <textarea value={resposta} onChange={(e) => setResposta(e.target.value)} rows={6} className="campo-soberano w-full min-w-0 text-xs" />
            </label>
            <div>
              <button type="button" className="botao-soberano text-sm" onClick={conferir} disabled={marcados.length === 0 || resposta.trim() === ""}>
                Conferir resposta
              </button>
            </div>
            {erroResposta && <p role="alert" className="text-sm" style={{ color: "var(--telha)" }}>{erroResposta}</p>}
          </section>
        </>
      )}

      {revisao && (
        <section aria-label="Revisar" className="vidro-soberano grid min-w-0 gap-4 p-4">
          <h2 className="serifa text-lg font-medium">3. Revise e aplique</h2>
          <p className="text-sm" style={suave}>
            Troque a categoria do que não concordar. Só grava em gasto que continua sem categoria.
            {revisao.descartadas > 0 && ` ${plural(revisao.descartadas, "linha descartada", "linhas descartadas")} por não conferir com a lista.`}
            {revisao.semResposta > 0 && ` ${plural(revisao.semResposta, "lugar sem resposta", "lugares sem resposta")}.`}
          </p>
          <ul className="grid min-w-0 gap-3">
            {linhas.map((l) => (
              <li key={l.n} className="grid min-w-0 gap-2 border-t pt-3 first:border-t-0 first:pt-0" style={{ borderColor: "var(--borda)" }}>
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="min-w-0 break-words font-medium">{l.nome}</span>
                  <span className="numero-soberano text-sm">{formatarCentavos(l.total)}</span>
                  <span className="text-xs" style={suave}>{plural(l.ids.length, "gasto", "gastos")}</span>
                </div>
                <select
                  aria-label={`Categoria de ${l.nome}`}
                  className="campo-soberano w-full min-w-0"
                  value={escolha[l.n] ?? ""}
                  onChange={(e) => setEscolha({ ...escolha, [l.n]: e.target.value })}
                >
                  <option value="">Não classificar</option>
                  {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
                <p className="text-xs" style={suave}>
                  {avisoDaRegra(l)}
                </p>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="botao-soberano text-sm" onClick={aplicar} disabled={aplicando || itens.length === 0}>
              {aplicando ? "Aplicando..." : "Aplicar"}
            </button>
            <span className="text-xs" style={suave}>{plural(itens.length, "lugar será gravado", "lugares serão gravados")}.</span>
          </div>
          {erroGravar && <p role="alert" className="text-sm" style={{ color: "var(--telha)" }}>{erroGravar} A gravação é tudo ou nada: pode tentar de novo.</p>}
        </section>
      )}
    </div>
  );
}
