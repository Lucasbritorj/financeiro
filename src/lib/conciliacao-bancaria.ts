export type ContaBancaria = {id:string;nome:string;saldo_inicial:number;data_inicial:string;fechado_ate:string|null;saldo_fechado:number|null};
export type LinhaBancaria = {id:string;data:string;descricao:string;valor:number;movimento_id:string|null;ignorada:boolean;ambigua:boolean;origem:string;motivo_sem_nova:string|null};
export type MovimentoConta = {id:string;data:string;descricao:string;valor:number;transferencia_id:string|null;transacao_id:string|null};
export type CandidatoBancario = {id:string;data_compra:string;descricao:string;valor_total:number;tipo:string;natureza:string;data_vencimento:string|null};
/** O que impede o fechamento, desde o início da conta; a mesma regra da trava do banco. */
export type LancamentoSemConta = {id:string;descricao:string;valor_total:number;tipo:string;forma_pagamento:string;data:string};
export type DetalheConta = {conta:ContaBancaria;saldo:number;linhas:LinhaBancaria[];movimentos:MovimentoConta[];candidatos:CandidatoBancario[];sem_conta:LancamentoSemConta[];sem_conta_total:number;faturas:{id:string;descricao:string;valor:number;data:string;data_vencimento:string}[];historico:{evento:string;created_at:string;detalhes:unknown}[]};

const dias=(de:string,ate:string)=>(Date.parse(ate)-Date.parse(de))/86400000;
/** Mesma regra de fn_linha_pode_ser_pagamento: até 3 dias do pagamento registrado; ou, em boleto e fatura, de 15 dias antes do vencimento até o dia marcado como pago (atraso de até 120 dias). */
export function dataCompativel(linha:Pick<LinhaBancaria,'data'>, pagamento:string, vencimento:string|null) {
 if(dias(pagamento,linha.data)>=-3&&dias(pagamento,linha.data)<=3)return true;
 if(vencimento===null)return false;
 const atraso=dias(vencimento,linha.data);
 return atraso>=-15&&atraso<=120&&(atraso<=15||dias(pagamento,linha.data)<=3);
}
const distancia=(linha:Pick<LinhaBancaria,'data'>,t:CandidatoBancario)=>Math.abs(dias(t.data_vencimento??t.data_compra,linha.data));
/** Sugere candidatos, o mais próximo da linha primeiro; a escolha é sempre explícita, inclusive se houver apenas um. */
export function candidatosParaLinha(linha:Pick<LinhaBancaria,'valor'|'data'>, candidatos:CandidatoBancario[]) {
 return candidatos.filter(t=>t.valor_total===Math.abs(linha.valor)&&t.tipo===(linha.valor<0?'DESPESA':'RECEITA')&&dataCompativel(linha,t.data_compra,t.data_vencimento)).sort((a,b)=>distancia(linha,a)-distancia(linha,b));
}
