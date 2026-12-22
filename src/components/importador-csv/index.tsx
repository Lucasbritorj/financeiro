"use client";

// Container de "Enviar arquivo". Só compõe: a pessoa diz o que está enviando e
// cada opção segue o seu caminho. O estado e as RPCs da planilha vivem em
// use-importacao.ts; o extrato do banco em extrato-banco.tsx; a fatura em
// importador-fatura.tsx.

import { useImportacao } from "./use-importacao";
import { PainelUpload } from "./painel-upload";
import { TabelaRevisao, type CategoriaOpcao } from "./tabela-revisao";
import { useState } from 'react';
import ImportadorFatura from '../importador-fatura';
import ExtratoBanco, { type ContaOpcao } from './extrato-banco';
import type { ContaBancaria } from '@/lib/conciliacao-bancaria';

type Modo = 'extrato' | 'fatura' | 'planilha';
const OPCOES: { id: Modo; nome: string; explicacao: string }[] = [
  { id: 'extrato', nome: 'Extrato do banco', explicacao: 'Escolha a conta. Nada vira gasto antes de você conferir.' },
  { id: 'fatura', nome: 'Fatura do cartão', explicacao: 'Escolha o cartão e o mês da fatura.' },
  { id: 'planilha', nome: 'Outra planilha', explicacao: 'Cria lançamentos direto. Não use para extrato do banco.' },
];

export default function ImportadorCsv({ categorias, cartoes=[], contas=[] }: { categorias: CategoriaOpcao[]; cartoes?:{id:string;nome:string}[]; contas?: ContaBancaria[] | null }) {
  const [modo,setModo]=useState<Modo|''>('');
  // Leitura pendente do extrato ou da fatura: a opção não pode mudar no meio.
  const [ocupadoFora,setOcupadoFora]=useState(false);
  const [cadastradas,setCadastradas]=useState<ContaOpcao[]>([]);
  const {
    preset,
    ocr,setOcr,progresso,
    setPreset,
    etapa,
    pendente,
    erro,
    aviso,
    processarArquivo,
    alternarIgnorar,
    mudarCategoria,
    confirmar,
    descartar,
  } = useImportacao();

  if (etapa.fase === "upload") {
    const ocupado = pendente || ocupadoFora;
    return (
      <div className="grid gap-4">
      <fieldset className="grid min-w-0 gap-3">
        <legend className="serifa mb-3 text-xl">O que você quer enviar?</legend>
        <div className="grid gap-3 md:grid-cols-3">
          {OPCOES.map(o=>{
            const marcado=modo===o.id;
            return <div key={o.id} className="vidro-soberano relative grid grid-cols-[auto_1fr] content-start items-start gap-x-3 gap-y-1 p-4" style={{borderColor:marcado?'var(--ouro)':undefined}}>
              <input type="radio" name="tipo-arquivo" id={`tipo-${o.id}`} value={o.id} checked={marcado} disabled={ocupado} aria-describedby={`tipo-${o.id}-explicacao`} onChange={()=>setModo(o.id)} className="relative z-10 mt-1"/>
              <label htmlFor={`tipo-${o.id}`} className="serifa text-base font-medium after:absolute after:inset-0 after:content-['']">{o.nome}</label>
              <p id={`tipo-${o.id}-explicacao`} className="col-start-2 text-sm" style={{color:'var(--grafite)'}}>{o.explicacao}</p>
            </div>;
          })}
        </div>
      </fieldset>
      {modo==='fatura'?<ImportadorFatura cartoes={cartoes} categorias={categorias} aoOcupar={setOcupadoFora}/>:modo==='extrato'?
      <ExtratoBanco contas={contas} cadastradas={cadastradas} aoCadastrar={c=>setCadastradas(atual=>[...atual,c])} aoOcupar={setOcupadoFora}/>:modo==='planilha'?<>
      <p className="border-l-2 pl-4 text-sm" style={{borderColor:'var(--ouro)'}}>Esta opção cria lançamentos direto no seu histórico. Se o arquivo é o extrato do banco, volte e escolha Extrato do banco: assim o gasto não é contado duas vezes.</p>
      <PainelUpload
        ocr={ocr} onOcr={setOcr} progresso={progresso}
        preset={preset}
        onPreset={setPreset}
        onArquivo={processarArquivo}
        pendente={pendente}
        erro={erro}
        aviso={aviso}
      /></>:<p className="text-sm">Escolha uma das opções acima para ver o que falta.</p>
      }</div>
    );
  }

  return (
    <TabelaRevisao
      linhas={etapa.linhas}
      descartadasParse={etapa.descartadasParse}
      categorias={categorias}
      erro={erro}
      pendente={pendente}
      onAlternarIgnorar={alternarIgnorar}
      onMudarCategoria={mudarCategoria}
      onConfirmar={confirmar}
      onDescartar={descartar}
    />
  );
}
