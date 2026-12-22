# Novo visual: menos menu, início útil e um só lugar para enviar arquivos

**Pronto significa:** CA1 a CA10 passam em componente e navegador; as suítes atuais seguem verdes; telas vistas em 320, 375, 768, 1024, 1280 e 1440 px, nos dois temas, sem violação do axe.

Estado: aprovado por Lucas em 22/12/2026 ("Aprovo o plano"). Publicado em 22/12/2026 (PR 28, merge f7293c6).

## Objetivo
As telas precisam responder logo "quanto gastei, quanto falta pagar e o que preciso conferir", e o envio de extrato e fatura não pode depender de saber qual tela abrir.

## Critérios de aceite
### Menu
- **CA1:** No computador, o topo mostra 5 áreas em uma linha a partir de 1024 px, mais o botão "Enviar arquivo". O e-mail fica dentro do menu da conta, com tema e sair.
- **CA2:** Cada área mostra suas telas em abas. Toda tela atual continua acessível no mesmo endereço, e a área e a aba ativas ficam marcadas.
- **CA3:** Abaixo de 1024 px, as 5 áreas ficam em uma barra fixa embaixo, sem cobrir conteúdo nem botão. "Ctrl K" não aparece ali.

| Área | Abas (endereço mantido) |
|---|---|
| Início | /dashboard |
| Lançamentos | /transacoes, /assinaturas, /categorias |
| Contas | /contas, /cartoes, /faturas |
| Para onde foi | /para-onde-foi, /analise |
| Planejar | /planejamento, /orcamentos, /cofrinhos |

O botão "Enviar arquivo" abre /importar.

### Início
- **CA4:** O primeiro bloco mostra gasto do mês, falta pagar (vencido mais o que vence até o fim do mês) e o que falta conferir. Em 375x812, os três aparecem sem rolar.
- **CA5:** Os valores são os mesmos das fontes atuais: o gasto é igual ao total do mês em Para onde foi; falta pagar é a soma das contas a pagar no prazo.
- **CA6:** Contas a pagar mostra só o vencido e o mês, com atalho para todas. As cotações saem do topo e vão para Planejar.

### Lançamentos
- **CA7:** A tela abre na lista e nos filtros. "Novo lançamento" abre o formulário atual, com foco no primeiro campo, e fecha pelo teclado sem perder o que foi digitado.

### Enviar arquivo
- **CA8:** Dado que escolhi "Extrato do banco", quando envio o arquivo, então ele segue o recebimento de Contas (não cria gasto) e termina na conferência daquela conta. Sem conta cadastrada, o cadastro aparece ali.
- **CA9:** Dado que escolhi "Fatura do cartão", então segue o fluxo atual de fatura, com cartão e mês.
- **CA10:** A importação que cria lançamentos direto continua como "Outra planilha", com aviso de que extrato do banco deve ir pela primeira opção.

## Casos de borda
Sem dados; mês passado e futuro (falta pagar vai sempre pelo menos até o fim do mês corrente); falha em uma das consultas (mostra erro, nunca zero); nome de conta longo; teclado aberto no celular; margem inferior do iPhone.

## Fora do escopo
IA, cores e letras novas, mudança no banco, CAPTCHA, termos e novas regras de cálculo.

## Riscos e premissas
**Premissas confirmadas:** as 13 telas têm endereço próprio; `/importar` já separa extrato e fatura; o recebimento que não cria gasto existe em `contas-bancarias.tsx`; as cores já têm tema claro e escuro.

**O que pode dar errado**
- Atalho antigo ou app instalado quebra → endereço mudou → nenhum endereço muda; teste percorre os 13.
- Início mostra número diferente das outras telas → soma refeita na tela → usar as funções atuais; teste compara as duas telas.
- Barra inferior cobre botão → altura fixa sobre conteúdo → reserva de espaço e teste em 320 e 375 px.
- Jornadas existentes falham → dependem de "Menu" e do formulário aberto → ajustar só o passo de abertura, sem retirar asserção.
- Extrato vai pelo caminho que cria gasto → duas opções parecidas → a opção de banco usa só o recebimento; teste confere que o total de gastos não muda.

**Onde o pedido pode não ser o melhor caminho:** visual novo sozinho não garante uso. A prova real é enviar um mês verdadeiro de extrato e fatura; vale fazer isso logo após a fase 2.

## Trade-off escolhido
Agrupar as telas em vez de juntá-las: ainda são 13 telas, mas nenhuma função some e a mudança pode ser desfeita.
