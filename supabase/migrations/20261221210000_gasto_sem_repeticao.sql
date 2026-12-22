-- O que já conta como gasto, ou já foi quitado, e ainda não tem movimento bancário.
-- Fonte única da trava, da lista da conferência e do selo do mês.
-- data = quando o dinheiro sai (boleto em aberto: vencimento). competencia = mês em que conta como gasto.
-- vencimento só existe em boleto e fatura: quitar com um clique grava a data de hoje, não a do banco.
-- Dinheiro vivo aparece identificado, porque nunca estará no extrato.
create view public.vw_lancamentos_sem_conta with(security_invoker=true) as
 select t.id,t.user_id,t.descricao,t.valor_total,t.tipo,t.natureza,t.forma_pagamento,
 case when t.forma_pagamento='BOLETO' then coalesce((p.data_pagamento at time zone 'America/Sao_Paulo')::date,t.data_vencimento,t.data_compra) else t.data_compra end as data,
 t.data_compra as competencia,(t.forma_pagamento='BOLETO' and p.data_pagamento is null) as em_aberto,
 case when t.forma_pagamento='BOLETO' then t.data_vencimento end as vencimento
 from public.transacoes_origem t
 left join public.parcelas p on t.forma_pagamento='BOLETO' and p.transacao_id=t.id and p.user_id=t.user_id and p.status='PAGA' and p.deleted_at is null
 where t.deleted_at is null and t.forma_pagamento<>'CREDITO'
 and not exists(select 1 from public.movimentos_conta m where m.user_id=t.user_id and (m.transacao_id=t.id or m.fatura_id=t.fatura_liquidada_id))
 union all
 -- Fatura quitada: o consumo já está nas compras; a linha do banco só pode ser vínculo.
 select f.id,f.user_id,'Fatura '||c.nome||' · '||to_char(f.competencia,'MM/YYYY'),f.valor_total_fatura,'DESPESA','LIQUIDACAO_FATURA','FATURA',q.pago_em,q.pago_em,false,f.data_vencimento
 from public.vw_faturas_consolidadas f
 join public.cartoes_credito c on c.id=f.cartao_id and c.user_id=f.user_id
 join lateral (select (max(p.data_pagamento) at time zone 'America/Sao_Paulo')::date as pago_em from public.parcelas p where p.fatura_id=f.id and p.user_id=f.user_id and p.status='PAGA' and p.deleted_at is null) q on q.pago_em is not null
 where f.status='PAGA' and f.valor_total_fatura>0
 and not exists(select 1 from public.movimentos_conta m where m.fatura_id=f.id)
 and not exists(select 1 from public.transacoes_origem t where t.user_id=f.user_id and t.fatura_liquidada_id=f.id and t.deleted_at is null);
revoke all on public.vw_lancamentos_sem_conta from public,anon,authenticated;
grant select on public.vw_lancamentos_sem_conta to authenticated;
-- A trava procura por valor em cada linha do extrato.
create index transacoes_valor_idx on public.transacoes_origem(user_id,valor_total) where deleted_at is null;

-- A linha do banco pode ser este pagamento? Perto da data registrada; ou, em boleto e fatura, entre 15 dias
-- antes do vencimento e o dia em que foi marcado como pago (p_pago NULL = em aberto), com atraso de até 120 dias.
create function public.fn_linha_pode_ser_pagamento(p_linha date,p_pago date,p_vencimento date) returns boolean
language sql immutable set search_path='' as $$
 select coalesce(abs(p_pago-p_linha)<=3,false) or coalesce(p_linha between p_vencimento-15 and p_vencimento+120
 and (p_pago is null or p_linha<=greatest(p_vencimento+15,p_pago+3)),false);
$$;
revoke all on function public.fn_linha_pode_ser_pagamento(date,date,date) from public,anon,authenticated;

