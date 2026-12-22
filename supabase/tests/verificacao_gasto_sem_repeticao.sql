begin;
-- Um gasto existe uma vez só, mesmo lançado à mão, recebido no extrato e desfeito.
do $$
declare u uuid:='00000000-0000-0000-0000-0000000000f1';outro uuid:='00000000-0000-0000-0000-0000000000f2';a uuid;b uuid;t uuid;l1 uuid;l2 uuid;n int;dica text;
begin
 insert into auth.users(id) values(u),(outro);
 -- CA6: lançamento solto de outro titular não pode interferir.
 perform set_config('request.jwt.claims',jsonb_build_object('sub',outro)::text,true);
 perform public.processar_transacao_completa('MERCADO DO OUTRO',1200,'DESPESA','DEBITO',null,'2026-10-03',1);

 perform set_config('request.jwt.claims',jsonb_build_object('sub',u)::text,true);
 a:=(public.criar_conta_bancaria('Conta A',10000,'2026-10-01')->>'id')::uuid;
 t:=(public.processar_transacao_completa('Mercado à mão',1200,'DESPESA','DEBITO',null,'2026-10-02',1)->>'transacao_id')::uuid;
 perform public.importar_extrato_conta(a,'OFX','[{"data":"2026-10-03","valor":-1200,"descricao":"MERCADO","id_externo":"X1"},{"data":"2026-10-04","valor":-1200,"descricao":"MERCADO","id_externo":"X2"}]');
 select id into l1 from public.linhas_extrato_conta where conta_id=a and id_externo='X1';
 select id into l2 from public.linhas_extrato_conta where conta_id=a and id_externo='X2';

 -- CA1: a linha compatível não vira um segundo gasto.
 begin perform public.conciliar_linha_conta(l1,'NOVA');raise exception 'CA1: gasto dobrado aceito';
 exception when sqlstate 'FW409' then get stacked diagnostics dica=pg_exception_hint;if coalesce(dica,'')='' then raise exception 'CA1: recusa sem orientação';end if;end;
 if (select sum(valor_total) from public.transacoes_origem where user_id=u and deleted_at is null)<>1200 then raise exception 'CA1: total mudou';end if;

 -- Duas compras reais iguais: vincula a primeira e registra a segunda.
 perform public.conciliar_linha_conta(l1,'VINCULAR',t);
 perform public.conciliar_linha_conta(l2,'NOVA');
 if (select sum(valor_total) from public.transacoes_origem where user_id=u and deleted_at is null)<>2400 then raise exception 'compras iguais perdidas';end if;

 -- CA2: desfazer preserva o lançamento; registrar de novo dobraria.
 perform public.desfazer_conciliacao_conta(l2);
 begin perform public.conciliar_linha_conta(l2,'NOVA');raise exception 'CA2: desfazer e registrar dobrou o gasto';exception when sqlstate 'FW409' then null;end;
 select id into t from public.transacoes_origem where user_id=u and deleted_at is null and data_compra='2026-10-04';
 perform public.conciliar_linha_conta(l2,'VINCULAR',t);
 select count(*) into n from public.transacoes_origem where user_id=u and deleted_at is null;
 if n<>2 then raise exception 'CA2: esperados 2 lançamentos, há %',n;end if;

 -- CA3: saldo igual não basta; valor digitado errado deixa um lançamento solto.
 t:=(public.processar_transacao_completa('Farmácia digitada errado',990,'DESPESA','PIX',null,'2026-10-05',1)->>'transacao_id')::uuid;
 begin perform public.fechar_conciliacao_conta(a,'2026-10-31',7600);raise exception 'CA3: mês fechado com gasto sem conta';
 exception when sqlstate 'FW409' then get stacked diagnostics dica=pg_exception_hint;if coalesce(dica,'')='' then raise exception 'CA3: recusa sem orientação';end if;end;
 select count(*) into n from public.vw_lancamentos_sem_conta where user_id=u and id=t;
 if n<>1 then raise exception 'CA5: lançamento solto não listado';end if;
 perform public.excluir_transacao(t);

 -- Boleto só conta depois de pago, na data do pagamento, e também não pode dobrar.
 t:=(public.criar_boleto('Boleto da escola',850,'2026-10-20','2026-09-01',null)->>'transacao_id')::uuid;
 if not (select em_aberto from public.vw_lancamentos_sem_conta where user_id=u and id=t) then raise exception 'boleto em aberto sem marca';end if;
 perform public.pagar_boleto(t,'2026-10-20 23:30:00-03');
 if (select data from public.vw_lancamentos_sem_conta where user_id=u and id=t)<>'2026-10-20' then raise exception 'boleto pago fora da data de São Paulo';end if;
 perform public.importar_extrato_conta(a,'OFX','[{"data":"2026-10-20","valor":-850,"descricao":"PAGTO ESCOLA","id_externo":"X4"}]');
 select id into l1 from public.linhas_extrato_conta where conta_id=a and id_externo='X4';
 begin perform public.conciliar_linha_conta(l1,'NOVA');raise exception 'boleto dobrado aceito';exception when sqlstate 'FW409' then null;end;
 perform public.conciliar_linha_conta(l1,'VINCULAR',t);

 -- Anterior ao saldo inicial da conta: não trava.
 t:=(public.processar_transacao_completa('Lançamento antigo',500,'DESPESA','PIX',null,'2026-09-30',1)->>'transacao_id')::uuid;
 -- CA4: dinheiro vivo não aparece no extrato e não trava a conta.
 perform public.processar_transacao_completa('Feira em dinheiro',300,'DESPESA','DINHEIRO',null,'2026-10-06',1);
 perform public.importar_extrato_conta(a,'OFX','[{"data":"2026-10-06","valor":-300,"descricao":"PADARIA","id_externo":"X3"}]');
 perform public.conciliar_linha_conta((select id from public.linhas_extrato_conta where conta_id=a and id_externo='X3'),'NOVA');
 -- Gasto do dia seguinte ao fechamento não trava o período anterior.
 perform public.processar_transacao_completa('Compra de novembro',700,'DESPESA','DEBITO',null,'2026-11-01',1);
 perform public.fechar_conciliacao_conta(a,'2026-10-31',6450);
 if (select fechado_ate from public.contas_bancarias where id=a)<>'2026-10-31' then raise exception 'CA4: mês correto não fechou';end if;

 if has_table_privilege('anon','public.vw_lancamentos_sem_conta','select') or has_table_privilege('authenticated','public.vw_lancamentos_sem_conta','insert') then raise exception 'permissões da visão';end if;
 raise notice 'OK: 14/14 asserts gasto sem repetição, desfazer, boleto, fechamento, dinheiro vivo e isolamento';
