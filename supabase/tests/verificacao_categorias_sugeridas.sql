-- Categorias sugeridas (IA por copiar e colar): gravação em lote, regra literal e seed ampliado.
-- Dados fictícios. Erro de regra ou de entrada aqui derruba a transação e o notice de sucesso não sai.
begin;
create function pg_temp.ck(c boolean, msg text) returns void language plpgsql as $$
begin
 if c is not true then raise exception 'FALHOU: %', msg; end if;
 perform set_config('app.asserts_cs', (coalesce(nullif(current_setting('app.asserts_cs', true), ''), '0')::int + 1)::text, true);
end $$;
-- Executa o comando e confere o SQLSTATE. Sem erro também é falha.
create function pg_temp.erra(cmd text, estado text, msg text) returns void language plpgsql as $$
declare e text;
begin
 begin execute cmd; exception when others then e := sqlstate; end;
 perform pg_temp.ck(e is not distinct from estado, msg || ' (esperava ' || estado || ', veio ' || coalesce(e, 'sem erro') || ')');
end $$;
create function pg_temp.nova(descricao text, valor bigint, forma text, tipo text default 'DESPESA', cartao uuid default null) returns uuid language sql as $$
 select ((public.processar_transacao_completa(descricao, valor, tipo, forma, cartao))->>'transacao_id')::uuid
$$;
create function pg_temp.aplicar(itens jsonb) returns jsonb language sql as $$ select public.aplicar_categorias_sugeridas(itens) $$;
create function pg_temp.item(cat uuid, ids uuid[], padrao text default null) returns jsonb language sql as $$
 select jsonb_build_object('categoria_id', cat, 'transacao_ids', to_jsonb(ids), 'padrao', padrao)
$$;

do $$
declare
 u uuid := '00000000-0000-0000-0000-0000000000d1'; outro uuid := '00000000-0000-0000-0000-0000000000d2'; u3 uuid := '00000000-0000-0000-0000-0000000000d3';
 mer uuid; sau uuid; sal uuid; apagada uuid; cat_outro uuid; cartao uuid;
 t1 uuid; t2 uuid; t3 uuid; t4 uuid; t5 uuid; t6 uuid; t7 uuid; t8 uuid; t9 uuid; t11 uuid; t12 uuid; t13 uuid; t14 uuid; t15 uuid; t16 uuid; t17 uuid; t18 uuid; t19 uuid; t20 uuid; t21 uuid; t22 uuid; tp uuid;
 r jsonb; qtd int;
