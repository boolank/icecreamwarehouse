const { Client } = require('pg');

const client = new Client({
  connectionString: 'postgresql://wms_user:SuperS3cr3tPass!@localhost:5432/icecream_wms_db'
});

async function run() {
  await client.connect();
  const pos = await client.query(`
    SELECT po.id, po.po_number, po.status, po.total_amount, po.paid_amount,
           COALESCE(SUM(poi.total_price), 0) as dpp
    FROM purchase_orders po
    LEFT JOIN purchase_order_items poi ON poi.po_id = po.id
    GROUP BY po.id, po.po_number, po.status, po.total_amount, po.paid_amount
    ORDER BY po.id ASC
  `);
  console.log('Existing POs:');
  for (const r of pos.rows) {
    const dpp = Number(r.dpp);
    const expectedWithTax = dpp + Math.round(dpp * 0.11);
    console.log(`PO: ${r.po_number} | Status: ${r.status} | Total Amount: ${r.total_amount} | DPP: ${dpp} | Expected Total: ${expectedWithTax}`);
    if (dpp > 0 && Math.abs(Number(r.total_amount) - dpp) < 1) {
      console.log(`Updating ${r.po_number} to include PPN 11%: ${expectedWithTax}`);
      await client.query(`UPDATE purchase_orders SET total_amount = $1 WHERE id = $2`, [expectedWithTax, r.id]);
    }
  }
  await client.end();
}

run().catch(console.error);
