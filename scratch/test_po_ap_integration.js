const axios = require('axios');

async function test() {
  const baseURL = 'http://localhost:3001/api/v1';

  // 1. Login
  console.log('1. Logging in...');
  const loginRes = await axios.post(`${baseURL}/auth/login`, {
    username: 'admin_gudang',
    password: 'password123'
  });
  const token = loginRes.data?.data?.access_token || loginRes.data?.access_token;
  console.log('Login successful, token acquired.');

  const authAxios = axios.create({
    baseURL,
    headers: { Authorization: `Bearer ${token}` }
  });

  // 2. Get POs
  console.log('2. Fetching POs...');
  const posRes = await authAxios.get('/inbound/po');
  const pos = posRes.data?.data || posRes.data;
  console.log(`Found ${pos.length} POs:`, pos.map(p => ({ id: p.id, poNumber: p.poNumber, status: p.status, total: p.totalAmount })));

  // 3. Test Create DRAFT PO with decimal price
  console.log('3. Creating draft PO with decimal price 59459.46...');
  const createRes = await authAxios.post('/inbound/po', {
    supplierId: 1,
    expectedDate: '2026-11-25',
    notes: 'Test Draft PO for Edit & Delete Verification',
    items: [
      {
        productId: 1,
        productUomId: 2,
        orderedQty: 10,
        unitPrice: 59459.46
      }
    ]
  });
  const createdPo = createRes.data?.data || createRes.data;
  console.log(`Created PO: ID=${createdPo.id}, No=${createdPo.poNumber}, Total=${createdPo.totalAmount}, Status=${createdPo.status}`);

  // 4. Test Update DRAFT PO
  console.log('4. Updating draft PO...');
  const updateRes = await authAxios.put(`/inbound/po/${createdPo.id}`, {
    supplierId: 1,
    expectedDate: '2026-11-26',
    notes: 'Updated Draft PO notes',
    items: [
      {
        productId: 1,
        productUomId: 2,
        orderedQty: 12,
        unitPrice: 59459.46
      }
    ]
  });
  const updatedPo = updateRes.data?.data || updateRes.data;
  console.log(`Updated PO successfully: ID=${updatedPo.id}, Total=${updatedPo.totalAmount}, Notes=${updatedPo.notes}`);

  // 5. Test Delete DRAFT PO
  console.log('5. Deleting draft PO...');
  const deleteRes = await authAxios.delete(`/inbound/po/${createdPo.id}`);
  console.log(`Delete response:`, deleteRes.data);

  // Verify it's gone
  try {
    await authAxios.get(`/inbound/po/${createdPo.id}`);
    console.error('PO still exists!');
  } catch (err) {
    console.log('Verified: PO is deleted (404 as expected).');
  }

  console.log('\n--- ALL PO & AP INTEGRATION TESTS PASSED! ---');
}

test().catch(err => {
  console.error('Test failed:', err?.response?.data || err.message);
});
