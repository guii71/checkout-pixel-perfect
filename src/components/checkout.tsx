import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, X, MapPin, Check, ShieldCheck, TriangleAlert, Tag, CreditCard, Plus, ChevronUp, Info, Truck, UserRound, Megaphone, CheckCircle2, Loader2 } from 'lucide-react';
import { money, totals, validAddress, validCpf, type Shipping } from '@/lib/checkout';
import { submitCheckout } from '@/lib/checkout-submit';

type Step = 'delivery' | 'address' | 'payment' | 'review' | 'done';

/** Dados do produto do pedido. Quando não vêm, o check-out usa os valores padrão da loja. */
type CheckoutProduct = {
  id?: string | null;
  slug?: string | null;
  title?: string | null;
  priceCents?: number | null;
};

export function Checkout({ onClose, image, product }: { onClose: () => void; image: string; product?: CheckoutProduct }) {
  const [step,setStep] = useState<Step>('delivery');
  const [shipping,setShipping] = useState<Shipping>('pickup');
  const [address,setAddress] = useState(false);
  const [cep,setCep] = useState('');
  const [street,setStreet] = useState('');
  const [number,setNumber] = useState('');
  const [complement,setComplement] = useState('');
  const [reference,setReference] = useState('');
  const [mainAddress,setMainAddress] = useState(false);
  const [twoCards,setTwoCards] = useState(false);
  const [payment,setPayment] = useState('pix');
  const [name,setName] = useState('');
  const [cpf,setCpf] = useState('');
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [exit,setExit] = useState(false);
  const [summary,setSummary] = useState(false);
  const [submitting,setSubmitting] = useState(false);
  const [submitError,setSubmitError] = useState('');
  const [orderId,setOrderId] = useState('');
  const scroll = useRef<HTMLDivElement>(null);

  const cost = totals(shipping,payment==='pix');
  const productCents = product?.priceCents && product.priceCents > 0 ? Math.round(product.priceCents) : cost.product;
  const totalCents = productCents + cost.guarantee + cost.delivery - cost.discount;
  const shippingSaving = shipping==='standard' ? 2443 : shipping==='express' ? 830 : 0;
  const savedCents = 9600 + shippingSaving;
  const productTitle = product?.title?.trim() || '14 pro max';

  useEffect(() => { const original = document.body.style.overflow; document.body.style.overflow='hidden'; return () => {document.body.style.overflow=original;}; },[]);
  useEffect(() => { scroll.current?.scrollTo(0,0); setError(''); },[step]);
  useEffect(() => { function escape(e:KeyboardEvent) { if(e.key==='Escape') { if(notice) setNotice(''); else if(exit) setExit(false); else setExit(true); } } document.addEventListener('keydown',escape); return () => document.removeEventListener('keydown',escape); },[notice,exit]);

  function saveAddress() {
    if (!validAddress(cep,street,number)) {setError('Informe um CEP com 8 dígitos, a rua e o número.'); return;}
    setAddress(true); setShipping('standard'); setStep('delivery');
  }

  /** Envia os dados digitados para o PostgreSQL. Nunca deixa o botão travado: o serviço tem timeout. */
  async function finish() {
    if (name.trim().split(/\s+/).length < 2) {setError('Informe seu nome completo.'); return;}
    if (!validCpf(cpf)) {setError('Informe um CPF válido.'); return;}
    setError(''); setSubmitError(''); setSubmitting(true);
    const result = await submitCheckout({
      fullName: name,
      cpf,
      cep,
      street,
      number,
      complement,
      referencePoint: reference,
      mainAddress,
      shipping,
      payment,
      twoCards,
      productId: product?.id ?? null,
      productSlug: product?.slug ?? null,
      productTitle,
      productImage: image || null,
      productCents,
      guaranteeCents: cost.guarantee,
      deliveryCents: cost.delivery,
      discountCents: cost.discount,
      totalCents,
    });
    setSubmitting(false);
    if (!result.ok) { setSubmitError(result.error); return; }
    setOrderId(result.id); setStep('done');
  }

  function proceed() {
    if(step==='delivery') {setStep('payment'); return;}
    if(step==='payment') { if(payment!=='pix') {setNotice('NuPay não está disponível neste checkout. Escolha Pix para continuar.');return;} setStep('review'); return; }
    if(step==='review') { void finish(); }
  }

  const title = step==='address' ? 'Adicionar endereço' : step==='payment' ? 'Formas de pagamento' : step==='review' ? 'Resumo da compra' : step==='done' ? 'Pedido registrado' : 'Formas de entrega';
  const priceRows = <div className="price-rows"><p><span>Valor do Produto</span><b>{money(productCents/100)}</b></p><p><span>Garantia da OLX <small>(referência)</small></span><b>{money(cost.guarantee/100)}</b></p><p><span>{shipping==='pickup' ? 'Retirar com vendedor' : shipping==='express' ? 'Entrega Expressa' : 'Entrega Padrão'}</span><b>{money(cost.delivery/100)}</b></p><p className="success"><span>Desconto no PIX</span><b>-{money(cost.discount/100)}</b></p><hr/><p className="total-row"><b>Total a pagar</b><b>{money(totalCents/100)}</b></p></div>;

  return <div className="checkout-overlay"><section className="checkout-panel" role="dialog" aria-modal="true" aria-label="Compra">
    {step!=='address' && step!=='done' && <div className="secure-banner"><ShieldCheck size={17}/> Seus dados são enviados apenas para concluir o pedido</div>}
    <header className="checkout-header">{(step==='payment'||step==='review') && <button aria-label="Voltar etapa" onClick={() => setStep(step==='review' ? 'payment' : 'delivery')}><ArrowLeft/></button>}<span>{title}</span>{step!=='done' && <button aria-label="Fechar compra" onClick={() => step==='address' ? setStep('delivery') : setExit(true)}><X/></button>}</header>
    <div ref={scroll} className="checkout-scroll">
    {step==='address' && <form id="address-form" onSubmit={e=>{e.preventDefault();saveAddress();}}><h1>Cadastre um endereço para continuar</h1><p className="muted">Informe seu endereço para ver as opções de entrega disponíveis e calcular o frete.</p><p className="documentation-note">Os dados informados são enviados ao anunciante para a entrega.</p><label><span className="field-heading">Informe seu CEP<button type="button" className="text-link dark" onClick={()=>setNotice('Não sei meu CEP — consulta de CEP não disponível neste checkout.')}>Não sei meu CEP</button></span><input value={cep} inputMode="numeric" autoComplete="off" placeholder="00000-000" onChange={e=>setCep(e.target.value.replace(/\D/g,'').slice(0,8).replace(/(\d{5})(\d)/,'$1-$2'))}/></label>{cep.replace(/\D/g,'').length===8 && <><div className="address-location"><MapPin size={22}/> Complete o endereço abaixo</div><label>Rua<input value={street} autoComplete="off" onChange={e=>setStreet(e.target.value)}/></label><label>Número<input value={number} inputMode="numeric" autoComplete="off" onChange={e=>setNumber(e.target.value)}/></label><label>Complemento (Opcional)<input value={complement} onChange={e=>setComplement(e.target.value)}/></label><label>Ponto de referência (Opcional)<input value={reference} onChange={e=>setReference(e.target.value)}/></label><div className="toggle-row">Endereço principal<button type="button" className={`switch ${mainAddress?'on':''}`} role="switch" aria-label="Endereço principal" aria-checked={mainAddress} onClick={()=>setMainAddress(!mainAddress)}><span/></button></div></>}</form>}
    {step==='delivery' && <><div className="address-box"><MapPin size={29}/><div><b>Endereço de entrega</b><p>{address ? <>{street}, {number}<br/>{cep}</> : 'Sem endereço cadastrado'}</p></div><button className="text-link underline" onClick={()=>setStep('address')}>{address?'Alterar':'Adicionar'}</button></div><h2>Como você quer receber sua compra?</h2>{!address && <div className="warning"><TriangleAlert/><span>Cadastre um endereço para visualizar as opções de entrega.</span></div>}{address && <><p className="muted">Entrega pela OLX <small>(referência)</small></p>{(['standard','express'] as const).map(method=><div key={method} className={`choice ${shipping===method?'selected':''}`}><button className="choice-button" role="radio" aria-checked={shipping===method} onClick={()=>setShipping(method)}><span className="radio-dot">{shipping===method&&<Check size={15}/>}</span><span><b>{method==='standard'?'Padrão':'Expressa'}</b><small>Em até {method==='standard'?'18':'15'} dias úteis</small></span><span className="choice-price"><s>{method==='standard'?'R$ 59,33':'R$ 53,20'}</s><b>{method==='standard'?'R$ 34,90':'R$ 44,90'}</b></span></button>{shipping===method&&<p className="choice-note">Se o vendedor não postar em até <b>5 dias</b>, você pode cancelar e receber o <b>estorno automático.</b></p>}</div>)}</>}<p className="muted">Outras entregas</p><div className={`choice ${shipping==='pickup'?'selected':''}`}><button className="choice-button" role="radio" aria-checked={shipping==='pickup'} onClick={()=>setShipping('pickup')}><span className="radio-dot">{shipping==='pickup'&&<Check size={15}/>}</span><span><b>Retirar com vendedor</b><small>Combine pelo chat da OLX.</small></span><b className="choice-price">Sem custo</b></button></div></>}
    {step==='payment' && <><div className="address-box"><Tag/><div><b>Cupom de desconto</b><p><button className="text-link underline" onClick={()=>setNotice('Cupom de desconto — não há cupons cadastrados neste checkout.')}>Adicionar</button></p></div></div><h2>Escolha como quer pagar</h2><p className="muted">Pagamentos digitais</p><div className={`choice ${payment==='pix'?'selected':''}`}><button className="choice-button" role="radio" aria-checked={payment==='pix'} onClick={()=>setPayment('pix')}><span className="radio-dot">{payment==='pix'&&<Check size={15}/>}</span><span className="pix-symbol">❖</span><span><b>Pix</b><small>Confirmação imediata</small><span className="green-tag">Economia de R$ 96,00</span></span></button>{payment==='pix'&&<p className="choice-note">Ao finalizar a compra, o pedido é registrado e o pagamento é combinado com o anunciante. Nenhuma cobrança é gerada aqui.</p>}</div><div className={`choice ${payment==='nupay'?'selected':''}`}><button className="choice-button" role="radio" aria-checked={payment==='nupay'} onClick={()=>{setPayment('nupay');setNotice('NuPay não está disponível neste checkout. Escolha Pix para continuar.');}}><span className="radio-dot">{payment==='nupay'&&<Check size={15}/>}</span><span className="nupay-symbol">nu</span><span><b>NuPay (Clientes Nubank)</b><small>Pague com saldo, crédito ou limite adicional</small><span className="purple-tag">Parcelamento até 24x</span></span></button></div><p className="muted">Cartão de crédito</p><div className="toggle-row"><button className={`switch ${twoCards?'on':''}`} role="switch" aria-label="Combinar 2 cartões" aria-checked={twoCards} onClick={()=>{setTwoCards(!twoCards);setNotice('Combinar 2 cartões — não está disponível neste checkout.');}}><span/></button>Combinar 2 cartões</div><button className="add-card bordered" onClick={()=>setNotice('Adicionar cartão de crédito — pagamento com cartão não está disponível neste checkout. Nenhum dado de cartão é coletado aqui.')}><CreditCard/>Adicionar cartão de crédito<Plus/></button></>}
    {step==='review' && <><h1>Revise seu pedido</h1><div className="review-product bordered"><img src={image} alt={productTitle}/><span>{productTitle}</span></div><div className="review-product bordered"><UserRound className="muted"/><span>Anunciante da loja</span></div><div className="section-heading"><h2>Método de pagamento</h2><button className="text-link" onClick={()=>setStep('payment')}>Alterar pagamento</button></div><div className="review-product bordered"><span className="pix-symbol">❖</span><span><b>Pix</b><small className="muted">Confirmação imediata</small></span><b className="push-right">{money(totalCents/100)}</b></div>{priceRows}<div className="saving green-tag">Você economizou {money(savedCents/100)}</div><div className="info-banner icon-line"><Info/><span>Os valores seguem o anúncio. Este checkout não usa gateway de pagamento e não gera cobrança automática.</span></div><h2>Endereço da entrega</h2><div className="review-product bordered"><Truck/><span>{address ? <>{street}, {number}<br/>CEP {cep}</> : 'Retirada com o anunciante'}</span><button className="text-link" onClick={()=>setStep('address')}>Alterar</button></div><p>Detalhes da entrega<br/><b>{shipping==='pickup'?'Retirar com vendedor':shipping==='standard'?'Padrão · Em até 18 dias úteis':'Expressa · Em até 15 dias úteis'}</b></p><hr/><label>Nome completo*<input value={name} autoComplete="off" onChange={e=>setName(e.target.value)} placeholder="Digite seu nome completo"/></label><label>CPF*<input value={cpf} autoComplete="off" inputMode="numeric" maxLength={14} placeholder="000.000.000-00" onChange={e=>setCpf(e.target.value.replace(/\D/g,'').slice(0,11).replace(/(\d{3})(\d)/,'$1.$2').replace(/(\d{3})(\d)/,'$1.$2').replace(/(\d{3})(\d{1,2})$/,'$1-$2'))}/></label><div className="info-banner icon-line"><Info/><span>Ao finalizar, os dados informados são gravados para o anunciante processar o pedido.<br/><button className="text-link" onClick={()=>setNotice('Termos e condições — documento não cadastrado nesta loja.')}>Acessar termos e condições</button></span></div></>}
    {step==='done' && <div className="pix-screen"><h2><CheckCircle2 size={22}/>Pedido registrado</h2><p className="muted">Os dados do seu pedido foram enviados ao anunciante.</p>{orderId && <div className="code-unavailable">Protocolo: {orderId}</div>}<div className="info-banner icon-line"><Info/><span>Este checkout não usa gateway de pagamento: nenhuma cobrança foi gerada. O pagamento e a entrega são combinados com o anunciante.</span></div><div className="address-box"><Truck/><div><b>Entrega</b><p>{shipping==='pickup' ? 'Retirar com o anunciante' : shipping==='standard' ? 'Padrão · em até 18 dias úteis' : 'Expressa · em até 15 dias úteis'}</p></div></div>{priceRows}</div>}
    {error&&<p className="form-error" role="alert">{error}</p>}
    {submitError&&<p className="form-error" role="alert">{submitError}</p>}
    </div>
    <footer className="checkout-bottom">{step!=='address'&&step!=='done'&&<div className="progress"><span style={{width:step==='delivery'?'33.33%':step==='payment'?'66.66%':'100%'}}/></div>}{summary&&step!=='done'&&<div className="expanded-summary">{priceRows}</div>}<div className="checkout-bottom-inner">{step==='address'?<button className="primary full" type="submit" form="address-form">Salvar endereço</button>:step==='done'?<button className="primary full" onClick={onClose}>Voltar para a loja</button>:<>{step!=='review'&&<button className="bottom-total" onClick={()=>setSummary(!summary)} aria-expanded={summary}><s>{money((totalCents+savedCents)/100)}</s><b>{money(totalCents/100)} <ChevronUp size={18}/></b><small>Economia de {money(savedCents/100)}</small></button>}<button className={`primary ${step==='review'?'full':''}`} disabled={submitting} onClick={proceed}>{step==='delivery'?'Continuar':step==='payment'?'Revisar pedido':submitting?<><Loader2/>Enviando pedido…</>:`Finalizar compra - ${money(totalCents/100)}`}</button></>}</div></footer>
    {notice&&<div className="inner-backdrop"><div className="notice-modal" role="alertdialog" aria-label="Informação"><button className="close" aria-label="Fechar informação" onClick={()=>setNotice('')}><X/></button><h2>Informação</h2><p>{notice}</p><button className="primary full" onClick={()=>setNotice('')}>Entendi</button></div></div>}
    {exit&&<div className="inner-backdrop"><div className="exit-sheet" role="alertdialog" aria-label="Confirmar saída"><button className="close" aria-label="Fechar confirmação" onClick={()=>setExit(false)}><X/></button><div className="megaphone"><Megaphone size={92}/></div><h2>Tem certeza que quer sair?</h2><p>Você está quase lá.<br/>Se sair agora, os dados preenchidos serão perdidos.</p><button className="primary full" onClick={()=>setExit(false)}>Continuar a compra</button><button className="text-link exit-link" onClick={onClose}>Sair mesmo assim</button></div></div>}
  </section></div>;
}
