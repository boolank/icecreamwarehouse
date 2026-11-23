const axios = require('axios');

async function check() {
  const baseURL = 'http://localhost:3001/api/v1';
  const loginRes = await axios.post(`${baseURL}/auth/login`, {
    username: 'admin_gudang',
    password: 'password123'
  });
  const token = loginRes.data?.data?.access_token || loginRes.data?.access_token;
  const client = axios.create({
    baseURL,
    headers: { Authorization: `Bearer ${token}` }
  });

  const stocksRes = await client.get('/inbound/stocks');
  console.log('Stocks count:', (stocksRes.data?.data || stocksRes.data).length);
  const sampleStock = (stocksRes.data?.data || stocksRes.data).slice(0, 3);
  console.log('Sample stock:', JSON.stringify(sampleStock, null, 2));

  const tempRes = await client.get('/inbound/temperature-logs');
  console.log('Temp logs count:', (tempRes.data?.data || tempRes.data).length);
  console.log('Sample temp logs:', (tempRes.data?.data || tempRes.data).slice(0, 3));
}

check().catch(console.error);
