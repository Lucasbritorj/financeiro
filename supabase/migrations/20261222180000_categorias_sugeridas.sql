-- Categorias sugeridas (IA por copiar e colar): grava em lote o que o usuário revisou na tela e
-- cria regra só quando o nome do lugar aparece literalmente em todas as descrições do grupo.
-- Também acrescenta Compras, Carro e Estudos ao conjunto padrão de categorias.
begin;

-- Tudo ou nada, só no que é do próprio usuário. Assinatura do servidor como as demais RPCs de lote.
-- p_itens: [{categoria_id, transacao_ids:[uuid], padrao:text|null}], até 100 itens e 2.000 ids no total.
create or replace function public.aplicar_categorias_sugeridas(p_itens jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_item jsonb;
  v_id jsonb;
  v_cats uuid[] := '{}';
  v_todos uuid[] := '{}';
  v_cat uuid;
  v_ids uuid[];
  v_padrao text;
  v_qtd int;
  v_total int := 0;
  v_k int;
  v_classificadas int := 0;
  v_ignoradas int := 0;
  v_criadas int := 0;
  v_nao_criadas int := 0;
begin
  perform public.exigir_api_servidor('aplicar_categorias_sugeridas');
  if v_user_id is null then
    raise exception 'Não autenticado.' using errcode = 'FW401',
      hint = 'Sessão ausente/expirada. Não retente; reautentique.';
  end if;

  -- Forma e tamanho conferidos antes de qualquer cast: uuid inválido vira FW400, nunca erro 500.
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' then
    raise exception 'p_itens deve ser um array JSON.' using errcode = 'FW400',
      hint = 'Envie [{categoria_id, transacao_ids, padrao}, ...].';
  end if;
  if jsonb_array_length(p_itens) not between 1 and 100 then
    raise exception 'Lote com % lugares (mínimo 1, máximo 100).', jsonb_array_length(p_itens)
      using errcode = 'FW400', hint = 'Aplique em lotes de até 100 lugares.';
  end if;
  for v_item in select e.value from jsonb_array_elements(p_itens) e loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Cada lugar deve ser um objeto JSON.' using errcode = 'FW400',
        hint = 'Envie {categoria_id, transacao_ids, padrao}.';
    end if;
    if jsonb_typeof(v_item->'categoria_id') is distinct from 'string' or (v_item->>'categoria_id') !~ v_uuid then
      raise exception 'categoria_id deve ser um uuid.' using errcode = 'FW400',
        hint = 'Envie o id da categoria como texto uuid.';
    end if;
    if coalesce(jsonb_typeof(v_item->'padrao'), 'null') not in ('string', 'null') then
      raise exception 'padrao deve ser texto ou null.' using errcode = 'FW400',
        hint = 'Envie o nome do lugar como texto, ou null para não criar regra.';
    end if;
    if jsonb_typeof(v_item->'transacao_ids') is distinct from 'array' then
      raise exception 'transacao_ids deve ser um array.' using errcode = 'FW400',
        hint = 'Envie a lista de ids dos gastos do lugar.';
    end if;
    v_total := v_total + jsonb_array_length(v_item->'transacao_ids');
    if jsonb_array_length(v_item->'transacao_ids') < 1 or v_total > 2000 then
      raise exception 'Cada lugar precisa de ao menos 1 gasto e o lote aceita até 2000 (recebidos %).', v_total
        using errcode = 'FW400', hint = 'Aplique em lotes de até 2000 gastos.';
    end if;
    for v_id in select e.value from jsonb_array_elements(v_item->'transacao_ids') e loop
      if jsonb_typeof(v_id) <> 'string' or (v_id #>> '{}') !~ v_uuid then
        raise exception 'transacao_ids deve conter só uuids.' using errcode = 'FW400',
          hint = 'Envie os ids dos gastos como texto uuid.';
      end if;
      v_todos := v_todos || (v_id #>> '{}')::uuid;
    end loop;
    v_cats := v_cats || (v_item->>'categoria_id')::uuid;
  end loop;
  if cardinality(v_todos) <> cardinality(array(select distinct x from unnest(v_todos) x)) then
    raise exception 'O mesmo gasto aparece mais de uma vez.' using errcode = 'FW400',
      hint = 'Cada gasto deve estar em um só lugar.';
  end if;

  -- Serializa o mesmo usuário antes de contar regras (teto anti-abuso); solta no fim da transação.
  perform pg_advisory_xact_lock(hashtext('criar_regra_categorizacao:' || v_user_id::text));

  -- Todas as categorias: do usuário, ativas e de despesa. Travadas contra exclusão durante o lote.
  select count(*) into v_qtd from (
    select c.id from public.categorias c
     where c.id = any (v_cats) and c.user_id = v_user_id and c.deleted_at is null and c.tipo = 'DESPESA'
     order by c.id for share) x;
  if v_qtd <> cardinality(array(select distinct x from unnest(v_cats) x)) then
    raise exception 'Categoria não encontrada, apagada ou que não é de despesa.' using errcode = 'FW404',
      hint = 'Atualize a tela e escolha as categorias de novo. Nada foi gravado.';
  end if;

  for v_item in select e.value from jsonb_array_elements(p_itens) e loop
    v_cat := (v_item->>'categoria_id')::uuid;
    v_ids := array(select (e.value #>> '{}')::uuid from jsonb_array_elements(v_item->'transacao_ids') e);
    v_padrao := nullif(trim(v_item->>'padrao'), '');

    -- Só gasto do usuário que continua sem categoria. O resto é ignorado e contado.
    update public.transacoes_origem t
       set categoria_id = v_cat
     where t.id = any (v_ids) and t.user_id = v_user_id and t.deleted_at is null
       and t.categoria_id is null and t.tipo = 'DESPESA' and t.natureza = 'CONSUMO'
       and t.forma_pagamento in ('CREDITO', 'DEBITO');
    get diagnostics v_k = row_count;
    v_classificadas := v_classificadas + v_k;
    v_ignoradas := v_ignoradas + cardinality(v_ids) - v_k;
    -- Nada classificado nesta chamada: não recria regra que o usuário excluiu.
    if v_k = 0 then continue; end if;

    -- Regra só quando o padrão tem 5 letras ou mais, aparece literalmente em TODAS as descrições
    -- do lugar e nenhuma regra ativa já classifica ou repete o padrão. Regra existente nunca é trocada.
    if v_padrao is not null
       and length(v_padrao) between 5 and 200
       and length(regexp_replace(v_padrao, '[^[:alpha:]]', '', 'g')) >= 5
       and not exists (select 1 from public.transacoes_origem t
                        where t.id = any (v_ids) and t.user_id = v_user_id and t.deleted_at is null
                          and position(lower(v_padrao) in lower(t.descricao)) = 0)
       and public.fn_sugerir_categoria(v_user_id, v_padrao) is null
       and not exists (select 1 from public.regras_categorizacao r
                        where r.user_id = v_user_id and r.deleted_at is null and lower(trim(r.padrao)) = lower(v_padrao))
    then
      select count(*) into v_qtd from public.regras_categorizacao r
       where r.user_id = v_user_id and r.deleted_at is null;
      if v_qtd < 200 then
        insert into public.regras_categorizacao (user_id, padrao, categoria_id, prioridade)
        values (v_user_id, v_padrao, v_cat, 100);
        v_criadas := v_criadas + 1;
      else
        v_nao_criadas := v_nao_criadas + 1;
      end if;
    else
      v_nao_criadas := v_nao_criadas + 1;
    end if;
  end loop;

  return jsonb_build_object('classificadas', v_classificadas, 'ignoradas', v_ignoradas,
                            'regras_criadas', v_criadas, 'regras_nao_criadas', v_nao_criadas);
end;
$$;

revoke execute on function public.aplicar_categorias_sugeridas(jsonb) from public, anon;
grant execute on function public.aplicar_categorias_sugeridas(jsonb) to authenticated;

-- Seed idempotente (vigente em 0008): acrescenta Compras, Carro e Estudos. Mesma regra de antes:
-- só cria quando o usuário não tem NENHUMA categoria ativa; chamar de novo não muda nada.
create or replace function public.seed_categorias_padrao()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_criadas int := 0;
begin
  if v_user_id is null then
    raise exception 'Não autenticado.'
      using errcode = 'FW401', hint = 'Sessão ausente/expirada. Não retente; reautentique.';
  end if;
  if exists (select 1 from public.categorias
             where user_id = v_user_id and deleted_at is null) then
    return jsonb_build_object('categorias_criadas', 0);
  end if;

  -- Cores = paleta do mockup Ateliê (docs/mockup_dashboard.html).
  insert into public.categorias (user_id, nome, cor, icone, tipo)
  values
    (v_user_id, 'Moradia',        '#D9A24E', 'home',            'DESPESA'),
    (v_user_id, 'Mercado',        '#7CB49A', 'shopping-cart',   'DESPESA'),
    (v_user_id, 'Delivery',       '#D6674E', 'utensils',        'DESPESA'),
    (v_user_id, 'Transporte',     '#C98A5B', 'bus',             'DESPESA'),
    (v_user_id, 'Assinaturas',    '#A67C8B', 'repeat',          'DESPESA'),
    (v_user_id, 'Lazer',          '#8B9BB0', 'gamepad-2',       'DESPESA'),
    (v_user_id, 'Saúde',          '#B0A15B', 'heart-pulse',     'DESPESA'),
    (v_user_id, 'Compras',        '#A67C8B', 'shopping-bag',    'DESPESA'),
    (v_user_id, 'Carro',          '#C98A5B', 'car',             'DESPESA'),
    (v_user_id, 'Estudos',        '#8B9BB0', 'graduation-cap',  'DESPESA'),
    (v_user_id, 'Outros',         '#A69C8D', 'circle-ellipsis', 'DESPESA'),
    (v_user_id, 'Salário',        '#7CB49A', 'banknote',        'RECEITA'),
    (v_user_id, 'Outras receitas','#D9A24E', 'coins',           'RECEITA');
  get diagnostics v_criadas = row_count;

  -- Regras de comerciante que resolvem a maior parte de graça.
  insert into public.regras_categorizacao (user_id, padrao, categoria_id, prioridade)
  select v_user_id, r.padrao, c.id, r.prioridade
  from (values
    ('IFOOD',  'Delivery',    10),
    ('RAPPI',  'Delivery',    10),
    ('UBER',   'Transporte',  20),
    ('99APP',  'Transporte',  20),
    ('POSTO',  'Transporte',  30),
    ('MERCADO','Mercado',     40),
    ('SUPERM', 'Mercado',     40),
    ('FARMAC', 'Saúde',       40),
    ('DROGARIA','Saúde',      40),
    ('NETFLIX','Assinaturas', 40),
    ('SPOTIFY','Assinaturas', 40),
    ('ALUGUEL','Moradia',     40),
    ('CONDOMIN','Moradia',    40)
  ) as r(padrao, nome_categoria, prioridade)
  join public.categorias c
    on c.user_id = v_user_id and c.nome = r.nome_categoria and c.deleted_at is null;

  return jsonb_build_object('categorias_criadas', v_criadas);
end;
$$;

commit;
