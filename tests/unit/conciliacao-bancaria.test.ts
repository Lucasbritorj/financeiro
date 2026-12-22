import {test} from 'node:test';
import assert from 'node:assert/strict';
import {candidatosParaLinha} from '../../src/lib/conciliacao-bancaria.ts';
const base={id:'1',data_compra:'2026-10-03',descricao:'Mercado',valor_total:1000,tipo:'DESPESA',natureza:'CONSUMO',data_vencimento:null};
test('candidatos respeitam sinal, centavos e janela sem escolher entre compras iguais',()=>{
 const candidatos=[base,{...base,id:'2'},{...base,id:'3',tipo:'RECEITA'},{...base,id:'4',valor_total:1001},{...base,id:'5',data_compra:'2026-10-10'}];
 assert.deepEqual(candidatosParaLinha({data:'2026-10-03',valor:-1000},candidatos).map(t=>t.id),['1','2']);
});
test('boleto marcado como pago em outro dia continua nas opções perto do vencimento',()=>{
 const boleto={...base,data_compra:'2026-12-21',data_vencimento:'2026-10-20'};
 assert.equal(candidatosParaLinha({data:'2026-10-20',valor:-1000},[boleto]).length,1);
 assert.equal(candidatosParaLinha({data:'2026-11-30',valor:-1000},[boleto]).length,1,'pago com atraso');
 assert.equal(candidatosParaLinha({data:'2026-10-01',valor:-1000},[boleto]).length,0,'bem antes de vencer');
 assert.equal(candidatosParaLinha({data:'2026-11-30',valor:-1000},[{...boleto,data_compra:'2026-10-21'}]).length,0,'depois de já pago');
 const mensais=[{...boleto,id:'set',data_vencimento:'2026-09-10'},{...boleto,id:'out',data_vencimento:'2026-10-10'}];
 assert.deepEqual(candidatosParaLinha({data:'2026-10-11',valor:-1000},mensais).map(t=>t.id),['out','set'],'vencimento mais próximo primeiro');
});
