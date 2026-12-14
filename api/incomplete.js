module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const payment = body.payment;
    if (payment && payment.transaction && payment.transaction.txid) {
      await fetch(`https://api.minepi.com/v2/payments/${payment.identifier}/complete`, {
        method: 'POST',
        headers: { Authorization: `Key ${process.env.PI_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ txid: payment.transaction.txid })
      });
    }
    res.json({ success: true });
  } catch (e) {
    res.json({ success: true });
  }
};
