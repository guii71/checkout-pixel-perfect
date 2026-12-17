export type Shipping = 'standard' | 'express' | 'pickup';
export const money = (value: number) => value.toLocaleString('pt-BR', {style:'currency',currency:'BRL'});
export function totals(shipping: Shipping, pix = true) {
  const delivery = shipping === 'standard' ? 3490 : shipping === 'express' ? 4490 : 0;
  return { product:320000, guarantee:19799, delivery, discount:pix ? 9600 : 0, total:320000+19799+delivery-(pix ? 9600 : 0) };
}
export function validCpf(input: string) {
  const cpf = input.replace(/\D/g,'');
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1+$/.test(cpf)) return false;
  for(let size=9; size<11; size++) {
    let sum = 0;
    for(let i=0;i<size;i++) sum += Number(cpf[i]) * (size+1-i);
    const digit = (sum * 10) % 11;
    if ((digit === 10 ? 0 : digit) !== Number(cpf[size])) return false;
  }
  return true;
}
export function validAddress(cep: string, street: string, number: string) {
  return /^\d{8}$/.test(cep.replace(/\D/g,'')) && street.trim().length > 2 && number.trim().length > 0;
}
