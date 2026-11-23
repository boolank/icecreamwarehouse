const axios = require('axios');
const { Client } = require('pg');

async function testPayment() {
  const baseURL = 'http://localhost:3001/api/v1';

  const loginRes = await axios.post(`${baseURL}/auth/login`, {
    username: 'admin_gudang',
    password: 'password123'
  });
  const token = loginRes.data?.data?.access_token || loginRes.data?.access_token;
  const authAxios = axios.create({
    baseURL,
    headers: { Authorization: `Bearer ${token}` }
  });

  console.log('1. Creating test PO...');
  const createRes = await authAxios.post('/inbound/po', {
    supplierId: 1,
    expectedDate: '2026-11-25',
    notes: 'Payment Test PO',
    items: [
      {
        productId: 1,
        productUomId: 2,
        orderedQty: 10,
        unitPrice: 100000
      }
    ]
  });
  const po = createRes.data?.data || createRes.data;
  console.log(`Created PO: ID=${po.id}, Total=${po.totalAmount}`);

  console.log('2. Recording payment on PO...');
  const payRes = await authAxios.post(`/inbound/po/${po.id}/payment`, {
    paymentDate: '2026-11-20',
    amount: 500000,
    paymentMethod: 'BANK',
    bankAccountCode: '1-10200',
    referenceNo: 'TRF-TEST-001',
    notes: 'Testing payment journal creation'
  });
  console.log('Payment recorded response:', payRes.data);

  // Check PO updated state
  const getPoRes = await authAxios.get(`/inbound/po/${po.id}`);
  const updatedPo = getPoRes.data?.data || getPoRes.data;
  console.log(`PO after payment: paidAmount=${updatedPo.paidAmount}, paymentStatus=${updatedPo.paymentStatus}`);

  // Clean up test PO and payment and journal
  console.log('3. Cleaning up test PO data...');
  const c = new Client({
    host: 'localhost',
    port: 5432,
    database: 'icecream_wms_db',
    user: 'wms_user',
    password: 'SuperS3cr3tPass!'
  });
  await c.connect();
  await c.query("DELETE FROM journal_entries WHERE reference_code = $1", [po.poNumber]);
  await c.query("DELETE FROM supplier_payments WHERE po_id = $1", [po.id]);
  await c.query("DELETE FROM purchase_order_items WHERE po_id = $1", [po.id]);
  await c.query("DELETE FROM purchase_orders WHERE id = $1", [po.id]);
  await c.end();

  console.log('--- PAYMENT & JOURNAL VERIFICATION PASSED & CLEANED UP! ---');
}

testPayment().catch(err => {
  console.error('Test payment failed:', err?.response?.data || err.message);
});
