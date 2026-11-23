const axios = require('axios');

async function testApi() {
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

  const [bs, po, so, stocks, temp] = await Promise.all([
    client.get('/reports/balance-sheet'),
    client.get('/inbound/po'),
    client.get('/outbound/so'),
    client.get('/inbound/stocks'),
    client.get('/inbound/temperature-logs')
  ]);

  console.log('Balance sheet total assets:', bs.data?.data?.assets?.total || bs.data?.assets?.total);
  console.log('PO count:', (po.data?.data || po.data).length);
  console.log('SO count:', (so.data?.data || so.data).length);
  console.log('Stocks count:', (stocks.data?.data || stocks.data).length);
  console.log('Temp logs count:', (temp.data?.data || temp.data).length);
}

testApi().catch(console.error);
