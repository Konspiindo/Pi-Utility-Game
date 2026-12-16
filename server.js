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
// --- Marketplace: login Pi terverifikasi (Testnet saja) ---
const crypto = require('crypto');
const sb = (method, path, body, extra) => axios({
  method,
  url: process.env.SUPABASE_URL + '/rest/v1/' + path,
  data: body,
  headers: Object.assign({
    apikey: process.env.SUPABASE_SECRET_KEY,
    'Content-Type': 'application/json'
  }, extra || {}),
  timeout: 10000
});
const pagarTestnet = (req, res) => {
  const host = req.headers.host || '';
  if (!host.startsWith('tap-tap-tap-test') && !host.startsWith('localhost')) {
    res.status(404).json({ error: 'Not found' });
    return false;
  }
  return true;
};

app.post('/api/market/auth', async (req, res) => {
  if (!pagarTestnet(req, res)) return;
  const accessToken = req.body && req.body.accessToken;
  if (!accessToken) return res.status(400).json({ ok: false, error: 'accessToken kosong' });
  try {
    const me = await axios.get('https://api.minepi.com/v2/me', {
      headers: { Authorization: 'Bearer ' + accessToken },
      timeout: 10000
    });
    const piUid = String(me.data.uid);
    const username = me.data.username;
    const now = new Date().toISOString();
    const ada = await sb('get', 'users?pi_uid=eq.' + encodeURIComponent(piUid) + '&select=*');
    let user = ada.data[0];
    if (user && user.is_blocked) return res.status(403).json({ ok: false, error: 'Akun diblokir' });
    if (user) {
      const upd = await sb('patch', 'users?id=eq.' + user.id,
        { username, last_login_at: now, updated_at: now },
        { Prefer: 'return=representation' });
      user = upd.data[0];
    } else {
      const ins = await sb('post', 'users',
        { pi_uid: piUid, username, last_login_at: now },
        { Prefer: 'return=representation' });
      user = ins.data[0];
    }
    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const expires = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
    await sb('post', 'sessions', { user_id: user.id, token_hash: tokenHash, expires_at: expires });
    res.json({ ok: true, token, user: { id: user.id, username: user.username, role: user.role } });
  } catch (e) {
    const status = e.response?.status || null;
    console.log('market auth gagal:', status, e.response?.data || e.message);
    if (status === 401) return res.status(401).json({ ok: false, error: 'Token Pi tidak sah' });
    res.status(502).json({ ok: false, status });
  }
});
// --- Marketplace: daftar toko (Testnet saja) ---
app.post('/api/market/sellers', async (req, res) => {
  if (!pagarTestnet(req, res)) return;
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return res.status(401).json({ ok: false, error: 'Belum login' });
  const shopName = String((req.body && req.body.shop_name) || '').trim();
  const description = String((req.body && req.body.description) || '').trim();
  const regionCode = String((req.body && req.body.region_code) || '').trim().toUpperCase();
  if (shopName.length < 3 || shopName.length > 60) {
    return res.status(400).json({ ok: false, error: 'Nama toko 3-60 karakter' });
  }
  if (!regionCode) return res.status(400).json({ ok: false, error: 'Wilayah wajib dipilih' });
  if (description.length > 500) {
    return res.status(400).json({ ok: false, error: 'Deskripsi maksimal 500 karakter' });
  }
  try {
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const sesi = await sb('get', 'sessions?token_hash=eq.' + tokenHash + '&select=*');
    const s = sesi.data[0];
    if (!s || new Date(s.expires_at) < new Date()) {
      return res.status(401).json({ ok: false, error: 'Sesi berakhir, login lagi' });
    }
    const usr = await sb('get', 'users?id=eq.' + s.user_id + '&select=*');
    const user = usr.data[0];
    if (!user) return res.status(401).json({ ok: false, error: 'User tidak ditemukan' });
    if (user.is_blocked) return res.status(403).json({ ok: false, error: 'Akun diblokir' });
    const lama = await sb('get', 'sellers?user_id=eq.' + user.id + '&select=*');
    if (lama.data[0]) {
      return res.status(409).json({ ok: false, error: 'Kamu sudah punya toko', seller: lama.data[0] });
    }
    const ins = await sb('post', 'sellers',
      { user_id: user.id, shop_name: shopName, description: description, region_code: regionCode },
      { Prefer: 'return=representation' });
    res.json({ ok: true, seller: ins.data[0] });
  } catch (e) {
    const status = e.response?.status || null;
    console.log('market sellers gagal:', status, e.response?.data || e.message);
    res.status(502).json({ ok: false, error: 'Gagal membuat toko', status: status });
  }
});// --- Marketplace: kategori barang ---
app.get('/api/market/categories', async (req, res) => {
  if (!jagaHostname(req, res)) return;

  try {
    // 1. Ambil data dengan filter spesifik (hanya 'goods' dan 'is_active = true')
    const r = await sb('get', 'categories?type=eq.goods&is_active=eq.true&order=sort_order.asc');
    
    // 2. Pastikan kembalian selalu berupa array (jika r.data kosong/null)
    return res.json({ 
      ok: true, 
      categories: r.data || [] 
    });

  } catch (e) {
    const status = e.response?.status || 500;
    console.error('[GET /api/market/categories] Gagal:', status, e.response?.data || e.message);
    
    // 3. Gunakan status 500 (atau teruskan status error dari DB jika valid)
    return res.status(status >= 400 && status < 600 ? status : 500).json({ 
      ok: false, 
      error: 'Gagal memuat kategori' 
    });
  }
});
// --- Marketplace: tambah produk (goods) ---
app.post('/api/market/listings', async (req, res) => {
  if (!jagaHostname(req, res)) return;
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return res.status(401).json({ ok: false, error: 'Belum login' });
  const title = String((req.body && req.body.title) || '').trim();
  const description = String((req.body && req.body.description) || '').trim();
  const categoryCode = String((req.body && req.body.category_code) || '').trim();
  const pricePi = Number(req.body && req.body.price_pi);
  const stock = Number(req.body && req.body.stock);
  if (title.length < 3 || title.length > 100) {
    return res.status(400).json({ ok: false, error: 'Nama produk 3-100 karakter' });
  }
  if (!description || description.length > 1000) {
    return res.status(400).json({ ok: false, error: 'Deskripsi wajib, maksimal 1000 karakter' });
  }
  if (!categoryCode) return res.status(400).json({ ok: false, error: 'Kategori wajib dipilih' });
  if (!isFinite(pricePi) || pricePi <= 0) {
    return res.status(400).json({ ok: false, error: 'Harga Pi harus lebih dari 0' });
  }
  if (!Number.isInteger(stock) || stock < 0) {
    return res.status(400).json({ ok: false, error: 'Stok harus bilangan bulat 0 atau lebih' });
  }
  try {
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const ses = await sb('get', 'sessions?token_hash=eq.' + tokenHash + '&select=*');
    const s = ses.data[0];
    if (!s || new Date(s.expires_at) < new Date()) {
      return res.status(401).json({ ok: false, error: 'Sesi berakhir, login lagi' });
    }
    const usr = await sb('get', 'users?id=eq.' + s.user_id + '&select=*');
    const user = usr.data[0];
    if (!user) return res.status(404).json({ ok: false, error: 'User tidak ditemukan' });
    if (user.is_blocked) return res.status(403).json({ ok: false, error: 'Akun diblokir' });
    const sel = await sb('get', 'sellers?user_id=eq.' + user.id + '&select=*');
    const seller = sel.data[0];
    if (!seller) return res.status(403).json({ ok: false, error: 'Kamu belum punya toko' });
    if (seller.status !== 'active') {
      return res.status(403).json({ ok: false, error: 'Tokomu belum aktif, status: ' + seller.status });
    }
    const cat = await sb('get', 'categories?code=eq.' + encodeURIComponent(categoryCode) + '&type=eq.goods&is_active=eq.true&select=id,code,name');
    const category = cat.data[0];
    if (!category) return res.status(400).json({ ok: false, error: 'Kategori tidak ditemukan' });
    const ins = await sb('post', 'listings',
      { seller_id: seller.id, category_id: category.id, type: 'goods', title: title, description: description, price_pi: pricePi, stock: stock },
      { Prefer: 'return=representation' });
    res.json({ ok: true, listing: ins.data[0] });
  } catch (e) {
    const status = e.response?.status || null;
    console.log('market listings gagal:', status, e.response?.data || e.message);
    res.status(502).json({ ok: false, error: 'Gagal menambah produk', status: status });
  }
});// --- Marketplace: kategori barang ---
app.get('/api/market/categories', async (req, res) => {
  if (!jagaHostname(req, res)) return;
  try {
    const r = await sb('get', 'categories?type=eq.goods&is_active=eq.true&order=sort_order.asc&select=id,code,name');
    res.json({ ok: true, categories: r.data });
  } catch (e) {
    const status = e.response?.status || null;
    console.log('market categories gagal:', status, e.response?.data || e.message);
    res.status(502).json({ ok: false, error: 'Gagal memuat kategori', status: status });
  }
});

