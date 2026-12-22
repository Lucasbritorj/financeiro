"use client";
import {useState} from 'react';
import Link from 'next/link';
import {createClient} from '@/lib/supabase/client';
import {mensagemDeErro} from '@/lib/erros';
import {formatarCentavos,formatarData} from '@/lib/money';
import {candidatosParaLinha,dataCompativel,type LinhaBancaria,type DetalheConta} from '@/lib/conciliacao-bancaria';

function Linha({linha,detalhe,atualizar}:{linha:LinhaBancaria;detalhe:DetalheConta;atualizar:()=>void}) {
 const [escolha,setEscolha]=useState('');const [erro,setErro]=useState('');const [pendente,setPendente]=useState(false);
 const finalizada=linha.movimento_id!==null||linha.ignorada;
 const candidatos=candidatosParaLinha(linha,detalhe.candidatos);const motivo=linha.motivo_sem_nova;
 const faturas=(detalhe.faturas??[]).filter(f=>linha.valor===-f.valor&&dataCompativel(linha,f.data,f.data_vencimento));
 const transferencias=detalhe.movimentos.filter(m=>m.transferencia_id&&m.valor===linha.valor&&Math.abs(Date.parse(m.data)-Date.parse(linha.data))<=3*86400000&&!detalhe.linhas.some(l=>l.movimento_id===m.id));
 async function executar(desfazer=false) {
  setErro('');setPendente(true);
  try{
   const db=createClient();const [acao,id]=escolha.split(':');
   const {error}=desfazer?await db.rpc('desfazer_conciliacao_conta',{p_linha_id:linha.id}):await db.rpc('conciliar_linha_conta',{p_linha_id:linha.id,p_acao:acao,p_transacao_id:acao==='VINCULAR'?id:null,p_movimento_id:acao==='TRANSFERENCIA'?id:null,p_fatura_id:acao==='FATURA'?id:null});
   if(error)throw error;atualizar();
  }catch(e){setErro(mensagemDeErro(e));}finally{setPendente(false);}
 }
 return <section className="min-w-0 rounded-xl border p-4" style={{borderColor:'var(--borda)'}} aria-label={`Movimentação ${linha.descricao}`}>
  <div className="flex flex-wrap justify-between gap-2"><p className="min-w-0 break-words font-medium">{linha.descricao}</p><span className="numero-soberano shrink-0">{formatarCentavos(linha.valor)}</span></div>
  <p className="mt-2 text-sm">{linha.data.split('-').reverse().join('/')} · {linha.ignorada?'Ignorada na revisão':linha.movimento_id?'Conciliada':'A conferir'}</p>
  {linha.ambigua&&!finalizada&&<p className="mt-2 text-sm" style={{color:'var(--ouro)'}}>Existe outra linha com a mesma data, valor e descrição. Confira se é outra compra ou uma repetição de arquivo.</p>}
  {finalizada?<button className="botao-fantasma mt-3" disabled={pendente} onClick={()=>void executar(true)}>Desfazer conferência</button>:<div className="mt-3 grid gap-3"><label className="text-sm">Como tratar esta movimentação<select className="campo-soberano" value={escolha} onChange={e=>setEscolha(e.target.value)}><option value="">Escolha após conferir</option>{candidatos.map(t=><option key={t.id} value={'VINCULAR:'+t.id}>Vincular: {t.descricao} · {t.data_vencimento?'vence em '+formatarData(t.data_vencimento):formatarData(t.data_compra)}{t.natureza==='LIQUIDACAO_FATURA'?' · quitação de fatura':''}</option>)}{faturas.map(f=><option key={f.id} value={'FATURA:'+f.id}>Quitação: {f.descricao} · vence em {formatarData(f.data_vencimento)}</option>)}{transferencias.map(t=><option key={t.id} value={'TRANSFERENCIA:'+t.id}>Transferência própria: {t.descricao}</option>)}{!motivo&&<option value="NOVA">Registrar nova {linha.valor<0?'despesa':'receita'}</option>}<option value="IGNORAR">Ignorar: confirme que não deve entrar nesta conferência</option></select></label>{motivo&&<p className="text-sm">{motivo} Se for mesmo outro gasto de igual valor, lance em <Link className="underline" href="/transacoes">Transações</Link> e volte para vincular. Boleto ou fatura marcados em outro dia ficam com a data do banco.</p>}<button className="botao-fantasma justify-self-start" disabled={!escolha||pendente} onClick={()=>void executar()}>{pendente?'Conferindo…':'Confirmar tratamento'}</button></div>}
  {erro&&<p role="alert" className="mt-3 text-sm">{erro}</p>}
 </section>;
}
export default function RevisaoConciliacao({detalhe,atualizar}:{detalhe:DetalheConta;atualizar:()=>void}) {
 const soltos=detalhe.sem_conta;const ocultos=detalhe.sem_conta_total-soltos.length;
 return <><section className="vidro-soberano grid min-w-0 gap-3 p-5" aria-label="Lançamentos sem conta"><h2 className="serifa text-xl">Lançamentos sem conta</h2>{soltos.length?<><p className="text-sm">Desde o início desta conta até o fim do mês escolhido, estes lançamentos não estão ligados a nenhum extrato. Vincule no mês de cada um, ou corrija e exclua o repetido em <Link className="underline" href="/transacoes">Transações</Link> (faturas, em <Link className="underline" href="/faturas">Contas a pagar</Link>). O mês só fecha quando a lista estiver vazia.</p><ul className="grid gap-2 text-sm">{soltos.map(t=><li key={t.id} className="flex flex-wrap justify-between gap-2"><span className="min-w-0 break-words">{t.data.split('-').reverse().join('/')} · {t.descricao}</span><span className="numero-soberano shrink-0">{t.tipo==='DESPESA'?'−':'+'} {formatarCentavos(t.valor_total)}</span></li>)}{ocultos>0&&<li>E mais {ocultos}. Resolva os mais antigos primeiro.</li>}</ul></>:<p className="text-sm">Nenhum lançamento está fora das contas até o fim deste mês.</p>}</section><section className="grid min-w-0 gap-3" aria-label="Conferência do extrato"><h2 className="serifa text-xl">Conferência do extrato</h2><p className="text-sm">Confira cada vínculo. Pagamentos de cartão devem ser vinculados à quitação registrada em Contas a pagar. Para Pix entre contas suas, registre primeiro a transferência.</p>{detalhe.linhas.length?detalhe.linhas.map(l=><Linha key={l.id+String(l.movimento_id)+String(l.ignorada)} linha={l} detalhe={detalhe} atualizar={atualizar}/>):<p>Nenhuma movimentação bancária recebida neste período.</p>}</section></>;
}
