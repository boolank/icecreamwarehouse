const xlsx = require('xlsx');

try {
  const wb = xlsx.readFile('exspend.xlsx');
  console.log('Sheets in exspend.xlsx:', wb.SheetNames);
  wb.SheetNames.forEach(sheetName => {
    console.log(`\n--- Sheet: ${sheetName} ---`);
    const data = xlsx.utils.sheet_to_json(wb.Sheets[sheetName]);
    console.log(data);
  });
} catch (err) {
  console.error(err.message);
}