begin
 insert into auth.users(id) values (u), (outro), (u3);
 -- Gastos do titular d2 e a categoria dele.
 perform set_config('request.jwt.claims', jsonb_build_object('sub', outro)::text, true);
 cat_outro := (public.criar_categoria('Categoria do outro', null, null, 'DESPESA')->>'categoria_id')::uuid;
 t7 := pg_temp.nova('LOJA DO OUTRO', 800, 'DEBITO');
 -- Titular d1.
 perform set_config('request.jwt.claims', jsonb_build_object('sub', u)::text, true);
 mer := (public.criar_categoria('Mercado teste', null, null, 'DESPESA')->>'categoria_id')::uuid;
 sau := (public.criar_categoria('Saúde teste', null, null, 'DESPESA')->>'categoria_id')::uuid;
 sal := (public.criar_categoria('Salário teste', null, null, 'RECEITA')->>'categoria_id')::uuid;
 apagada := (public.criar_categoria('Apagada teste', null, null, 'DESPESA')->>'categoria_id')::uuid;
 perform public.excluir_categoria(apagada);
 cartao := (public.criar_cartao('Cartão teste', 100000, 10, 20)->>'cartao_id')::uuid;
 t1 := pg_temp.nova('PADARIA ESTRELA 03/06', 1500, 'CREDITO', 'DESPESA', cartao);
 t2 := pg_temp.nova('PADARIA ESTRELA 10/06', 2500, 'CREDITO', 'DESPESA', cartao);
 t3 := pg_temp.nova('MERCADO  SOL', 900, 'DEBITO');
 t4 := pg_temp.nova('PADARIA ESTRELA', 700, 'PIX');
 t5 := (public.registrar_receita(gen_random_uuid(), 'PADARIA ESTRELA estorno', 500, 'PIX', '2026-01-10', null, null)->>'transacao_id')::uuid;
 t6 := pg_temp.nova('LOJA JA CLASSIFICADA', 600, 'CREDITO', 'DESPESA', cartao);
 perform public.definir_categoria_transacao(t6, sau);
 t8 := pg_temp.nova('PAGAMENTO FATURA TESTE', 4000, 'DEBITO');
 update public.transacoes_origem set natureza = 'LIQUIDACAO_FATURA' where id = t8;
 t9 := pg_temp.nova('LOJA APAGADA', 300, 'DEBITO');
 update public.transacoes_origem set deleted_at = now() where id = t9;
 t11 := pg_temp.nova('PADARIA ESTRELA CENTRO', 1200, 'CREDITO', 'DESPESA', cartao);
 t12 := pg_temp.nova('12345 LOJA', 100, 'CREDITO', 'DESPESA', cartao);
 t13 := pg_temp.nova('LOJA CURTA', 100, 'CREDITO', 'DESPESA', cartao);
 t14 := pg_temp.nova('FEIRA DO BAIRRO', 100, 'CREDITO', 'DESPESA', cartao);
 t15 := pg_temp.nova('CAFE CENTRAL 1', 100, 'CREDITO', 'DESPESA', cartao);
 t16 := pg_temp.nova('CAFE DO CENTRO', 100, 'CREDITO', 'DESPESA', cartao);
 t17 := pg_temp.nova('ACADEMIA FORTE 01', 100, 'CREDITO', 'DESPESA', cartao);
 t18 := pg_temp.nova('ACADEMIA FORTE 02', 100, 'CREDITO', 'DESPESA', cartao);
 t19 := pg_temp.nova('LOJA NOVA A', 100, 'CREDITO', 'DESPESA', cartao);
 t20 := pg_temp.nova('LOJA NOVA B', 100, 'CREDITO', 'DESPESA', cartao);
 t21 := pg_temp.nova('BRINQUEDOS ALFA 1', 100, 'CREDITO', 'DESPESA', cartao);
 t22 := pg_temp.nova('LIVRARIA BETA 1', 100, 'CREDITO', 'DESPESA', cartao);
 if exists (select 1 from public.transacoes_origem where user_id = u and categoria_id is not null and id <> t6) then raise exception 'massa já nasceu classificada'; end if;

 -- Classificação, ignorados e regra literal.
 r := pg_temp.aplicar(jsonb_build_array(pg_temp.item(mer, array[t1, t2, t4, t5], 'PADARIA ESTRELA')));
 perform pg_temp.ck((r->>'classificadas')::int = 2 and (r->>'ignoradas')::int = 2 and (r->>'regras_criadas')::int = 1 and (r->>'regras_nao_criadas')::int = 0, 'primeira aplicação: ' || r::text);
 perform pg_temp.ck((select count(*) from public.transacoes_origem where id in (t1, t2) and categoria_id = mer) = 2, 'compras no cartão classificadas');
 perform pg_temp.ck((select count(*) from public.transacoes_origem where id in (t4, t5) and categoria_id is not null) = 0, 'Pix e receita ficam sem categoria');
 perform pg_temp.ck((select count(*) from public.regras_categorizacao where user_id = u and padrao = 'PADARIA ESTRELA' and categoria_id = mer and prioridade = 100 and deleted_at is null) = 1, 'regra literal criada com prioridade 100');
 tp := pg_temp.nova('PADARIA ESTRELA 11/06', 1000, 'CREDITO', 'DESPESA', cartao);
 perform pg_temp.ck((select categoria_id from public.transacoes_origem where id = tp) = mer, 'próximo gasto do mesmo lugar entra classificado');

 -- Repetir não muda nada.
 r := pg_temp.aplicar(jsonb_build_array(pg_temp.item(mer, array[t1, t2, t4, t5], 'PADARIA ESTRELA')));
 perform pg_temp.ck((r->>'classificadas')::int = 0 and (r->>'regras_criadas')::int = 0 and (r->>'regras_nao_criadas')::int = 0 and (r->>'ignoradas')::int = 4, 'repetição sem efeito: ' || r::text);
 perform pg_temp.ck((select count(*) from public.regras_categorizacao where user_id = u and deleted_at is null) = 1, 'repetição não duplicou regra');

 -- Gasto já classificado à mão não é sobrescrito.
 r := pg_temp.aplicar(jsonb_build_array(pg_temp.item(mer, array[t6])));
 perform pg_temp.ck((r->>'classificadas')::int = 0 and (r->>'ignoradas')::int = 1, 'já classificado ignorado');
 perform pg_temp.ck((select categoria_id from public.transacoes_origem where id = t6) = sau, 'categoria manual preservada');

 -- Id de outro usuário, quitação de fatura e gasto apagado são ignorados e ficam intactos.
 r := pg_temp.aplicar(jsonb_build_array(pg_temp.item(mer, array[t7, t8, t9])));
 perform pg_temp.ck((r->>'classificadas')::int = 0 and (r->>'ignoradas')::int = 3, 'outro usuário, quitação e apagado ignorados: ' || r::text);
 perform pg_temp.ck((select count(*) from public.transacoes_origem where id in (t7, t8, t9) and categoria_id is not null) = 0, 'gastos ignorados seguem sem categoria');

 -- Padrão que não é literal em todas as descrições, curto, sem letras suficientes ou ausente: classifica sem criar regra.
 r := pg_temp.aplicar(jsonb_build_array(pg_temp.item(sau, array[t3], 'MERCADO SOL')));
 perform pg_temp.ck((r->>'classificadas')::int = 1 and (r->>'regras_criadas')::int = 0 and (r->>'regras_nao_criadas')::int = 1, 'padrão não literal não vira regra: ' || r::text);
 r := pg_temp.aplicar(jsonb_build_array(pg_temp.item(sau, array[t13], 'LOJA'), pg_temp.item(sau, array[t12], '12345')));
 perform pg_temp.ck((r->>'classificadas')::int = 2 and (r->>'regras_criadas')::int = 0 and (r->>'regras_nao_criadas')::int = 2, 'padrão curto ou sem letras não vira regra: ' || r::text);
 r := pg_temp.aplicar(jsonb_build_array(pg_temp.item(sau, array[t14])));
 perform pg_temp.ck((r->>'classificadas')::int = 1 and (r->>'regras_criadas')::int = 0 and (r->>'regras_nao_criadas')::int = 1, 'sem padrão não vira regra: ' || r::text);
 r := pg_temp.aplicar(jsonb_build_array(pg_temp.item(sau, array[t15, t16], 'CAFE CENTRAL')));
 perform pg_temp.ck((r->>'classificadas')::int = 2 and (r->>'regras_criadas')::int = 0, 'padrão ausente em uma das descrições não vira regra: ' || r::text);

 -- Regra existente nunca é trocada nem duplicada.
 r := pg_temp.aplicar(jsonb_build_array(pg_temp.item(sau, array[t11], 'PADARIA ESTRELA CENTRO')));
 perform pg_temp.ck((r->>'classificadas')::int = 1 and (r->>'regras_criadas')::int = 0 and (r->>'regras_nao_criadas')::int = 1, 'regra existente cobre o padrão: ' || r::text);
 perform pg_temp.ck((select count(*) from public.regras_categorizacao where user_id = u and deleted_at is null and padrao ilike 'PADARIA%' and categoria_id = mer) = 1, 'regra existente intacta');

 -- Espaços nas pontas do padrão saem, e o padrão em minúsculas vale.
 r := pg_temp.aplicar(jsonb_build_array(pg_temp.item(sau, array[t17, t18], '  academia forte ')));
 perform pg_temp.ck((r->>'regras_criadas')::int = 1 and exists (select 1 from public.regras_categorizacao where user_id = u and padrao = 'academia forte' and deleted_at is null), 'padrão aparado e comparado sem diferenciar maiúscula: ' || r::text);

 -- Categoria de outro, apagada, de receita ou inexistente: FW404 e nada grava, nem o item válido que veio antes.
 perform pg_temp.erra(format('select pg_temp.aplicar(%L::jsonb)', jsonb_build_array(pg_temp.item(mer, array[t19]), pg_temp.item(cat_outro, array[t20]))::text), 'FW404', 'categoria de outro usuário');
 perform pg_temp.erra(format('select pg_temp.aplicar(%L::jsonb)', jsonb_build_array(pg_temp.item(mer, array[t19]), pg_temp.item(apagada, array[t20]))::text), 'FW404', 'categoria apagada');
 perform pg_temp.erra(format('select pg_temp.aplicar(%L::jsonb)', jsonb_build_array(pg_temp.item(mer, array[t19]), pg_temp.item(sal, array[t20]))::text), 'FW404', 'categoria de receita');
 perform pg_temp.erra(format('select pg_temp.aplicar(%L::jsonb)', jsonb_build_array(pg_temp.item(mer, array[t19]), pg_temp.item(gen_random_uuid(), array[t20]))::text), 'FW404', 'categoria inexistente');
 perform pg_temp.ck((select count(*) from public.transacoes_origem where id in (t19, t20) and categoria_id is not null) = 0, 'recusa não gravou nada');

 -- Limites e formato de entrada: FW400, nunca erro 500.
 perform pg_temp.erra(format('select pg_temp.aplicar(%L::jsonb)', (select jsonb_agg(pg_temp.item(mer, array[gen_random_uuid()])) from generate_series(1, 101))::text), 'FW400', 'mais de 100 itens');
 perform pg_temp.erra(format('select pg_temp.aplicar(%L::jsonb)', jsonb_build_array(pg_temp.item(mer, (select array_agg(gen_random_uuid()) from generate_series(1, 2001))))::text), 'FW400', 'mais de 2000 ids em um item');
 perform pg_temp.erra(format('select pg_temp.aplicar(%L::jsonb)', (select jsonb_agg(pg_temp.item(mer, (select array_agg(gen_random_uuid()) from generate_series(1, 700)))) from generate_series(1, 3))::text), 'FW400', 'mais de 2000 ids somados');
 perform pg_temp.erra(format('select pg_temp.aplicar(%L::jsonb)', jsonb_build_array(pg_temp.item(mer, array[t19]), pg_temp.item(sau, array[t19]))::text), 'FW400', 'mesmo id em dois itens');
 perform pg_temp.erra(format('select pg_temp.aplicar(%L::jsonb)', jsonb_build_array(pg_temp.item(mer, array[t19, t19]))::text), 'FW400', 'mesmo id repetido no item');
 perform pg_temp.erra('select pg_temp.aplicar(null)', 'FW400', 'entrada nula');
 perform pg_temp.erra($q$select pg_temp.aplicar('{"a":1}')$q$, 'FW400', 'objeto no lugar de array');
 perform pg_temp.erra($q$select pg_temp.aplicar('[]')$q$, 'FW400', 'array vazio');
 perform pg_temp.erra($q$select pg_temp.aplicar('[1]')$q$, 'FW400', 'item que não é objeto');
 perform pg_temp.erra(format($q$select pg_temp.aplicar('[{"transacao_ids":["%s"]}]')$q$, t19), 'FW400', 'sem categoria_id');
 perform pg_temp.erra(format($q$select pg_temp.aplicar('[{"categoria_id":"abc","transacao_ids":["%s"]}]')$q$, t19), 'FW400', 'categoria_id que não é uuid');
 perform pg_temp.erra(format($q$select pg_temp.aplicar('[{"categoria_id":%s,"transacao_ids":["%s"]}]')$q$, 7, t19), 'FW400', 'categoria_id numérico');
 perform pg_temp.erra(format($q$select pg_temp.aplicar('[{"categoria_id":"%s"}]')$q$, mer), 'FW400', 'sem transacao_ids');
 perform pg_temp.erra(format($q$select pg_temp.aplicar('[{"categoria_id":"%s","transacao_ids":[]}]')$q$, mer), 'FW400', 'transacao_ids vazio');
 perform pg_temp.erra(format($q$select pg_temp.aplicar('[{"categoria_id":"%s","transacao_ids":"x"}]')$q$, mer), 'FW400', 'transacao_ids que não é array');
 perform pg_temp.erra(format($q$select pg_temp.aplicar('[{"categoria_id":"%s","transacao_ids":["nao-e-uuid"]}]')$q$, mer), 'FW400', 'id que não é uuid');
 perform pg_temp.erra(format($q$select pg_temp.aplicar('[{"categoria_id":"%s","transacao_ids":[1]}]')$q$, mer), 'FW400', 'id numérico');
 perform pg_temp.erra(format($q$select pg_temp.aplicar('[{"categoria_id":"%s","transacao_ids":["%s"],"padrao":5}]')$q$, mer, t19), 'FW400', 'padrao numérico');
 -- Limites exatos passam.
 r := pg_temp.aplicar((select jsonb_agg(pg_temp.item(mer, array[gen_random_uuid()])) from generate_series(1, 100)));
 perform pg_temp.ck((r->>'ignoradas')::int = 100, '100 itens passam: ' || r::text);
 r := pg_temp.aplicar(jsonb_build_array(pg_temp.item(mer, (select array_agg(gen_random_uuid()) from generate_series(1, 2000)))));
 perform pg_temp.ck((r->>'ignoradas')::int = 2000, '2000 ids passam: ' || r::text);
 perform pg_temp.ck((select count(*) from public.transacoes_origem where id in (t19, t20) and categoria_id is not null) = 0, 'entradas recusadas não gravaram nada');

 -- Sem sessão: FW401.
 perform set_config('request.jwt.claims', '{}', true);
 perform pg_temp.erra(format('select public.aplicar_categorias_sugeridas(%L::jsonb)', jsonb_build_array(pg_temp.item(mer, array[t19]))::text), 'FW401', 'sem usuário');
 perform set_config('request.jwt.claims', jsonb_build_object('sub', u)::text, true);

 -- Teto de 200 regras: a última cabe, a seguinte não é criada e o lote segue.
 select count(*) into qtd from public.regras_categorizacao where user_id = u and deleted_at is null;
 insert into public.regras_categorizacao(user_id, padrao, categoria_id, prioridade) select u, 'ZZ' || i || 'XX', mer, 100 from generate_series(1, 199 - qtd) i;
 r := pg_temp.aplicar(jsonb_build_array(pg_temp.item(mer, array[t21], 'BRINQUEDOS ALFA')));
 perform pg_temp.ck((r->>'regras_criadas')::int = 1, 'a regra de número 200 cabe: ' || r::text);
 r := pg_temp.aplicar(jsonb_build_array(pg_temp.item(mer, array[t22], 'LIVRARIA BETA')));
 perform pg_temp.ck((r->>'classificadas')::int = 1 and (r->>'regras_criadas')::int = 0 and (r->>'regras_nao_criadas')::int = 1, 'passou do teto: classifica e não cria regra: ' || r::text);
 perform pg_temp.ck((select count(*) from public.regras_categorizacao where user_id = u and deleted_at is null) = 200, 'teto de 200 regras respeitado');

 -- Seed: as três categorias novas, sem repetir ao chamar de novo.
 perform set_config('request.jwt.claims', jsonb_build_object('sub', u3)::text, true);
 r := public.seed_categorias_padrao();
 perform pg_temp.ck((r->>'categorias_criadas')::int = 13, 'seed cria 13 categorias: ' || r::text);
 perform pg_temp.ck((select count(*) from public.categorias where user_id = u3 and tipo = 'DESPESA' and nome in ('Compras', 'Carro', 'Estudos') and deleted_at is null) = 3, 'Compras, Carro e Estudos são de despesa');
 r := public.seed_categorias_padrao();
 perform pg_temp.ck((r->>'categorias_criadas')::int = 0 and (select count(*) from public.categorias where user_id = u3) = 13, 'seed repetido não duplica');
 perform pg_temp.ck((select count(*) from public.regras_categorizacao where user_id = u3 and deleted_at is null) = 13, 'regras do seed continuam as mesmas 13');

 -- Massa para a prova de assinatura.
 perform set_config('request.jwt.claims', jsonb_build_object('sub', u)::text, true);
 perform set_config('app.t_assinatura', pg_temp.nova('LOJA ASSINADA TESTE', 100, 'CREDITO', 'DESPESA', cartao)::text, true);
 perform set_config('app.cat_assinatura', mer::text, true);
