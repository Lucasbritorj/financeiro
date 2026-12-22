import {test} from 'node:test';
import assert from 'node:assert/strict';
import {candidatosParaLinha,lancamentosSemConta,podeRegistrarNova} from '../../src/lib/conciliacao-bancaria.ts';
const base={id:'1',data_compra:'2026-10-03',descricao:'Mercado',valor_total:1000,tipo:'DESPESA',natureza:'CONSUMO',forma_pagamento:'DEBITO'};
test('candidatos respeitam sinal, centavos e janela sem escolher entre compras iguais',()=>{
 const candidatos=[base,{...base,id:'2'},{...base,id:'3',tipo:'RECEITA'},{...base,id:'4',valor_total:1001},{...base,id:'5',data_compra:'2026-10-10'}];
 assert.deepEqual(candidatosParaLinha({data:'2026-10-03',valor:-1000},candidatos).map(t=>t.id),['1','2']);
});
test('CA5: registrar nova some quando já existe lançamento compatível; dinheiro vivo não impede',()=>{
 const linha={data:'2026-10-03',valor:-1000};
 assert.equal(podeRegistrarNova(linha,[base]),false);
 assert.equal(podeRegistrarNova(linha,[{...base,forma_pagamento:'DINHEIRO'}]),true);
 assert.equal(podeRegistrarNova(linha,[{...base,valor_total:1001}]),true);
});
test('CA5: lista do mês traz só o que o banco deveria mostrar',()=>{
 const lista=lancamentosSemConta([base,{...base,id:'2',forma_pagamento:'DINHEIRO'},{...base,id:'3',data_compra:'2026-11-01'}],'2026-10');
 assert.deepEqual(lista.map(t=>t.id),['1']);
});
