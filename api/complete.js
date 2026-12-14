module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { paymentId, txid } = body;
    if (!paymentId || !txid) return res.status(400).json({ error: 'paymentId/txid kosong' });
    const r = await fetch(`https://api.minepi.com/v2/payments/${paymentId}/complete`, {
      method: 'POST',
      headers: { Authorization: `Key ${process.env.PI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ txid })
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return res.status(r.status).json({ error: 'Complete gagal', detail: data });
    res.json({ success: true, data });
  } catch (e) {
    res.status(500).json({ error: 'Complete gagal', detail: e.message });
  }
};
