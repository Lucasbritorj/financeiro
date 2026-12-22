# IA nos gastos: categorizar com revisão e resumir o mês, por copiar e colar

**Pronto significa:** CA1 a CA12 passam em teste de unidade, SQL, componente e navegador local com dados fictícios; as suítes atuais seguem verdes.

Estado: plano aprovado pelo Lucas em 22/12/2026 com a ressalva "não tenho API, meu plano é o Pro". Caminho escolhido por ele: copiar e colar no Claude que já paga. Sem chave, sem custo por uso e sem chamada externa feita pelo app.

## Objetivo
Tirar do Lucas o trabalho de classificar gasto por gasto e dar um resumo pronto dos números do app para conversar com a IA sobre o que mudou, onde cortar e o que vem.

## Critérios de aceite
### A. Categorias sugeridas (`/categorias/sugestoes`)
- **CA1:** Dado gastos sem categoria, quando abro a tela, então vejo a lista exata dos nomes que vão no texto, desmarco qualquer um, e só os marcados entram no que é copiado.
- **CA2:** Só entra compra no cartão: crédito, ou débito cuja descrição diga que é compra. Pix, transferência, boleto, saque e dinheiro ficam de fora, mesmo que importados como débito ou crédito. O texto leva número da linha, nome do lugar limpo e nomes das categorias; valor, data, conta, e-mail da conta e identificador não entram, nem quando o banco escreve valor, data ou hora na descrição.
- **CA3:** A resposta colada só vale para linha marcada da lista, com número e nome iguais, e categoria de despesa minha ou "não sei". O resto é descartado e contado na tela. Se eu colar a conversa inteira, vale a lista com mais linhas que conferem e, no empate, a última. Resposta ilegível mostra erro claro e não muda nada.
- **CA4:** Eu reviso e troco antes de gravar. "Aplicar" grava tudo ou nada, só em gasto que continua sem categoria, e repetir não muda nada.
- **CA5:** Os próximos gastos do mesmo lugar já entram classificados, por regra, só quando o nome tem 5 letras ou mais, sem contar palavras genéricas (cartão, bandeira, maquininha), aparece literalmente em todas as descrições do grupo e não aparece nas de outro lugar da lista. Nos outros casos a tela avisa, antes de gravar, que a regra não será criada e por quê: nome genérico, regra que já existe (e para onde ela leva) ou limite de 200 regras. Regra existente nunca é trocada.
- **CA6:** Sem nenhuma categoria cadastrada, um clique cria as padrão mais Compras, Carro e Estudos.

### B. Resumo do mês para a IA (`/analise`)
- **CA7:** "Resumo para a IA" mostra o texto inteiro antes de copiar. A leitura acontece no Claude do Lucas; nada volta para o app.
- **CA8:** Todo número do texto é calculado e formatado em reais pelo app. O texto pede para a IA não inventar número e dizer quando faltar dado.
- **CA9:** Vão só totais por categoria, entradas, saídas, histórico mensal, cortes já calculados sem nome de lugar e previsão somada. Mês parcial vai marcado como parcial, também no histórico, e mês sem dado (ou só com pagamento de fatura) não vira zero. Os cortes usam no máximo 3 meses já encerrados, só os que têm gasto lançado, e o texto diz quais. Sem gasto no mês, o botão não aparece e a tela explica o que falta.
- **CA10:** O texto pede para não recomendar investimento, e a tela diz que a leitura é educativa.

### C. Segurança
- **CA11:** O app não envia nada para fora: o texto só vai para a área de transferência, a pedido. Se copiar falhar, o texto continua selecionável. A tela avisa que, ao colar, ele fica no histórico do Claude.
- **CA12:** A gravação em lote exige a assinatura do servidor, só alcança dados do próprio usuário e aceita no máximo 100 lugares e 2.000 gastos por vez.

## Casos de borda
Nenhum gasto sem categoria; mais de 100 lugares (mostra os 100 de maior valor e diz quantos ficaram); resposta com texto em volta do JSON ou linha repetida; gasto classificado à mão durante a revisão (não é sobrescrito); categoria apagada antes de aplicar (recusa tudo com aviso); nome de lugar com texto que tenta dar ordem à IA (vai como dado, em uma linha, e a resposta é validada).

## Fora do escopo
Chamada automática por API, conversa dentro do app, sugestão de investimento, gravação sem revisão, guardar o texto ou a resposta.

## Riscos e premissas
**Premissas confirmadas:** o contexto só com totais já existe em `src/lib/assistente/contexto.ts`, sem tela; o gatilho de categoria só age ao inserir, por isso o histórico precisa de gravação em lote; não existe RPC de lote; o nome limpo não aparece na descrição em 3 de 5 exemplos (por isso o CA5); `confirmar_importacao` nasceu gravando todo CSV como débito, inclusive Pix (por isso o CA2 exige sinal de compra).

**O que pode dar errado**
- Nome de pessoa vai no texto → Pix importado como débito → exigir sinal de compra, com teste, e lista visível.
- Categoria errada vira regra e se repete → a IA erra em nome ambíguo → revisão obrigatória, "não sei" e regra só literal.
- Resposta colada de outra lista → números trocados → o app confere número e nome juntos.
- Número inventado na leitura do mês → a IA faz conta → valores prontos no texto e pedido explícito; o app não mostra nem grava essa leitura.
- Migração em produção falha no meio → dado real → backup restaurado antes e OK próprio do Lucas.

**Onde o pedido pode não ser o melhor caminho:** hoje há um só mês, uma só fatura, tudo sem categoria e sem renda. Comparar, prever e sugerir economia com isso daria leitura vazia. Por isso a parte A vem primeiro, e a parte B só rende depois de três meses de extratos e faturas.

**Limites conhecidos:** na dúvida, a compra fica de fora da lista (loja chamada "Ted Baker" parece TED). Data por extenso ("03 de junho") continua no nome, porque também é nome de rua. Formato novo de banco pode passar: por isso a lista é visível antes de copiar.

**Confiança na abordagem:** alta na parte A; média na parte B, até haver três meses reais.

## Premissas e garantias
Gravação em uma transação só; repetição segura, porque só altera gasto sem categoria; trava por usuário antes de criar regra; entrada validada no app e de novo no banco; nenhum serviço externo.

## Trade-off escolhido
Copiar e colar em vez de API: dois passos a mais, porém sem custo, sem chave e sem serviço externo para falhar.
