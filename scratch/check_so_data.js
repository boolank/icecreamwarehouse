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

  const soRes = await client.get('/outbound/so');
  const soList = soRes.data?.data || soRes.data;
  console.log('SO count:', soList.length);
  console.log('Sample SO:', soList.slice(0, 2));
}

check().catch(console.error);