-- Por que uma linha do extrato não pode virar lançamento novo; NULL quando pode.
-- A trava e a tela chamam esta mesma função, para nunca divergirem.
-- jit desligado: roda uma vez por linha do extrato, e compilar custava 10x mais que consultar.
create function public.fn_motivo_sem_nova(p_user_id uuid,p_conta_id uuid,p_descricao text,p_valor bigint,p_data date) returns text
language sql stable set search_path='' set jit=off as $$
 select case
 when public.fn_parece_pagamento_fatura(p_descricao) or (p_valor<0 and exists(
  select 1 from public.faturas f where f.user_id=p_user_id and f.deleted_at is null and f.data_vencimento between p_data-120 and p_data+60
  and public.fn_linha_pode_ser_pagamento(p_data,case when f.status='PAGA' then (select (max(p.data_pagamento) at time zone 'America/Sao_Paulo')::date from public.parcelas p where p.fatura_id=f.id and p.user_id=p_user_id and p.status='PAGA' and p.deleted_at is null) end,f.data_vencimento)
  and (select x.valor_total_fatura from public.vw_faturas_consolidadas x where x.id=f.id)=-p_valor
  and not exists(select 1 from public.movimentos_conta m where m.fatura_id=f.id)))
 then 'Parece pagamento de fatura de cartão. Se ela não estiver nas opções, marque como paga em Contas a pagar e volte para vincular.'
 when exists(select 1 from public.movimentos_conta m where m.user_id=p_user_id and m.conta_id=p_conta_id and m.transferencia_id is not null and m.valor=p_valor and abs(m.data-p_data)<=3 and not exists(select 1 from public.linhas_extrato_conta l where l.movimento_id=m.id))
 then 'Já existe transferência entre suas contas com este valor e data próxima. Vincule à transferência.'
 when exists(select 1 from public.vw_lancamentos_sem_conta s where s.user_id=p_user_id and s.forma_pagamento not in('DINHEIRO','FATURA') and not s.em_aberto and s.valor_total=abs(p_valor) and s.tipo=(case when p_valor<0 then 'DESPESA' else 'RECEITA' end) and public.fn_linha_pode_ser_pagamento(p_data,s.data,s.vencimento))
 then 'Já existe lançamento com este valor e data próxima. Vincule para não contar duas vezes.'
 when p_valor<0 and exists(select 1 from public.vw_lancamentos_sem_conta s where s.user_id=p_user_id and s.forma_pagamento='BOLETO' and s.em_aberto and s.valor_total=-p_valor and public.fn_linha_pode_ser_pagamento(p_data,null,s.vencimento))
 then 'Há boleto em aberto com este valor, que já conta como gasto. Marque como pago em Contas a pagar e volte para vincular.'
 end;
$$;
revoke all on function public.fn_motivo_sem_nova(uuid,uuid,text,bigint,date) from public,anon,authenticated;