end $$;

-- Assinatura do servidor e privilégios, na sessão do usuário autenticado.
select public.configurar_chave_rpc_servidor(repeat('b', 64));
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
select set_config('app.assinatura_teste', jsonb_build_object(
 'x-financeiro-tempo', floor(extract(epoch from now()))::bigint::text,
 'x-financeiro-assinatura', encode(extensions.hmac(convert_to(floor(extract(epoch from now()))::bigint::text || '|00000000-0000-0000-0000-0000000000d1|aplicar_categorias_sugeridas', 'UTF8'), decode(repeat('b', 64), 'hex'), 'sha256'), 'hex'))::text, true);
select set_config('app.assinatura_outra', jsonb_build_object(
 'x-financeiro-tempo', floor(extract(epoch from now()))::bigint::text,
 'x-financeiro-assinatura', encode(extensions.hmac(convert_to(floor(extract(epoch from now()))::bigint::text || '|00000000-0000-0000-0000-0000000000d1|salvar_regra_pessoal', 'UTF8'), decode(repeat('b', 64), 'hex'), 'sha256'), 'hex'))::text, true);
set session authorization authenticated;
do $$
declare itens jsonb := jsonb_build_array(jsonb_build_object('categoria_id', current_setting('app.cat_assinatura'), 'transacao_ids', jsonb_build_array(current_setting('app.t_assinatura')), 'padrao', null)); r jsonb;
begin
 begin perform public.aplicar_categorias_sugeridas(itens); raise exception 'Sem assinatura passou.'; exception when sqlstate 'FW403' then null; end;
 perform set_config('request.headers', current_setting('app.assinatura_outra'), true);
 begin perform public.aplicar_categorias_sugeridas(itens); raise exception 'Assinatura de outra operação passou.'; exception when sqlstate 'FW403' then null; end;
 if (select categoria_id from public.transacoes_origem where id = current_setting('app.t_assinatura')::uuid) is not null then raise exception 'Chamada recusada gravou.'; end if;
 perform set_config('request.headers', current_setting('app.assinatura_teste'), true);
 r := public.aplicar_categorias_sugeridas(itens);
 if (r->>'classificadas')::int <> 1 then raise exception 'Assinatura correta não gravou: %', r; end if;
 if has_function_privilege('anon', 'public.aplicar_categorias_sugeridas(jsonb)', 'execute') then raise exception 'anon autorizado'; end if;
 if not has_function_privilege('authenticated', 'public.aplicar_categorias_sugeridas(jsonb)', 'execute') then raise exception 'authenticated sem execute'; end if;
 if exists (select 1 from information_schema.routine_privileges where routine_schema = 'public' and routine_name = 'aplicar_categorias_sugeridas' and grantee = 'PUBLIC') then raise exception 'PUBLIC com execute'; end if;
 perform set_config('app.asserts_cs', (current_setting('app.asserts_cs')::int + 7)::text, true);
end $$;
reset session authorization;
do $$ begin raise notice 'OK: % asserts de categorias sugeridas (lote, regra literal, limites, assinatura, seed)', current_setting('app.asserts_cs'); end $$;
rollback;
