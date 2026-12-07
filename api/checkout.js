// Abre o pagamento da assinatura Premium. O provedor é ligado na próxima etapa;
// até lá o app mostra "A assinatura abre em breve".
export default async function handler(req, res) {
  return res.status(501).json({ error: 'billing_not_ready' });
}
