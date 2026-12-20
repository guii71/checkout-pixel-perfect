import { useState } from 'react';

export function useProductActions(productId: string | null, slug: string) {
  const [favorite, setFavorite] = useState(false);
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(false);

  const url = () => `${location.origin}/produto/${slug}`;

  async function share() {
    const data = { title: document.title, url: url() };
    if (navigator.share) {
      try { await navigator.share(data); return; } catch { /* usuário cancelou */ }
    }
    try {
      await navigator.clipboard.writeText(url());
      setNotice('Link do produto copiado');
    } catch {
      setNotice(`Compartilhar — cópia indisponível. Link: ${url()}`);
    }
  }

  async function copyCoupon(code: string | null) {
    if (!code) { setNotice('Este anúncio não possui cupom'); return; }
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setNotice(`Cupom ${code} copiado`);
    } catch {
      setNotice(`Copiar cupom — código: ${code}`);
    }
  }

  return {
    favorite,
    toggleFavorite: () => setFavorite((v) => !v),
    notice,
    setNotice,
    copied,
    share,
    copyCoupon,
  };
}
