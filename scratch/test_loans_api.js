const axios = require('axios');

async function testLoans() {
  try {
    // 1. Login
    const loginRes = await axios.post('http://localhost:3001/api/v1/auth/login', {
      username: 'admin_gudang',
      password: 'password123',
    });
    const token = loginRes.data?.data?.access_token || loginRes.data?.access_token;
    console.log("Logged in successfully! Token received.");

    // 2. GET loans
    const getRes = await axios.get('http://localhost:3001/api/v1/accounting/loans', {
      headers: { Authorization: `Bearer ${token}` }
    });
    console.log("Current loans in DB:", getRes.data?.data?.length);

    // 3. Test Create Loan
    const newLoan = {
      loanCode: "LOAN-TEST-" + Date.now().toString().slice(-4),
      facilityName: "Pinjaman Modal Kerja Test",
      creditorName: "Investor Pihak Ke-3",
      loanType: "PINJAMAN_PIHAK_KETIGA",
      principalAmount: 400000000,
      interestRatePct: 0,
      tenorMonths: 24,
      disbursementDate: "2026-10-01",
      liabilityAccount: "2-10100",
      disbursementAccount: "1-10100",
    };

    const createRes = await axios.post('http://localhost:3001/api/v1/accounting/loans', newLoan, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const created = createRes.data?.data || createRes.data;
    console.log("Created Loan ID:", created.id, "Facility:", created.facilityName, "Principal:", created.principalAmount);

    // 4. Verify in Trial Balance & Balance Sheet
    const tbRes = await axios.get('http://localhost:3001/api/v1/accounting/reports/trial-balance', {
      headers: { Authorization: `Bearer ${token}` }
    });
    const tbData = tbRes.data?.data || tbRes.data;
    console.log("Trial Balance Rows after loan:");
    console.log(tbData?.rows?.filter(r => r.accountCode === '1-10100' || r.accountCode === '2-10100'));

    // Verify Balance Sheet
    const bsRes = await axios.get('http://localhost:3001/api/v1/accounting/reports/balance-sheet', {
      headers: { Authorization: `Bearer ${token}` }
    });
    const bsData = bsRes.data?.data || bsRes.data;
    console.log("Balance Sheet Balanced:", bsData?.isBalanced, "Assets:", bsData?.assets?.total, "Liabilities:", bsData?.liabilities?.total);

    // 5. Clean up test loan so database is left clean
    await axios.delete(`http://localhost:3001/api/v1/accounting/loans/${created.id}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    console.log("Cleaned up test loan. DB is back to original clean state!");

    // Verify Trial Balance is 0 again
    const finalTb = await axios.get('http://localhost:3001/api/v1/accounting/reports/trial-balance', {
      headers: { Authorization: `Bearer ${token}` }
    });
    const finalData = finalTb.data?.data || finalTb.data;
    console.log("Final Kas & Pinjaman balance:", finalData?.rows?.filter(r => r.accountCode === '1-10100' || r.accountCode === '2-10100'));

  } catch (err) {
    console.error("API Test Error:", err.response?.data || err.message);
  }
}

testLoans();