end $$;
-- Achados da revisão: boleto em aberto, quitação de fatura, transferência e mês do bloqueio.
do $$
declare u uuid:='00000000-0000-0000-0000-0000000000f3';a uuid;b uuid;c uuid;t uuid;l uuid;f uuid;r jsonb;n int;falhas text:='';
begin
 insert into auth.users(id) values(u);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u)::text,true);
 a:=(public.criar_conta_bancaria('Conta A',1000000,'2026-09-01')->>'id')::uuid;
 b:=(public.criar_conta_bancaria('Conta B',0,'2026-09-01')->>'id')::uuid;

 -- CA1: boleto em aberto já conta como gasto na competência.
 t:=(public.criar_boleto('Aluguel',85000,'2026-10-05','2026-09-01',null)->>'transacao_id')::uuid;
 perform public.importar_extrato_conta(a,'OFX','[{"data":"2026-10-08","valor":-85000,"descricao":"PAGTO IMOBILIARIA","id_externo":"B1"}]');
 select id into l from public.linhas_extrato_conta where user_id=u and id_externo='B1';
 begin perform public.conciliar_linha_conta(l,'NOVA');falhas:=falhas||' [boleto em aberto dobrou]';exception when sqlstate 'FW409' then null;end;

 -- CA1: quitação de fatura com texto que o banco inventou não vira gasto novo.
 insert into public.cartoes_credito(user_id,nome,limite_total,dia_fechamento,dia_vencimento) values(u,'Cartão',1000000,20,28) returning id into c;
 perform public.processar_transacao_completa('Compra grande',520000,'DESPESA','CREDITO',c,'2026-09-05',1);
 perform public.processar_transacao_completa('Estorno parcial',20000,'RECEITA','CREDITO',c,'2026-09-06',1);
 select id into f from public.faturas where user_id=u;
 perform public.importar_extrato_conta(a,'OFX','[{"data":"2026-09-28","valor":-500000,"descricao":"DEB AUT ITAUCARD","id_externo":"F1"}]');
 select id into l from public.linhas_extrato_conta where user_id=u and id_externo='F1';
 begin perform public.conciliar_linha_conta(l,'NOVA');falhas:=falhas||' [fatura em aberto dobrou]';exception when sqlstate 'FW409' then null;end;
 update public.parcelas set status='PAGA',data_pagamento='2026-09-28 12:00:00-03' where fatura_id=f;update public.faturas set status='PAGA' where id=f;
 begin perform public.conciliar_linha_conta(l,'NOVA');falhas:=falhas||' [fatura quitada dobrou]';exception when sqlstate 'FW409' then null;end;
 -- Fatura com estorno vincula pelo valor cobrado, já descontado o crédito.
 begin perform public.conciliar_linha_conta(l,'FATURA',null,null,null,f);exception when sqlstate 'FW400' or sqlstate 'FW409' then falhas:=falhas||' [fatura com estorno não vincula]';end;

 -- CA1: transferência entre contas próprias não vira gasto.
 perform public.transferir_entre_contas(a,b,30000,'2026-09-10',gen_random_uuid());
 perform public.importar_extrato_conta(a,'OFX','[{"data":"2026-09-11","valor":-30000,"descricao":"PIX ENVIADO","id_externo":"T1"}]');
 select id into l from public.linhas_extrato_conta where user_id=u and id_externo='T1';
 begin perform public.conciliar_linha_conta(l,'NOVA');falhas:=falhas||' [transferência virou gasto]';exception when sqlstate 'FW409' then null;end;
 r:=public.consultar_conta_bancaria(a,'2026-09-01','2026-09-30');
 if falhas<>'' then raise exception 'CA1:%',falhas;end if;

 -- CA5: a tela recebe do banco o mesmo motivo que a trava usa.
 if (select x->>'motivo_sem_nova' from jsonb_array_elements(r->'linhas') x where x->>'id_externo'='T1') not like '%transferência%' then raise exception 'CA5: tela sem o motivo da trava: %',r->'linhas';end if;

 -- Coincidência de valor tem saída: lançar à mão e vincular.
 t:=(public.processar_transacao_completa('Presente',85000,'DESPESA','PIX',null,'2026-10-08',1)->>'transacao_id')::uuid;
 select id into l from public.linhas_extrato_conta where user_id=u and id_externo='B1';
 perform public.conciliar_linha_conta(l,'VINCULAR',t);

 -- CA5: o que trava outubro aparece em outubro, mesmo sendo de setembro; o anterior à conta, não.
 perform public.processar_transacao_completa('Solto de setembro',777,'DESPESA','PIX',null,'2026-09-15',1);
 perform public.processar_transacao_completa('Antes da conta',888,'DESPESA','PIX',null,'2026-08-30',1);
 r:=public.consultar_conta_bancaria(a,'2026-10-01','2026-10-31');
 if jsonb_array_length(r->'sem_conta')<>1 or r->'sem_conta'->0->>'descricao'<>'Solto de setembro' or (r->>'sem_conta_total')::int<>1 then raise exception 'CA5: lista diverge da trava: %',r->'sem_conta';end if;

 -- CA3: fatura quitada fora das contas também trava, porque a linha pode ter virado gasto antes.
 l:=(select id from public.linhas_extrato_conta where user_id=u and id_externo='F1');
 perform public.desfazer_conciliacao_conta(l);
 r:=public.consultar_conta_bancaria(a,'2026-10-01','2026-10-31');
 if not exists(select 1 from jsonb_array_elements(r->'sem_conta') x where x->>'forma_pagamento'='FATURA' and (x->>'valor_total')::bigint=500000) then raise exception 'CA3: fatura quitada fora da lista';end if;

 -- CA9: o boleto em aberto fica na competência, para o selo.
 select count(*) into n from public.vw_lancamentos_sem_conta where user_id=u and em_aberto and competencia='2026-09-01' and data='2026-10-05';
 if n<>1 then raise exception 'CA9: boleto em aberto sem competência';end if;
 if has_function_privilege('authenticated','public.fn_motivo_sem_nova(uuid,uuid,text,bigint,date)','execute') or has_function_privilege('anon','public.fn_motivo_sem_nova(uuid,uuid,text,bigint,date)','execute') then raise exception 'função interna exposta';end if;
 raise notice 'OK: 11/11 asserts boleto em aberto, fatura, estorno, transferência, lista e selo';
