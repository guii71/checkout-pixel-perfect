import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { Heart, Share2, ShieldCheck, ShoppingCart, MessageCircle, Camera, Copy, Ticket, HandCoins, BadgeDollarSign, Grid2X2, Award, Layers, Star, Box, Smartphone, Zap, MapPin, Building2, CalendarDays, CheckCircle2, Flag, X, ChevronRight } from 'lucide-react';
import phone from '@/assets/iphone-roxo.jpg.asset.json';
import { Checkout } from '@/components/checkout';

export const Route = createFileRoute('/')({
  head: () => ({ meta: [
    { title: '14 pro max | Reprodução demonstrativa' },
    { name: 'description', content: 'Estudo visual de anúncio de iPhone 14 Pro Max e etapas de compra. Demonstração independente, sem pagamentos reais.' },
    { property: 'og:title', content: '14 pro max | Reprodução demonstrativa' },
    { property: 'og:description', content: 'Anúncio e compra em uma experiência demonstrativa para celular.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' },
    { name: 'robots', content: 'noindex, nofollow' },
  ] }), component: Index,
});
const details = [
  [Grid2X2, 'Categoria', 'Celulares E Smartphones'], [Award, 'Marca', 'Apple'],
  [Layers, 'Modelo', 'Iphone 14 Pro Max'], [Star, 'Condição', 'Usado - Excelente'],
  [Box, 'Memória interna', '128gb'], [Smartphone, 'Cor', 'Roxo'],
  [Zap, 'Saúde da bateria', 'Ok (60% Até 79%)'], [Grid2X2, 'Aceita trocas', 'Não'],
] as const;
function Index() {
  const [ready, setReady] = useState(false);
  const [favorite, setFavorite] = useState(false);
  const [description, setDescription] = useState(false);
  const [checkout, setCheckout] = useState(false);
  const [notice, setNotice] = useState('');
  const [gallery, setGallery] = useState(false);
  const [copied, setCopied] = useState(false);
  const [cep, setCep] = useState('');
  useEffect(() => { setReady(true); }, []);
  function undocumented(name: string) { setNotice(name); }
  async function copyCoupon() { try { await navigator.clipboard.writeText('PROMO30'); setCopied(true); } catch { setNotice('Copiar cupom — o navegador não permitiu copiar. Código: PROMO30'); } }
  return <>
    <div className="demo-ribbon">Demonstração independente · sem vínculo com a OLX · sem cobranças</div>
    <header className="site-header"><a className="reference-brand" href="#" aria-label="Início da demonstração"><span>o</span><span>l</span><span>x</span></a><span className="header-caption">Reprodução de referência</span><div className="header-actions"><button aria-label={favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'} aria-pressed={favorite} onClick={() => setFavorite(!favorite)}><Heart fill={favorite ? 'currentColor' : 'none'} /></button><button aria-label="Compartilhar anúncio" onClick={async () => { try { await navigator.clipboard.writeText(location.href); setNotice('Link do anúncio copiado'); } catch { setNotice('Compartilhar — cópia indisponível neste navegador'); } }}><Share2 /></button></div></header>
    <main className="listing">
      <div className="product-main">
        <button className="product-photo" aria-label="Abrir galeria do produto" onClick={() => setGallery(true)}><img src={phone.url} alt="iPhone 14 Pro Max roxo sobre a caixa" fetchPriority="high" /><span className="guarantee"><ShieldCheck size={16} /> Garantia da OLX <small>referência</small></span><span className="photo-count"><Camera size={14} /> 1/2</span></button>
        <section className="product-info"><h1>14 pro max</h1><div className="tags"><span>Entrega Fácil</span><span>Garantia da OLX</span></div><div className="price-block"><s>R$ 3.200</s><div className="main-price">R$ 3.104<small>no Pix</small></div><div className="payment-brands"><span className="pix-brand">❖</span><span className="nu-brand">nu</span><span className="visa-brand">VISA</span><span className="master-brand">●●</span><span className="elo-brand">elo</span><span className="hiper-brand">Hipercard</span><span className="amex-brand">AMEX</span></div><p className="installment">1x sem juros de R$ 3.200,00</p><button className="text-link underline" onClick={() => undocumented('Mais opções de parcelamento')}>Mais opções de parcelamento</button></div>
        <button className="action-row" onClick={() => undocumented('Fazer oferta')}><HandCoins />Fazer oferta</button><button className="action-row" onClick={() => undocumented('Simular empréstimo')}><BadgeDollarSign />Simular empréstimo</button>
        <div className="coupon"><Ticket size={33}/><div><strong>R$ 30 OFF</strong><p>Copie ou digite <b>PROMO30</b> na<br/> etapa de pagamento.</p><small>*Cupons limitados.</small></div><button onClick={copyCoupon}>{copied ? 'Copiado!' : 'Copiar'}<Copy size={23}/></button></div>
        <div className="shipping-calc"><div><b>Calcule o frete</b><button className="text-link" onClick={() => undocumented('Não sei meu CEP')}>Não sei meu CEP</button></div><input aria-label="CEP para calcular frete" inputMode="numeric" placeholder="Digite o CEP para ver o frete" value={cep} maxLength={9} onChange={e => setCep(e.target.value.replace(/\D/g,'').slice(0,8).replace(/(\d{5})(\d)/,'$1-$2'))}/>{cep.replace(/\D/g,'').length === 8 && <small className="muted">Consulte as opções na demonstração de compra.</small>}</div>
        <section className="description"><h2>Descrição</h2><p>iPhone 14 Pro Max, um smartphone premium com design elegante e desempenho excepcional. {description ? '' : '...'}</p>{description && <p className="documentation-note">O texto completo não foi aberto no vídeo. Somente o trecho documentado está reproduzido.</p>}<button className="text-link" aria-expanded={description} onClick={() => setDescription(!description)}>{description ? 'Ver menos' : 'Ver descrição completa'}</button></section>
        <section className="consortium bordered"><div className="phone-illustration"><Smartphone size={58}/><span><CheckCircle2 size={26}/></span></div><div className="section-heading"><h2>Consórcio fácil e sem burocracia!</h2><span className="new-tag">Novidade</span></div><p>Com o consórcio inteligente, você encontra a parcela ideal para garantir seu novo smartphone no prazo que cabe no seu bolso! Simule agora e planeje o seu próximo celular!</p><button className="outline small" onClick={() => undocumented('Simular consórcio agora!')}>Simular consórcio agora!</button></section>
      </section></div>
      <div className="product-secondary"><div className="advertisement">publicidade</div><section className="details section-space"><h2>Detalhes</h2><div className="details-grid">{details.map(([Icon,label,value]) => <div className="detail bordered" key={label}><Icon size={23}/><small>{label}</small><b>{value}</b></div>)}</div></section>
      <section className="location section-space"><h2>Localização</h2><div><Building2 size={48}/><p><b>Maguari</b><br/><span className="muted">Ananindeua, PA, 67145101</span></p></div></section>
      <section className="recommendations section-space"><h2>Também podem te interessar</h2><div className="recommendation-track">{['Iphone 14 pro max original', 'iPhone 16 Pro Titânio Preto'].map((title,i) => <button className="recommendation" key={title} onClick={() => undocumented(title)}><div className="recommendation-image"><Smartphone size={83}/><Heart size={20}/></div><h3>{title}</h3><span className="green-tag">Frete grátis</span> <span className="green-tag">Até 10x sem juros</span><h3>R$ {i ? '4.350' : '2.000'}</h3><small className="muted">{i ? '7/12/2026, 21:11' : '12/12/2026, 1:54'}　Belém - PA</small></button>)}</div><p className="documentation-note">Fotos dessas recomendações não disponíveis separadamente na referência.</p></section>
      <section className="section-space"><h2>Mais vistos na sua região em Celulares e Smartphones</h2><div className="recommendation-track">{['S24 base 256gb','iPhone 11 pra vender logo!'].map((title,i) => <button className="recommendation" key={title} onClick={() => undocumented(title)}><div className="recommendation-image"><Smartphone size={83}/></div><h3>{title}</h3><h3>R$ {i ? '900' : '1.900'}</h3><small className="muted">Belém - PA</small></button>)}</div></section>
      <section className="seller section-space"><h2>Sobre o anunciante</h2><div className="bordered seller-card"><div className="info-banner"><span className="new-tag">Novo</span><p>Esta conta passou por um processo de validação de identidade</p><button className="text-link" onClick={() => undocumented('Validação de identidade')}>Saiba mais</button></div><div className="seller-person"><div className="avatar">L</div><div><small>Conta verificada <CheckCircle2 size={14}/></small><h2>Laila</h2><small>Último acesso há 9 horas</small></div></div><div className="seller-level"><span>Intermediário</span><div><i/><i/></div></div><p className="icon-line"><CalendarDays size={18}/> Na OLX desde novembro de 2021</p><p className="icon-line"><MapPin size={18}/> Maguari, Ananindeua - PA</p><button className="outline full" onClick={() => undocumented('Acessar perfil do anunciante')}>Acessar perfil do anunciante</button><hr/><h3>Histórico de vendas</h3><div className="stars">★★★★★</div><small className="muted">Este anunciante ainda não possui avaliações</small><div className="sales"><p><CheckCircle2/><b>4</b><small>Vendas concluídas</small></p><p><X/><b>00</b><small>Vendas canceladas</small></p></div><hr/><h3>Informações verificadas</h3>{['E-mail','Telefone','Identidade','Facebook'].map((text,i) => <p className="icon-line verified" key={text}><CheckCircle2 className={i===3 ? 'muted' : ''} size={17}/><b>{text}</b></p>)}<p className="documentation-note">Perfil reproduzido apenas como referência visual.</p></div></section>
      <section className="safety section-space"><h2>Dicas de segurança</h2><div className="bordered">Não faça pagamentos antes de verificar o que está sendo anunciado.</div><button className="outline full" onClick={() => undocumented('Avalie sua experiência')}><Star size={17}/> Avalie sua experiência</button><button className="action-row" onClick={() => undocumented('Denunciar anúncio')}><Flag/>Denunciar anúncio</button><small className="muted">Publicado em 13/12 às 11:54</small></section></div>
    </main>
    <footer className="site-footer">{['Ajuda','Dicas de segurança','Termos de uso','Política de privacidade','Propriedade intelectual','Mapa do site','Trabalhe conosco','Grupo OLX','ZAP imóveis','Viva Real'].map(text => <button key={text} onClick={() => undocumented(text)}>{text}</button>)}<hr/><p>Reprodução demonstrativa da referência enviada.<br/>Não é o site oficial da OLX e não oferece sua garantia.</p></footer>
    <div className="purchase-bar"><div className="desktop-price"><small>14 pro max</small><b>R$ 3.104 <span>no Pix</span></b></div><button className="primary" disabled={!ready} onClick={() => setCheckout(true)}><ShoppingCart/>Comprar</button><button className="outline" onClick={() => undocumented('Chat')}><MessageCircle/>Chat</button></div>
    {checkout && <Checkout onClose={() => setCheckout(false)} image={phone.url}/>}
    {notice && <div className="modal-backdrop" onClick={() => setNotice('')}><section className="notice-modal" role="dialog" aria-modal="true" aria-label={notice} onClick={e => e.stopPropagation()}><button className="close" aria-label="Fechar aviso" onClick={() => setNotice('')}><X/></button><h2>{notice}</h2><p>{notice.includes('copiado') || notice.includes('Código:') ? 'Demonstração independente.' : 'Esta opção aparece na referência, mas seu funcionamento não foi demonstrado. Nenhuma operação foi realizada.'}</p><button className="primary full" onClick={() => setNotice('')}>Entendi</button></section></div>}
    {gallery && <div className="gallery" role="dialog" aria-modal="true" aria-label="Galeria do produto"><button className="close" aria-label="Fechar galeria" onClick={() => setGallery(false)}><X/></button><img src={phone.url} alt="Foto ampliada do iPhone roxo"/><p>Foto 1 de 2 · A segunda foto não foi exibida no vídeo.</p></div>}
  </>;
}