// --- Marketplace: tambah produk (goods) ---
app.post('/api/market/listings', async (req, res) => {
  if (!jagaHostname(req, res)) return;
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return res.status(401).json({ ok: false, error: 'Belum login' });
  const title = String((req.body && req.body.title) || '').trim();
  const description = String((req.body && req.body.description) || '').trim();
  const categoryCode = String((req.body && req.body.category_code) || '').trim();
  const pricePi = Number(req.body && req.body.price_pi);
  const stock = Number(req.body && req.body.stock);
  if (title.length < 3 || title.length > 100) {
    return res.status(400).json({ ok: false, error: 'Nama produk 3-100 karakter' });
  }
  if (!description || description.length > 1000) {
    return res.status(400).json({ ok: false, error: 'Deskripsi wajib, maksimal 1000 karakter' });
  }
  if (!categoryCode) return res.status(400).json({ ok: false, error: 'Kategori wajib dipilih' });
  if (!isFinite(pricePi) || pricePi <= 0) {
    return res.status(400).json({ ok: false, error: 'Harga Pi harus lebih dari 0' });
  }
  if (!Number.isInteger(stock) || stock < 0) {
    return res.status(400).json({ ok: false, error: 'Stok harus bilangan bulat 0 atau lebih' });
  }
  try {
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const ses = await sb('get', 'sessions?token_hash=eq.' + tokenHash + '&select=*');
    const s = ses.data[0];
    if (!s || new Date(s.expires_at) < new Date()) {
      return res.status(401).json({ ok: false, error: 'Sesi berakhir, login lagi' });
    }
    const usr = await sb('get', 'users?id=eq.' + s.user_id + '&select=*');
    const user = usr.data[0];
    if (!user) return res.status(404).json({ ok: false, error: 'User tidak ditemukan' });
    if (user.is_blocked) return res.status(403).json({ ok: false, error: 'Akun diblokir' });
    const sel = await sb('get', 'sellers?user_id=eq.' + user.id + '&select=*');
    const seller = sel.data[0];
    if (!seller) return res.status(403).json({ ok: false, error: 'Kamu belum punya toko' });
    if (seller.status !== 'active') {
      return res.status(403).json({ ok: false, error: 'Tokomu belum aktif, status: ' + seller.status });
    }
    const cat = await sb('get', 'categories?code=eq.' + encodeURIComponent(categoryCode) + '&type=eq.goods&is_active=eq.true&select=id,code,name');
    const category = cat.data[0];
    if (!category) return res.status(400).json({ ok: false, error: 'Kategori tidak ditemukan' });
    const ins = await sb('post', 'listings',
      { seller_id: seller.id, category_id: category.id, type: 'goods', title: title, description: description, price_pi: pricePi, stock: stock },
      { Prefer: 'return=representation' });
    res.json({ ok: true, listing: ins.data[0] });
  } catch (e) {
    const status = e.response?.status || null;
    console.log('market listings gagal:', status, e.response?.data || e.message);
    res.status(502).json({ ok: false, error: 'Gagal menambah produk', status: status });
  }
});
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Server jalan di port ' + PORT));
module.exports = app;
