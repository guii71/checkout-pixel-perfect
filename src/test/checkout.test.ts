import {describe,it,expect} from 'vitest';
import {totals,validAddress,validCpf} from '@/lib/checkout';
describe('Regras documentadas da referência',()=>{
 it('reproduz total Pix padrão de R$ 3.336,89',()=>{expect(totals('standard').total).toBe(333689);});
 it('aplica frete expresso de R$ 44,90',()=>{expect(totals('express').delivery).toBe(4490);expect(totals('express').total).toBe(334689);});
 it('retirada não cobra entrega',()=>{expect(totals('pickup').delivery).toBe(0);expect(totals('pickup').total).toBe(330199);});
 it('desconto de R$96 é exclusivo do Pix',()=>{expect(totals('standard',false).discount).toBe(0);expect(totals('standard',false).total).toBe(343289);});
 it('endereço requer CEP de oito dígitos, rua e número',()=>{expect(validAddress('12345-678','Rua de teste','25')).toBe(true);expect(validAddress('123','Rua de teste','25')).toBe(false);expect(validAddress('12345678','','25')).toBe(false);expect(validAddress('12345678','Rua de teste','')).toBe(false);});
 it('valida dígitos do CPF e rejeita sequências repetidas',()=>{expect(validCpf('529.982.247-25')).toBe(true);expect(validCpf('529.982.247-26')).toBe(false);expect(validCpf('111.111.111-11')).toBe(false);expect(validCpf('123')).toBe(false);});
});
