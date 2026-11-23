const { Client } = require('pg');
const c = new Client({ connectionString: 'postgresql://wms_user:SuperS3cr3tPass!@localhost:5432/icecream_wms_db' });

async function run() {
  try {
    await c.connect();
    await c.query('BEGIN');
    console.log('--- 1. Link account_id in expense_categories ---');
    await c.query(`
      UPDATE expense_categories ec
      SET account_id = coa.id
      FROM chart_of_accounts coa
      WHERE ec.account_code = coa.account_code AND ec.account_id IS NULL;
    `);

    console.log('--- 2. Add New Asset COAs if not exist ---');
    const newCoas = [
      { code: '1-20300', name: 'Kendaraan & Armada Truk Pendingin', type: 'ASSET', normal: 'DEBIT', parent_id: 8 },
      { code: '1-20310', name: 'Akumulasi Penyusutan Kendaraan', type: 'ASSET', normal: 'CREDIT', parent_id: 8 },
      { code: '1-20400', name: 'Peralatan Gudang & Pallet Racking', type: 'ASSET', normal: 'DEBIT', parent_id: 8 },
      { code: '1-20500', name: 'Peralatan Kantor, Komputer & IT WMS', type: 'ASSET', normal: 'DEBIT', parent_id: 8 },
      { code: '1-20600', name: 'Aset Tak Berwujud & Lisensi Sistem', type: 'ASSET', normal: 'DEBIT', parent_id: 8 }
    ];

    for (const n of newCoas) {
      const exists = await c.query('SELECT id FROM chart_of_accounts WHERE account_code = $1', [n.code]);
      if (exists.rows.length === 0) {
        await c.query(`
          INSERT INTO chart_of_accounts (account_code, account_name, account_type, normal_balance, parent_id, is_active, created_at, updated_at)
          VALUES ($1, $2, $3, $4, $5, true, NOW(), NOW())
        `, [n.code, n.name, n.type, n.normal, n.parent_id]);
        console.log(`Added COA ${n.code} - ${n.name}`);
      } else {
        console.log(`COA ${n.code} already exists.`);
      }
    }

    console.log('--- 3. Add New Asset Expense Categories ---');
    const newCats = [
      {
        code: 'EXP-AST-TRK',
        name: 'Pembelian Armada Truk Reefer / Mobil Pendingin',
        category_group: 'LOGISTICS_FLEET',
        account_code: '1-20300',
        description: 'Kapitalisasi pengadaan armada truk berpendingin (Aset Tetap)'
      },
      {
        code: 'EXP-AST-GUDANG',
        name: 'Pembelian Peralatan Gudang / Forklift / Racking',
        category_group: 'MAINTENANCE',
        account_code: '1-20400',
        description: 'Kapitalisasi pengadaan forklift, stacker, dan rak cold storage (Aset Tetap)'
      },
      {
        code: 'EXP-AST-IT',
        name: 'Pembelian Komputer, Laptop & Scanner PDA Gudang',
        category_group: 'GENERAL',
        account_code: '1-20500',
        description: 'Kapitalisasi pengadaan perangkat keras IT & operasional sistem (Aset Tetap)'
      }
    ];

    for (const cat of newCats) {
      const coaRes = await c.query('SELECT id FROM chart_of_accounts WHERE account_code = $1', [cat.account_code]);
      const coaId = coaRes.rows[0]?.id;
      const exists = await c.query('SELECT id FROM expense_categories WHERE code = $1', [cat.code]);
      if (exists.rows.length === 0 && coaId) {
        await c.query(`
          INSERT INTO expense_categories (code, name, category_group, account_id, account_code, is_active, description, created_at, updated_at)
          VALUES ($1, $2, $3, $4, $5, true, $6, NOW(), NOW())
        `, [cat.code, cat.name, cat.category_group, coaId, cat.account_code, cat.description]);
        console.log(`Added Expense Category ${cat.code} - ${cat.name}`);
      }
    }

    console.log('--- 4. Reclassify BKK-202611-0005 (Reefer Container 20 Feet) ---');
    // Find ID of EXP-AST-CONT
    const catCont = await c.query("SELECT id FROM expense_categories WHERE code = 'EXP-AST-CONT'");
    const catContId = catCont.rows[0]?.id;
    // Find COA ID of 1-20100
    const coaAsset = await c.query("SELECT id FROM chart_of_accounts WHERE account_code = '1-20100'");
    const coaAssetId = coaAsset.rows[0]?.id;

    if (catContId && coaAssetId) {
      await c.query(`
        UPDATE operational_expenses
        SET category_id = $1
        WHERE expense_number = 'BKK-202611-0005';
      `, [catContId]);

      // Update journal line debit in JV-202611-0007 (JE id: 10)
      await c.query(`
        UPDATE journal_lines
        SET account_id = $1
        WHERE journal_id = 10 AND debit_amount > 0;
      `, [coaAssetId]);
      
      await c.query(`
        UPDATE journal_entries
        SET description = 'Pengeluaran Pembelian Aset Tetap: Container Reefer 20 Feet kpd Daeng Arkam Isnaeni'
        WHERE id = 10;
      `);
      console.log('BKK-202611-0005 reclassified to Aset Tetap 1-20100.');
    }

    console.log('--- 5. Reclassify BKK-202611-0006 (75 Glass Sliding Freezers) ---');
    const catFrz = await c.query("SELECT id FROM expense_categories WHERE code = 'EXP-AST-FRZ-SLD'");
    const catFrzId = catFrz.rows[0]?.id;

    if (catFrzId && coaAssetId) {
      await c.query(`
        UPDATE operational_expenses
        SET category_id = $1
        WHERE expense_number = 'BKK-202611-0006';
      `, [catFrzId]);

      // Update journal line debit in JV-202611-0008 (JE id: 11)
      await c.query(`
        UPDATE journal_lines
        SET account_id = $1
        WHERE journal_id = 11 AND debit_amount > 0;
      `, [coaAssetId]);

      await c.query(`
        UPDATE journal_entries
        SET description = 'Pengeluaran Pembelian Aset Tetap: 75 Unit Glass Sliding Freezer Toko kpd JOYDEY'
        WHERE id = 11;
      `);
      console.log('BKK-202611-0006 reclassified to Aset Tetap 1-20100.');
    }

    await c.query('COMMIT');
    console.log('--- ALL CHANGES COMMITTED SUCCESSFULLY ---');

    console.log('\n=== VERIFICATION: NEW TRIAL BALANCE ===');
    const tb = await c.query(`
      SELECT 
        coa.account_code, 
        coa.account_name, 
        coa.account_type,
        coa.normal_balance,
        SUM(jl.debit_amount) as total_debit,
        SUM(jl.credit_amount) as total_credit,
        CASE 
          WHEN coa.normal_balance = 'DEBIT' THEN SUM(jl.debit_amount) - SUM(jl.credit_amount)
          ELSE SUM(jl.credit_amount) - SUM(jl.debit_amount)
        END as ending_balance
      FROM chart_of_accounts coa
      LEFT JOIN journal_lines jl ON coa.id = jl.account_id
      GROUP BY coa.id, coa.account_code, coa.account_name, coa.account_type, coa.normal_balance
      HAVING SUM(jl.debit_amount) > 0 OR SUM(jl.credit_amount) > 0
      ORDER BY coa.account_code;
    `);
    console.table(tb.rows);

  } catch (e) {
    await c.query('ROLLBACK');
    console.error('Error during reclassification:', e);
  } finally {
    await c.end();
  }
}

run();
