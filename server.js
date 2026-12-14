const express = require('express');
const axios = require('axios');
const cors = require('cors');
const path = require('path');
const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

const PI_API_KEY = process.env.PI_API_KEY;
const headers = { Authorization: `Key ${PI_API_KEY}` };

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});
app.get('/validation-key.txt', (req, res) => {
  res.sendFile(path.join(__dirname, 'validation-key.txt'));
});
app.post('/api/approve', async (req, res) => {
  try {
    const { paymentId } = req.body;
    await axios.post(`https://api.minepi.com/v2/payments/${paymentId}/approve`, {}, { headers });
    res.json({ success: true });
  } catch (e) {
    console.log(e.response?.data || e.message);
    res.status(500).json({ error: 'Approve gagal' });
  }
});

app.post('/api/complete', async (req, res) => {
  try {
    const { paymentId, txid } = req.body;
    await axios.post(`https://api.minepi.com/v2/payments/${paymentId}/complete`, { txid }, { headers });
    res.json({ success: true });
  } catch (e) {
    console.log(e.response?.data || e.message);
    res.status(500).json({ error: 'Complete gagal' });
  }
});

app.post('/api/incomplete', async (req, res) => {
  try {
    const payment = req.body.payment;
    if (payment && payment.transaction && payment.transaction.txid) {
      await axios.post(`https://api.minepi.com/v2/payments/${payment.identifier}/complete`, { txid: payment.transaction.txid }, { headers });
    }
    res.json({ success: true });
  } catch (e) {
    res.json({ success: true });
  }
});
// --- Marketplace: uji koneksi Supabase (Testnet saja) ---
app.get('/api/market/health', async (req, res) => {
  const host = req.headers.host || '';
  if (!host.startsWith('tap-tap-tap-test') && !host.startsWith('localhost')) {
    return res.status(404).json({ error: 'Not found' });
  }
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    return res.status(500).json({ ok: false, env: { url: !!url, key: !!key } });
  }
  try {
    const r = await axios.get(url + '/rest/v1/', {
      headers: { apikey: key },
      timeout: 10000
    });
    const tables = Object.keys(r.data.paths || {})
      .map(p => p.replace('/', ''))
      .filter(t => t && !t.startsWith('rpc/'))
      .sort();
    res.json({ ok: true, host, tableCount: tables.length, tables });
  } catch (e) {
    console.log('market health gagal:', e.response?.status, e.response?.data || e.message);
    res.status(502).json({ ok: false, status: e.response?.status || null });
  }
});
// --- Marketplace: hitungan data awal (Testnet saja) ---
app.get('/api/market/counts', async (req, res) => {
  const host = req.headers.host || '';
  if (!host.startsWith('tap-tap-tap-test') && !host.startsWith('localhost')) {
    return res.status(404).json({ error: 'Not found' });
  }
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  const hitung = async (tabel) => {
    const r = await axios.head(url + '/rest/v1/' + tabel, {
      headers: { apikey: key, Prefer: 'count=exact', Range: '0-0' },
      timeout: 10000
    });
    return Number((r.headers['content-range'] || '').split('/')[1]);
  };
  try {
    const [regions, categories, clusters] = await Promise.all([
      hitung('regions'), hitung('categories'), hitung('clusters')
    ]);
    res.json({ ok: true, regions, categories, clusters });
  } catch (e) {
    console.log('market counts gagal:', e.response?.status, e.response?.data || e.message);
    res.status(502).json({ ok: false, status: e.response?.status || null });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Server jalan di port ' + PORT));
module.exports = app;
