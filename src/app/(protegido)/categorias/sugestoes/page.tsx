import Link from "next/link";
import SemearCategorias from "@/components/semear-categorias";
import SugestoesCategorias from "@/components/sugestoes-categorias";
import { agruparSemCategoria } from "@/lib/assistente/categorias";
import { lerTodasPaginas } from "@/lib/leitura-paginada";
import { createClient } from "@/lib/supabase/server";

export default async function SugestoesCategoriasPage() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("categorias").select("id, nome, tipo").is("deleted_at", null).order("nome");
  if (error) throw new Error(error.message);

  const cabecalho = (
    <header className="grid justify-items-start gap-2">
      <h1 className="serifa text-2xl font-medium">Categorizar com ajuda da IA</h1>
      <p className="max-w-[60ch] text-sm" style={{ color: "var(--grafite)" }}>
        Você copia um texto com os nomes dos lugares, cola no Claude, cola a resposta aqui e revisa antes de gravar. O app não envia nada para fora.
      </p>
      <Link href="/categorias" className="text-sm underline">Voltar para Categorias</Link>
    </header>
  );

  if (data.length === 0) {
    return <div className="grid min-w-0 gap-6">{cabecalho}<SemearCategorias /></div>;
  }
  const categorias = data.filter((c) => c.tipo === "DESPESA").map((c) => ({ id: c.id, nome: c.nome }));
  if (categorias.length === 0) {
    return (
      <div className="grid min-w-0 gap-6">
        {cabecalho}
        <p className="vidro-soberano p-4 text-sm">
          Falta ao menos uma categoria de despesa. <Link href="/categorias" className="underline">Crie uma em Categorias</Link>.
        </p>
      </div>
    );
  }

  // Erro de consulta sobe: lista vazia por falha seria a mesma tela de "nada a classificar".
  const gastos = await lerTodasPaginas((cursor, n) => {
    let q = supabase
      .from("transacoes_origem")
      .select("id, descricao, valor_total, forma_pagamento")
      .is("categoria_id", null)
      .is("deleted_at", null)
      .eq("tipo", "DESPESA")
      .eq("natureza", "CONSUMO")
      .in("forma_pagamento", ["CREDITO", "DEBITO"])
      .order("id")
      .limit(n);
    if (cursor) q = q.gt("id", cursor);
    return q.abortSignal(AbortSignal.timeout(15000));
  });
  // Mesma ordem em que o banco escolhe a regra: prioridade e, no empate, a mais antiga.
  const regras = await supabase
    .from("regras_categorizacao")
    .select("id, padrao, categoria_id, prioridade")
    .is("deleted_at", null)
    .order("prioridade")
    .order("created_at")
    .order("id")
    .abortSignal(AbortSignal.timeout(15000));
  if (regras.error) throw new Error(regras.error.message);
  const deDespesa = new Set(categorias.map((c) => c.id));
  const { lugares, ficaram } = agruparSemCategoria(gastos, regras.data.map((r) => ({ ...r, despesa: deDespesa.has(r.categoria_id) })));

  return (
    <div className="grid min-w-0 gap-6">
      {cabecalho}
      <SugestoesCategorias lugares={lugares} ficaram={ficaram} categorias={categorias} regrasAtivas={regras.data.length} />
    </div>
  );
}
