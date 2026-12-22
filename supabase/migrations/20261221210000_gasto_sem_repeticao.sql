-- O que já conta como gasto, ou já foi quitado, e ainda não tem movimento bancário.
-- Fonte única da trava, da lista da conferência e do selo do mês.
-- data = quando o dinheiro sai (boleto em aberto: vencimento). competencia = mês em que conta como gasto.
-- Dinheiro vivo aparece identificado, porque nunca estará no extrato.
create view public.vw_lancamentos_sem_conta with(security_invoker=true) as
 select t.id,t.user_id,t.descricao,t.valor_total,t.tipo,t.natureza,t.forma_pagamento,
 case when t.forma_pagamento='BOLETO' then coalesce((p.data_pagamento at time zone 'America/Sao_Paulo')::date,t.data_vencimento,t.data_compra) else t.data_compra end as data,
 t.data_compra as competencia,(t.forma_pagamento='BOLETO' and p.data_pagamento is null) as em_aberto
 from public.transacoes_origem t
 left join public.parcelas p on t.forma_pagamento='BOLETO' and p.transacao_id=t.id and p.user_id=t.user_id and p.status='PAGA' and p.deleted_at is null
 where t.deleted_at is null and t.forma_pagamento<>'CREDITO'
 and not exists(select 1 from public.movimentos_conta m where m.user_id=t.user_id and (m.transacao_id=t.id or m.fatura_id=t.fatura_liquidada_id))
 union all
 -- Fatura quitada: o consumo já está nas compras; a linha do banco só pode ser vínculo.
 select f.id,f.user_id,'Fatura '||c.nome||' · '||to_char(f.competencia,'MM/YYYY'),f.valor_total_fatura,'DESPESA','LIQUIDACAO_FATURA','FATURA',q.pago_em,q.pago_em,false
 from public.vw_faturas_consolidadas f
 join public.cartoes_credito c on c.id=f.cartao_id and c.user_id=f.user_id
 join lateral (select (max(p.data_pagamento) at time zone 'America/Sao_Paulo')::date as pago_em from public.parcelas p where p.fatura_id=f.id and p.user_id=f.user_id and p.status='PAGA' and p.deleted_at is null) q on q.pago_em is not null
 where f.status='PAGA' and f.valor_total_fatura>0
 and not exists(select 1 from public.movimentos_conta m where m.fatura_id=f.id)
 and not exists(select 1 from public.transacoes_origem t where t.user_id=f.user_id and t.fatura_liquidada_id=f.id and t.deleted_at is null);
revoke all on public.vw_lancamentos_sem_conta from public,anon,authenticated;
grant select on public.vw_lancamentos_sem_conta to authenticated;

-- Por que uma linha do extrato não pode virar lançamento novo; NULL quando pode.
-- A trava e a tela chamam esta mesma função, para nunca divergirem.
create function public.fn_motivo_sem_nova(p_user_id uuid,p_conta_id uuid,p_descricao text,p_valor bigint,p_data date) returns text
language sql stable set search_path='' as $$
 select case
 when public.fn_parece_pagamento_fatura(p_descricao) or (p_valor<0 and (
  exists(select 1 from public.vw_lancamentos_sem_conta s where s.user_id=p_user_id and s.forma_pagamento='FATURA' and s.valor_total=-p_valor and abs(s.data-p_data)<=3)
  or exists(select 1 from public.vw_faturas_consolidadas f where f.user_id=p_user_id and f.valor_total_fatura=-p_valor and abs(f.data_vencimento-p_data)<=10 and not exists(select 1 from public.movimentos_conta m where m.fatura_id=f.id))))
 then 'Parece pagamento de fatura de cartão. Registre a quitação em Contas a pagar, se faltar, e vincule aqui.'
 when exists(select 1 from public.movimentos_conta m where m.user_id=p_user_id and m.conta_id=p_conta_id and m.transferencia_id is not null and m.valor=p_valor and abs(m.data-p_data)<=3 and not exists(select 1 from public.linhas_extrato_conta l where l.movimento_id=m.id))
 then 'Já existe transferência entre suas contas com este valor e data próxima. Vincule à transferência.'
 when exists(select 1 from public.vw_lancamentos_sem_conta s where s.user_id=p_user_id and s.forma_pagamento not in('DINHEIRO','FATURA') and not s.em_aberto and s.valor_total=abs(p_valor) and s.tipo=(case when p_valor<0 then 'DESPESA' else 'RECEITA' end) and abs(s.data-p_data)<=3)
 then 'Já existe lançamento com este valor e data próxima. Vincule para não contar duas vezes.'
 when p_valor<0 and exists(select 1 from public.vw_lancamentos_sem_conta s where s.user_id=p_user_id and s.em_aberto and s.valor_total=-p_valor and abs(s.data-p_data)<=15)
 then 'Há boleto em aberto com este valor, que já conta como gasto. Quite em Contas a pagar e depois vincule aqui.'
 end;
$$;
revoke all on function public.fn_motivo_sem_nova(uuid,uuid,text,bigint,date) from public,anon,authenticated;

-- Amplia as funções vigentes sem copiar o corpo. Falha se o contrato mudar.
do $migracao$
declare ddl text;par text[];
begin
 -- Conciliação: linha nova não repete gasto; fatura usa o valor cobrado, já sem os estornos.
 ddl:=pg_get_functiondef('public.conciliar_linha_conta(uuid,text,uuid,uuid,uuid,uuid)'::regprocedure);
 foreach par slice 1 in array array[
  array[$a$ if public.fn_parece_pagamento_fatura(l.descricao) then raise exception 'Pagamento de fatura: vincule à quitação já registrada em Contas a pagar.' using errcode='FW409';end if;$a$,
   $b$ if public.fn_motivo_sem_nova(u,a.id,l.descricao,l.valor,l.data) is not null then raise exception '%',public.fn_motivo_sem_nova(u,a.id,l.descricao,l.valor,l.data) using errcode='FW409',hint='Se for mesmo outro gasto de igual valor, lance em Transações e vincule a linha a ele.';end if;$b$],
  array[$a$ select sum(valor),(max(data_pagamento)$a$,$b$ select (select x.valor_total_fatura from public.vw_faturas_consolidadas x where x.id=f.id),(max(data_pagamento)$b$]
 ] loop
  if (length(ddl)-length(replace(ddl,par[1],'')))<>length(par[1]) then raise exception 'Contrato da conciliação mudou; conferir antes de instalar.';end if;
  ddl:=replace(ddl,par[1],par[2]);
 end loop;
 execute ddl;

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
  array['sum(p.valor) as valor','(select x.valor_total_fatura from public.vw_faturas_consolidadas x where x.id=f.id) as valor'],
  array[$a$'faturas',faturas,'historico',historico)$a$,$b$'faturas',faturas,'historico',historico)||(
  select jsonb_build_object('sem_conta_total',count(*),'sem_conta',coalesce(jsonb_agg(to_jsonb(s)-'n' order by s.n) filter(where s.n<=200),'[]'))
  from (select v.id,v.descricao,v.valor_total,v.tipo,v.forma_pagamento,v.data,row_number() over(order by v.data,v.id) as n from public.vw_lancamentos_sem_conta v where v.user_id=u and v.forma_pagamento<>'DINHEIRO' and not v.em_aberto and v.data between a.data_inicial and p_ate) s)$b$]
 ] loop
  if (length(ddl)-length(replace(ddl,par[1],'')))<>length(par[1]) then raise exception 'Contrato da consulta mudou; conferir antes de instalar.';end if;
  ddl:=replace(ddl,par[1],par[2]);
 end loop;
 execute ddl;
end $migracao$;