end $$;
-- Quitar pela tela grava a data de hoje; o extrato é a prova da data certa.
do $$
declare u uuid:='00000000-0000-0000-0000-0000000000f4';a uuid;c uuid;t uuid;l uuid;f uuid;r jsonb;falhas text:='';total bigint;
begin
 insert into auth.users(id) values(u);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',u)::text,true);
 a:=(public.criar_conta_bancaria('Conta A',1000000,'2026-10-01')->>'id')::uuid;
 t:=(public.criar_boleto('Escola',85000,'2026-10-20','2026-10-01',null)->>'transacao_id')::uuid;
 insert into public.cartoes_credito(user_id,nome,limite_total,dia_fechamento,dia_vencimento) values(u,'Cartão',1000000,20,28) returning id into c;
 perform public.processar_transacao_completa('Compra grande',500000,'DESPESA','CREDITO',c,'2026-10-05',1);
 select id into f from public.faturas where user_id=u;
 perform public.importar_extrato_conta(a,'OFX','[{"data":"2026-10-20","valor":-85000,"descricao":"PAGTO ESCOLA","id_externo":"H1"},{"data":"2026-10-28","valor":-500000,"descricao":"DEB AUT ITAUCARD","id_externo":"H2"}]');
 perform public.pagar_boleto(t);perform public.processar_pagamento_fatura(f);
 r:=public.consultar_conta_bancaria(a,'2026-10-01','2026-10-31');

 select id into l from public.linhas_extrato_conta where user_id=u and id_externo='H1';
 begin perform public.conciliar_linha_conta(l,'NOVA');raise exception 'aceitou';exception when sqlstate 'FW409' then null;when raise_exception then falhas:=falhas||' [boleto quitado hoje dobrou]';end;
 if not exists(select 1 from jsonb_array_elements(r->'candidatos') x where (x->>'id')::uuid=t) then falhas:=falhas||' [boleto fora das opções da linha]';end if;
 begin perform public.conciliar_linha_conta(l,'VINCULAR',t);exception when sqlstate 'FW400' then falhas:=falhas||' [boleto quitado hoje não vincula]';end;

 select id into l from public.linhas_extrato_conta where user_id=u and id_externo='H2';
 if not exists(select 1 from jsonb_array_elements(r->'faturas') x where (x->>'id')::uuid=f) then falhas:=falhas||' [fatura fora das opções da linha]';end if;
 begin perform public.conciliar_linha_conta(l,'FATURA',null,null,null,f);exception when sqlstate 'FW400' then falhas:=falhas||' [fatura quitada hoje não vincula]';end;
 if falhas<>'' then raise exception 'CA1:%',falhas;end if;

 if exists(select 1 from public.parcelas where user_id=u and (data_pagamento at time zone 'America/Sao_Paulo')::date not in('2026-10-20','2026-10-28')) then raise exception 'data do banco não corrigiu o pagamento';end if;
 if (select count(*) from public.historico_conciliacao where user_id=u and detalhes?'datas_anteriores')<>2 then raise exception 'correção sem registro no histórico';end if;
 perform public.fechar_conciliacao_conta(a,'2026-10-31',415000);
 select sum(valor_total) into total from public.vw_movimentos_competencia where user_id=u and natureza='CONSUMO';
 if total<>585000 then raise exception 'consumo dobrado: %',total;end if;

 -- Pago com três meses de atraso e marcado só hoje: não dobra e vincula. Bem antes de vencer: não é ele.
 t:=(public.criar_boleto('Luz',9900,'2026-08-10','2026-08-01',null)->>'transacao_id')::uuid;
 perform public.importar_extrato_conta(a,'OFX','[{"data":"2026-11-10","valor":-9900,"descricao":"PAGTO LUZ","id_externo":"H3"},{"data":"2026-11-03","valor":-7700,"descricao":"LOJA","id_externo":"H4"}]');
 select id into l from public.linhas_extrato_conta where user_id=u and id_externo='H3';
 begin perform public.conciliar_linha_conta(l,'NOVA');raise exception 'boleto atrasado em aberto dobrou';exception when sqlstate 'FW409' then null;end;
 perform public.pagar_boleto(t);
 begin perform public.conciliar_linha_conta(l,'NOVA');raise exception 'boleto atrasado dobrou';exception when sqlstate 'FW409' then null;end;
 perform public.conciliar_linha_conta(l,'VINCULAR',t);
 t:=(public.criar_boleto('Curso',7700,'2026-12-20','2026-12-01',null)->>'transacao_id')::uuid;perform public.pagar_boleto(t);
 select id into l from public.linhas_extrato_conta where user_id=u and id_externo='H4';
 begin perform public.conciliar_linha_conta(l,'VINCULAR',t);raise exception 'vínculo distante aceito';exception when sqlstate 'FW400' then null;end;
 perform public.conciliar_linha_conta(l,'NOVA');

 -- Vínculo errado e desfeito: a data registrada volta, e a linha certa continua sem poder dobrar.
 t:=(public.criar_boleto('Dentista',6600,'2026-11-05','2026-11-01',null)->>'transacao_id')::uuid;perform public.pagar_boleto(t,'2026-12-10 13:45:10.123456+00');
 perform public.importar_extrato_conta(a,'OFX','[{"data":"2026-11-06","valor":-6600,"descricao":"OUTRO","id_externo":"H5"},{"data":"2026-12-09","valor":-6600,"descricao":"PAGTO DENTISTA","id_externo":"H6"}]');
 select id into l from public.linhas_extrato_conta where user_id=u and id_externo='H5';
 perform public.conciliar_linha_conta(l,'VINCULAR',t);perform public.desfazer_conciliacao_conta(l);
 if (select data_pagamento from public.parcelas where transacao_id=t)<>'2026-12-10 13:45:10.123456+00' then raise exception 'desfazer não devolveu a data do boleto';end if;
 select id into l from public.linhas_extrato_conta where user_id=u and id_externo='H6';
 begin perform public.conciliar_linha_conta(l,'NOVA');raise exception 'dobrou depois de desfazer';exception when sqlstate 'FW409' then null;end;
 perform public.conciliar_linha_conta(l,'VINCULAR',t);

 -- Fatura com parcelas quitadas em dias diferentes: cada uma recupera a sua data.
 perform public.processar_transacao_completa('Compra um',3000,'DESPESA','CREDITO',c,'2026-11-02',1);perform public.processar_transacao_completa('Compra dois',2000,'DESPESA','CREDITO',c,'2026-11-03',1);
 select id into f from public.faturas where user_id=u and status<>'PAGA';perform public.processar_pagamento_fatura(f,'2026-12-15 15:00+00');
 update public.parcelas p set data_pagamento='2026-12-01 15:00+00' from public.transacoes_origem o where o.id=p.transacao_id and p.fatura_id=f and o.descricao='Compra um';
 perform public.importar_extrato_conta(a,'OFX','[{"data":"2026-11-28","valor":-5000,"descricao":"DEB CARTAO","id_externo":"H7"}]');
 select id into l from public.linhas_extrato_conta where user_id=u and id_externo='H7';
 perform public.conciliar_linha_conta(l,'FATURA',null,null,null,f);perform public.desfazer_conciliacao_conta(l);
 if (select array_agg(data_pagamento order by data_pagamento) from public.parcelas where fatura_id=f)<>array['2026-12-01 15:00+00','2026-12-15 15:00+00']::timestamptz[] then raise exception 'desfazer não devolveu as datas da fatura';end if;

 -- Mesmos casos de dataCompativel em tests/unit/conciliacao-bancaria.test.ts.
 if (select array_agg(public.fn_linha_pode_ser_pagamento(x.l,x.p,'2026-10-20') order by x.n) from (values(1,'2026-10-20'::date,'2026-12-21'::date),(2,'2026-11-30','2026-12-21'),(3,'2026-10-01','2026-12-21'),(4,'2026-11-30','2026-10-21')) x(n,l,p))<>array[true,true,false,false] then raise exception 'regra diferente da tela';end if;
 raise notice 'OK: 18/18 asserts quitação pela tela, data do banco e fechamento';
end $$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-0000000000f2"}',true);
do $$ begin
 if (select count(*) from public.vw_lancamentos_sem_conta)<>1 then raise exception 'CA6: visão vazou ou escondeu lançamentos';end if;
end $$;
rollback;
