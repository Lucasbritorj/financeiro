"use client";
// Recebimento de extrato de conta bancária, compartilhado por Contas e Enviar
// arquivo: valida, lê (com OCR opcional) e manda para importar_extrato_conta.
// As linhas ficam separadas dos lançamentos até a conferência: nada vira gasto.
import {useState} from 'react';
import {createClient} from '@/lib/supabase/client';
import {hojeSaoPaulo} from '@/lib/data';
import {lerArquivoImportacao} from '@/lib/leitura-arquivo';
import {origemPorExtensao,extensaoDoArquivo} from '@/lib/importacao-preview';
import {validarTamanhoArquivoImportacao,validarTetoLinhasImportacao} from '@/lib/csv';
import {mesComMaisLinhas} from '@/lib/extrato-envio';
import {erroPrevisto,explicarLeitura} from '@/lib/erros';
import type {Json} from '@/lib/database.types';

export function useReceberExtrato() {
 const [ocr,setOcr]=useState(false);const [progresso,setProgresso]=useState('');
 /** Lança Error (ou o erro da RPC) quando algo falha; devolve o resumo do que foi recebido. */
 async function receber(arquivo:File,conta:string) {
  const tamanho=validarTamanhoArquivoImportacao(arquivo.size);if(tamanho)throw erroPrevisto(tamanho);
  const origem=origemPorExtensao(extensaoDoArquivo(arquivo.name));
  const parsed=await explicarLeitura(arquivo.name,lerArquivoImportacao(arquivo,origem,'itau',{ocr,progresso:setProgresso}));const limite=validarTetoLinhasImportacao(parsed.linhas.length);if(limite)throw erroPrevisto(limite);
  if(!parsed.linhas.length)throw erroPrevisto('Nenhuma linha reconhecida. Confira o formato.');
  const r=await createClient().rpc('importar_extrato_conta',{p_conta_id:conta,p_origem:origem,p_linhas:parsed.linhas as unknown as Json});
  if(r.error)throw r.error;
  return {linhas:parsed.linhas.length,descartadas:parsed.descartadas,mes:mesComMaisLinhas(parsed.linhas,hojeSaoPaulo().slice(0,7))};
 }
 return {ocr,setOcr,progresso,receber};
}

export function CampoExtrato({ocr,setOcr,progresso,pendente,aoEscolher}:{ocr:boolean;setOcr:(v:boolean)=>void;progresso:string;pendente:boolean;aoEscolher:(arquivo:File)=>void}) {
 return <><label>Arquivo para a conta selecionada<input className="campo-soberano" type="file" accept=".csv,.ofx,.ofc,.xlsx,.pdf" disabled={pendente} onChange={e=>{const f=e.target.files?.[0];if(f)aoEscolher(f);e.target.value='';}}/></label><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={ocr} onChange={e=>setOcr(e.target.checked)} disabled={pendente}/>Ler PDF digitalizado com OCR</label><p className="text-sm">Prefira OFX ou CSV. Linhas recebidas ficam separadas dos lançamentos até você conferir. Arquivos diferentes sem identificador podem trazer repetições que exigem revisão.</p>{pendente&&progresso&&<p role="status">{progresso}</p>}</>;
}
