const axios = require('axios');

async function reset() {
  try {
    const loginRes = await axios.post('http://localhost:3001/api/v1/auth/login', {
      username: 'admin_gudang',
      password: 'password123',
    });
    const token = loginRes.data?.data?.access_token || loginRes.data?.access_token;
    const res = await axios.delete('http://localhost:3001/api/v1/accounting/loans', {
      headers: { Authorization: `Bearer ${token}` }
    });
    console.log("Success:", res.data);
  } catch (err) {
    console.error("Error details:", JSON.stringify(err.response?.data, null, 2));
  }
}

reset();
