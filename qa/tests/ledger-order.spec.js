const { test, expect } = require('@playwright/test');
const { openOffline } = require('./helpers');
test('سجل الدخل والمصروف من الأحدث للأقدم ورقم N° متسلسل', async ({ page }) => {
  const { res } = await openOffline(page, '/'); expect(res.status()).toBe(200);
  await page.evaluate(() => { window.saveExpenses = async () => {}; });
  const out = await page.evaluate(() => {
    document.getElementById('loginScreen').style.display = 'none';
    expenses = [{id:'e1',date:'2026-01-05',amount:1,desc:'أ'},{id:'e2',date:'2026-03-01',amount:2,desc:'ب'},{id:'e3',date:'2026-02-10',amount:3,desc:'ج'}];
    document.getElementById('btnPrintExpenseLedger').click();
    return [...document.querySelectorAll('#ledgerPrintArea tbody tr')].map(tr => [...tr.children].slice(0,5).map(c => c.textContent.trim()).join('|'));
  });
  expect(out.map(x => x.split('|')[0])).toEqual(['1','2','3']);
  expect(out[0]).toContain('2026-03-01'); expect(out[2]).toContain('2026-01-05');
});
