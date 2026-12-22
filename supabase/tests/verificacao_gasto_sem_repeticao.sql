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
 if exists(select 1 from public.vw_lancamentos_sem_conta where user_id=u and id=t) then raise exception 'boleto em aberto listado';end if;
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
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-0000000000f2"}',true);
do $$ begin
 if (select count(*) from public.vw_lancamentos_sem_conta)<>1 then raise exception 'CA6: visão vazou ou escondeu lançamentos';end if;
end $$;
rollback;
