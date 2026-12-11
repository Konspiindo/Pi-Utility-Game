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

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Server jalan di port ' + PORT));
module.exports = app;