-- Amplia as funções vigentes sem copiar o corpo. Falha se o contrato mudar.
do $migracao$
declare ddl text;par text[];
begin
 -- Conciliação: linha nova não repete gasto; fatura usa o valor cobrado, já sem os estornos.
 -- Boleto ou fatura quitados em outra data, mas dentro do prazo do vencimento: vale a data do banco, com registro no histórico.
 ddl:=pg_get_functiondef('public.conciliar_linha_conta(uuid,text,uuid,uuid,uuid,uuid)'::regprocedure);
 foreach par slice 1 in array array[
  array[$a$ if public.fn_parece_pagamento_fatura(l.descricao) then raise exception 'Pagamento de fatura: vincule à quitação já registrada em Contas a pagar.' using errcode='FW409';end if;$a$,
   $b$ if public.fn_motivo_sem_nova(u,a.id,l.descricao,l.valor,l.data) is not null then raise exception '%',public.fn_motivo_sem_nova(u,a.id,l.descricao,l.valor,l.data) using errcode='FW409',hint='Se for mesmo outro gasto de igual valor, lance em Transações e vincule a linha a ele.';end if;$b$],
  array[$a$ select sum(valor),(max(data_pagamento)$a$,$b$ select (select x.valor_total_fatura from public.vw_faturas_consolidadas x where x.id=f.id),(max(data_pagamento)$b$],
  array[$a$ if v is null or data_efetiva is null or l.valor<>-v$a$,
   $b$ if abs(data_efetiva-l.data)>3 and public.fn_linha_pode_ser_pagamento(l.data,data_efetiva,f.data_vencimento) then
 select jsonb_object_agg(p.id,p.data_pagamento) into datas from public.parcelas p where p.fatura_id=f.id and p.user_id=u and p.deleted_at is null and p.status='PAGA';
 update public.parcelas set data_pagamento=(l.data+time '12:00') at time zone 'America/Sao_Paulo' where fatura_id=f.id and user_id=u and deleted_at is null and status='PAGA';
 data_efetiva:=l.data;end if;
 if v is null or data_efetiva is null or l.valor<>-v$b$],
  array[$a$ if data_efetiva is null then raise exception 'Quite o boleto em Contas a pagar antes de conciliar.' using errcode='FW409';end if;$a$,
   $b$ if data_efetiva is null then raise exception 'Quite o boleto em Contas a pagar antes de conciliar.' using errcode='FW409';end if;
 if abs(data_efetiva-l.data)>3 and public.fn_linha_pode_ser_pagamento(l.data,data_efetiva,t.data_vencimento) then
 select jsonb_object_agg(p.id,p.data_pagamento) into datas from public.parcelas p where p.transacao_id=t.id and p.user_id=u and p.deleted_at is null and p.status='PAGA';
 update public.parcelas set data_pagamento=(l.data+time '12:00') at time zone 'America/Sao_Paulo' where transacao_id=t.id and user_id=u and deleted_at is null and status='PAGA';
 data_efetiva:=l.data;end if;$b$],
  array['v bigint;data_efetiva date;','v bigint;data_efetiva date;datas jsonb;'],
  array[$a$p_acao,jsonb_build_object('linha_id',l.id,'movimento_id',mid)$a$,$b$p_acao,jsonb_build_object('linha_id',l.id,'movimento_id',mid)||case when datas is null then '{}' else jsonb_build_object('datas_anteriores',datas) end$b$]
 ] loop
  if (length(ddl)-length(replace(ddl,par[1],'')))<>length(par[1]) then raise exception 'Contrato da conciliação mudou; conferir antes de instalar.';end if;
  ddl:=replace(ddl,par[1],par[2]);
 end loop;
 execute ddl;

 -- Desfazer: a data que o banco corrigiu volta a ser a registrada; senão a linha certa deixaria de reconhecer o boleto.
 ddl:=pg_get_functiondef('public.desfazer_conciliacao_conta(uuid)'::regprocedure);
 par:=array[' delete from public.movimentos_conta where id=l.movimento_id and transferencia_id is null;'];
 if (length(ddl)-length(replace(ddl,par[1],'')))<>length(par[1]) then raise exception 'Contrato do desfazer mudou; conferir antes de instalar.';end if;
 execute replace(ddl,par[1],par[1]||$b$
 update public.parcelas p set data_pagamento=d.value::timestamptz from public.historico_conciliacao h cross join lateral jsonb_each_text(h.detalhes->'datas_anteriores') d
 where h.user_id=u and h.conta_id=a.id and h.detalhes->>'movimento_id'=l.movimento_id::text and h.detalhes?'datas_anteriores' and p.id=d.key::uuid and p.user_id=u and p.status='PAGA' and p.deleted_at is null;$b$);

 -- Fechamento: saldo igual não prova que o consumo está certo.
 ddl:=pg_get_functiondef('public.fechar_conciliacao_conta(uuid,date,bigint)'::regprocedure);
 par:=array[' update public.contas_bancarias set fechado_ate=p_ate'];
 if (length(ddl)-length(replace(ddl,par[1],'')))<>length(par[1]) then raise exception 'Contrato do fechamento mudou; conferir antes de instalar.';end if;
 execute replace(ddl,par[1],$b$ if exists(select 1 from public.vw_lancamentos_sem_conta s where s.user_id=u and s.forma_pagamento<>'DINHEIRO' and not s.em_aberto and s.data between a.data_inicial and p_ate) then raise exception 'Há lançamentos no período que não estão em nenhuma conta.' using errcode='FW409',hint='Veja a lista "Lançamentos sem conta": vincule ao extrato, corrija ou exclua o repetido. Se foi pago por outra conta, cadastre e confira essa conta primeiro.';end if;
$b$||par[1]);

 -- Consulta: entrega à tela o motivo de cada linha e tudo o que trava o fechamento, desde o início da conta.
 ddl:=pg_get_functiondef('public.consultar_conta_bancaria(uuid,date,date)'::regprocedure);
 foreach par slice 1 in array array[
  array['coalesce(jsonb_agg(to_jsonb(l) order by data,id)',$b$coalesce(jsonb_agg(to_jsonb(l)||jsonb_build_object('motivo_sem_nova',case when l.movimento_id is null and not l.ignorada then public.fn_motivo_sem_nova(u,a.id,l.descricao,l.valor,l.data) end) order by data,id)$b$],
  array['sum(p.valor) as valor','(select x.valor_total_fatura from public.vw_faturas_consolidadas x where x.id=f.id) as valor,f.data_vencimento'],
  array['having (max(p.data_pagamento) at time zone ''America/Sao_Paulo'')::date between p_de-3 and p_ate+3','having (max(p.data_pagamento) at time zone ''America/Sao_Paulo'')::date between p_de-3 and p_ate+3 or f.data_vencimento between p_de-120 and p_ate+15'],
  array['t.valor_total,t.tipo,t.natureza from public.transacoes_origem t','t.valor_total,t.tipo,t.natureza,case when t.forma_pagamento=''BOLETO'' then t.data_vencimento end as data_vencimento from public.transacoes_origem t'],
  array['and coalesce((p.data_pagamento at time zone ''America/Sao_Paulo'')::date,t.data_compra) between p_de-3 and p_ate+3','and (coalesce((p.data_pagamento at time zone ''America/Sao_Paulo'')::date,t.data_compra) between p_de-3 and p_ate+3 or (t.forma_pagamento=''BOLETO'' and t.data_vencimento between p_de-120 and p_ate+15))'],
  array[$a$'faturas',faturas,'historico',historico)$a$,$b$'faturas',faturas,'historico',historico)||(
  select jsonb_build_object('sem_conta_total',count(*),'sem_conta',coalesce(jsonb_agg(to_jsonb(s)-'n' order by s.n) filter(where s.n<=200),'[]'))
  from (select v.id,v.descricao,v.valor_total,v.tipo,v.forma_pagamento,v.data,row_number() over(order by v.data,v.id) as n from public.vw_lancamentos_sem_conta v where v.user_id=u and v.forma_pagamento<>'DINHEIRO' and not v.em_aberto and v.data between a.data_inicial and p_ate) s)$b$]
 ] loop
  if (length(ddl)-length(replace(ddl,par[1],'')))<>length(par[1]) then raise exception 'Contrato da consulta mudou; conferir antes de instalar.';end if;
  ddl:=replace(ddl,par[1],par[2]);
 end loop;
 execute ddl;
end $migracao$;
