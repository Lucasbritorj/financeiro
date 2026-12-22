"use client";

// "Extrato do banco": recebe o arquivo pelo mesmo caminho de Contas (as linhas
// ficam separadas dos lançamentos) e leva a pessoa para a conferência do mês.
// Esta opção nunca cria lançamento nem lote de importação.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { mensagemDeErro } from "@/lib/erros";
import { useToast } from "@/components/feedback";
import FormularioConta, { type NovaConta } from "@/components/formulario-conta";
import { CampoExtrato, useReceberExtrato } from "@/components/receber-extrato";
import type { ContaBancaria } from "@/lib/conciliacao-bancaria";

export type ContaOpcao = Pick<ContaBancaria, "id" | "nome">;

// `cadastradas` mora no container: este componente desmonta ao trocar de opção,
// e a conta recém-criada sumiria, levando a pessoa a cadastrá-la de novo.
export default function ExtratoBanco({ contas, cadastradas, aoCadastrar, aoOcupar }: { contas: ContaOpcao[] | null; cadastradas: ContaOpcao[]; aoCadastrar: (conta: ContaOpcao) => void; aoOcupar: (ocupado: boolean) => void }) {
  const router = useRouter();
  const notificar = useToast();
  const { ocr, setOcr, progresso, receber } = useReceberExtrato();
  const [conta, setConta] = useState(contas?.[0]?.id ?? cadastradas[0]?.id ?? "");
  const [pendente, setPendente] = useState(false);
  const [erro, setErro] = useState("");

  if (contas === null) {
    return (
      <p role="alert" className="text-sm" style={{ color: "var(--telha)" }}>
        Não foi possível carregar as contas. Confira a conexão e tente de novo; o envio de extrato fica indisponível até lá.
      </p>
    );
  }
  const lista = [...contas, ...cadastradas.filter((c) => !contas.some((x) => x.id === c.id))];

  async function trabalhar(tarefa: () => Promise<void>) {
    if (pendente) return;
    setPendente(true);
    aoOcupar(true);
    setErro("");
    try {
      await tarefa();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setPendente(false);
      aoOcupar(false);
    }
  }

  const cadastrar = (nova: NovaConta) =>
    trabalhar(async () => {
      const { data, error } = await createClient().rpc("criar_conta_bancaria", nova);
      if (error) throw error;
      const id = (data as { id: string }).id;
      aoCadastrar({ id, nome: nova.p_nome });
      setConta(id);
    });

  const enviar = (arquivo: File) =>
    trabalhar(async () => {
      const r = await receber(arquivo, conta);
      notificar(`Extrato recebido: ${r.linhas} linhas lidas; ${r.descartadas} descartadas pelo leitor. Nenhum gasto foi criado; confira as linhas em Contas.`, "sucesso");
      router.push(`/contas?conta=${conta}&mes=${r.mes}`);
    });

  return (
    <section className="vidro-soberano grid gap-4 p-5">
      {lista.length === 0 ? (
        <div>
          <h2 className="serifa text-xl">Cadastre a conta do extrato</h2>
          <p className="mt-2 text-sm">Para conferir um extrato, o app precisa saber de qual conta ele é. Depois de cadastrar, você escolhe o arquivo aqui mesmo. A data de início precisa ser a da primeira linha do extrato, ou anterior; linhas mais antigas são recusadas.</p>
          <FormularioConta dataInicial="" pendente={pendente} aoCriar={cadastrar} aoErro={setErro} />
        </div>
      ) : (
        <>
          <h2 className="serifa text-xl">Receber extrato</h2>
          <label>
            Conta
            <select aria-label="Conta" className="campo-soberano" value={conta} disabled={pendente} onChange={(e) => setConta(e.target.value)}>
              {lista.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
          <CampoExtrato ocr={ocr} setOcr={setOcr} progresso={progresso} pendente={pendente} aoEscolher={(f) => void enviar(f)} />
        </>
      )}
      {pendente && <p role="status">Processando…</p>}
      {erro && <p role="alert" style={{ color: "var(--telha)" }}>{erro}</p>}
    </section>
  );
}
