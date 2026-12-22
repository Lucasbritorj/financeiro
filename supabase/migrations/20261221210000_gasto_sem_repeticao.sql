-- Lançamentos à vista ainda sem movimento bancário. Fonte única da conferência,
-- do fechamento e do selo do mês. Boleto entra só depois de pago, na data do
-- pagamento; dinheiro vivo aparece identificado, porque nunca estará no extrato.
create view public.vw_lancamentos_sem_conta with(security_invoker=true) as
 select t.id,t.user_id,t.descricao,t.valor_total,t.tipo,t.natureza,t.forma_pagamento,
 case when t.forma_pagamento='BOLETO' then (p.data_pagamento at time zone 'America/Sao_Paulo')::date else t.data_compra end as data
 from public.transacoes_origem t
 left join public.parcelas p on t.forma_pagamento='BOLETO' and p.transacao_id=t.id and p.user_id=t.user_id and p.status='PAGA' and p.deleted_at is null
 where t.deleted_at is null and t.forma_pagamento<>'CREDITO'
 and (t.forma_pagamento<>'BOLETO' or p.data_pagamento is not null)
 and not exists(select 1 from public.movimentos_conta m where m.user_id=t.user_id and (m.transacao_id=t.id or m.fatura_id=t.fatura_liquidada_id));
revoke all on public.vw_lancamentos_sem_conta from public,anon,authenticated;
grant select on public.vw_lancamentos_sem_conta to authenticated;

-- Amplia as funções vigentes sem copiar o corpo. Falha se o contrato mudar.
do $migracao$
declare ddl text;antigo text;
begin
 -- Registrar uma linha como nova não pode repetir um gasto que já existe.
 ddl:=pg_get_functiondef('public.conciliar_linha_conta(uuid,text,uuid,uuid,uuid,uuid)'::regprocedure);
 antigo:=' tid:=(public.processar_transacao_completa(l.descricao,';
 if (length(ddl)-length(replace(ddl,antigo,'')))<>length(antigo) then raise exception 'Contrato da conciliação mudou; conferir antes de instalar.';end if;
 execute replace(ddl,antigo,$novo$ if exists(select 1 from public.vw_lancamentos_sem_conta s where s.user_id=u and s.forma_pagamento<>'DINHEIRO' and s.valor_total=abs(l.valor) and s.tipo=(case when l.valor<0 then 'DESPESA' else 'RECEITA' end) and abs(s.data-l.data)<=3) then raise exception 'Já existe um lançamento com este valor e data próxima.' using errcode='FW409',hint='Vincule a movimentação ao lançamento existente. Registrar de novo contaria o mesmo valor duas vezes.';end if;
$novo$||antigo);

 -- Saldo igual não prova que o consumo está certo: lançamento solto pode ser repetição.
 ddl:=pg_get_functiondef('public.fechar_conciliacao_conta(uuid,date,bigint)'::regprocedure);
 antigo:=' update public.contas_bancarias set fechado_ate=p_ate';
 if (length(ddl)-length(replace(ddl,antigo,'')))<>length(antigo) then raise exception 'Contrato do fechamento mudou; conferir antes de instalar.';end if;
 execute replace(ddl,antigo,$novo$ if exists(select 1 from public.vw_lancamentos_sem_conta s where s.user_id=u and s.forma_pagamento<>'DINHEIRO' and s.data between a.data_inicial and p_ate) then raise exception 'Há lançamentos no período que não estão em nenhuma conta.' using errcode='FW409',hint='Veja a lista "Lançamentos sem conta": vincule ao extrato, corrija ou exclua o repetido. Se foi pago por outra conta, cadastre e confira essa conta primeiro.';end if;
$novo$||antigo);

 -- A tela precisa saber quais candidatos são dinheiro vivo.
 ddl:=pg_get_functiondef('public.consultar_conta_bancaria(uuid,date,date)'::regprocedure);
 antigo:='t.valor_total,t.tipo,t.natureza from public.transacoes_origem t';
 if (length(ddl)-length(replace(ddl,antigo,'')))<>length(antigo) then raise exception 'Contrato dos candidatos mudou; conferir antes de instalar.';end if;
 execute replace(ddl,antigo,'t.valor_total,t.tipo,t.natureza,t.forma_pagamento from public.transacoes_origem t');
end $migracao$;
