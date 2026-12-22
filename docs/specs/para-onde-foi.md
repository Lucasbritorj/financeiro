# Para onde foi: gasto sem repetição e cortes em reais

**Pronto significa:** CA1 a CA10 passam em testes (SQL em Postgres 17 descartável, unidade e componente), lint e build passam, e a tela foi vista em celular e computador com conta sintética.

Plano aprovado por Lucas em 21/12/2026 ("Pode executar"). Sem publicação, sem migração remota e sem push nesta obra.

## Objetivo
O app precisa mostrar o destino do dinheiro nos últimos 3 meses e apontar até 3 cortes em reais, com números que não contem a mesma compra duas vezes.

## Critérios de aceite
### Gasto sem repetição
- **CA1:** Dado um gasto à vista já lançado sem conta, quando a linha do extrato de mesmo valor, sinal e data até 3 dias for marcada NOVA, então a RPC recusa com FW409 e pede o vínculo; o total de gastos não muda. O mesmo vale para boleto, aberto ou pago, e fatura de cartão de mesmo valor (pagamento até 3 dias; ou de 15 dias antes do vencimento até o dia marcado como pago, com atraso de até 120 dias) e transferência entre contas próprias. Se for mesmo outro gasto, a dica manda lançar em Transações e vincular.
- **CA1b:** Dado um boleto ou fatura marcado como pago em outro dia, quando a linha do banco estiver nesse prazo e for vinculada, então a data do pagamento passa a ser a do banco, com a data anterior no histórico; desfazer o vínculo devolve a data anterior. A opção de vínculo mostra o vencimento, o mais próximo da linha primeiro.
- **CA2:** Dada uma linha registrada como NOVA e depois desfeita, quando for marcada NOVA de novo, então a RPC recusa (o lançamento anterior foi preservado) e vincular funciona.
- **CA3:** Dado um lançamento por Pix, débito, transferência ou boleto pago, ou uma fatura quitada, sem movimento bancário e com data entre o saldo inicial da conta e a data de fechamento, quando a conta for fechada, então a RPC recusa com FW409, mesmo com saldo igual.
- **CA4:** Dinheiro vivo não bloqueia CA1 nem CA3, porque não aparece no extrato.
- **CA5:** A conferência lista tudo o que trava o fechamento, desde o início da conta até o fim do mês escolhido, e não oferece "Registrar nova" quando a trava recusaria; o motivo exibido vem da mesma função do banco.
- **CA6:** Um titular não vê nem é bloqueado por lançamento de outro.

### Tela "Para onde foi"
- **CA7:** Mostra 3 meses completos (o último é o mês anterior ao atual, com navegação), por categoria e, dentro dela, por estabelecimento. A soma de cada mês é igual às saídas do Dashboard.
- **CA8:** Mostra até 3 cortes, do maior para o menor, em reais por mês, com a conta que gerou cada um. Dois cortes nunca usam a mesma despesa.
- **CA9:** Cada mês tem selo "conferido" ou "parcial" com o que falta. Lançamento sem conta deixa parcial o mês em que conta como gasto e o mês em que foi pago; boleto em aberto, o mês em que conta como gasto. Com mês parcial, os cortes aparecem como prévia.
- **CA10:** Mostra o total sem categoria com atalho para classificar.

## Regra dos cortes
1. **Voltar ao melhor mês:** categoria com gasto em todos os meses usados; corte = média − menor mês.
2. **Metade das vezes:** estabelecimento com pelo menos 4 compras por mês, em média; corte = metade da média mensal. Valor idêntico que aparece uma vez em cada mês é parcela ou conta fixa e fica fora desta regra. Compra que o banco marca como parcela ("PARC 03/12") também fica fora. Com um só mês usado não dá para reconhecer as outras parcelas e contas fixas: a tela e o texto da IA avisam.

**Meses usados (corrigido em 22/12/2026):** a média considera só os meses da janela que têm gasto lançado. Antes dividia sempre por 3, e um mês não lançado encolhia a média. Quando falta mês, a tela diz quais entraram.

Cada categoria entra uma única vez, com a regra de maior valor. Sem categoria, cada estabelecimento conta como um grupo. Corte abaixo de R$ 20 não aparece. Conta fixa e estável não gera corte pelas próprias regras.

## Casos de borda
Sem dados; um só mês com gasto; compra única; pagamento de fatura (não é consumo); parcela de cartão pela competência; mais de 1.000 lançamentos; erro de consulta (mostra erro, nunca zero).

## Fora do escopo
IA (próxima obra), bloquear orçamento, investimentos, saque em dinheiro como conta própria, correção automática de lançamentos antigos.

## Riscos e premissas
**Premissas confirmadas no código:** `processar_transacao_completa` não reconhece repetição; `desfazer_conciliacao_conta` preserva o lançamento; `coberturaMes` já calcula contas, faturas e pendências; `vw_movimentos_competencia` é a fonte do Dashboard.

**O que pode dar errado**
- Duas compras reais iguais no mesmo período → a trava impede NOVA na primeira → vincular uma e registrar a outra mantém o total certo; teste cobre.
- Lançamento de conta que não está cadastrada → bloqueia o fechamento → a mensagem diz para vincular, corrigir ou cadastrar a outra conta.
- Compra do fim do mês que o banco só lança no mês seguinte → fechamento espera o próximo extrato → é o preço de não fechar com número incerto.
- Extrato faltando parece economia → corte falso → selo parcial e aviso de prévia.
- Fatura paga só em parte → o valor do banco não bate com o da fatura → não há vínculo automático; o pagamento parcial fica fora desta obra.
- Tela publicada antes da migração → consulta falha → instalar a migração primeiro.

**Onde o pedido pode não ser o melhor caminho:** saque marcado como despesa mais compras em dinheiro lançadas à mão ainda contam duas vezes. A tela avisa quando há lançamento em dinheiro; resolver exige uma conta "carteira".

## Premissas e garantias
- **Repetição:** repetir a ação não cria outro gasto (CA1, CA2).
- **Concorrência:** a RPC trava a conta (`for update`); a conferência ocorre dentro da mesma transação.
- **Isolamento:** visão com `security_invoker` e filtro explícito por titular nas RPCs.

## Trade-off escolhido
Recusar a operação no banco em vez de só avisar na tela: mais atrito, mas a conferência não gera número dobrado em silêncio.
