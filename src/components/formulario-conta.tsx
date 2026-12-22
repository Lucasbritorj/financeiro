"use client";
// Cadastro de conta bancária, compartilhado por Contas e Enviar arquivo.
import {hojeSaoPaulo} from '@/lib/data';
import {lerCentavosComZero} from '@/lib/orcamentos-mensais';

export type NovaConta={p_nome:string;p_saldo_inicial:number;p_data_inicial:string};

// dataInicial vazia em Enviar arquivo: sugerir hoje faria o extrato de um mês passado ser recusado.
export default function FormularioConta({pendente,aoCriar,aoErro,dataInicial=hojeSaoPaulo()}:{dataInicial?:string;pendente:boolean;aoCriar:(conta:NovaConta)=>void;aoErro:(mensagem:string)=>void}) {
 function enviar(event:React.FormEvent<HTMLFormElement>) {
  event.preventDefault();const f=new FormData(event.currentTarget);const v=lerCentavosComZero(String(f.get('saldo')));
  if(v===null||!Number.isSafeInteger(v)){aoErro('Informe um saldo inicial válido.');return;}
  aoCriar({p_nome:String(f.get('nome')),p_saldo_inicial:v,p_data_inicial:String(f.get('data'))});
 }
 return <form onSubmit={enviar} className="mt-4 grid gap-3 sm:grid-cols-2"><label>Nome da conta<input className="campo-soberano" name="nome" required maxLength={100}/></label><label>Saldo inicial em reais<input className="campo-soberano" name="saldo" inputMode="decimal" required defaultValue="0,00"/></label><label>Data de início<input className="campo-soberano" name="data" type="date" min="2000-01-01" max="2099-12-31" required defaultValue={dataInicial}/></label><p className="self-center text-sm">Informe o saldo antes das movimentações dessa data. Saldos negativos são aceitos.</p><button className="botao-soberano justify-self-start" disabled={pendente}>Cadastrar conta</button></form>;
}
