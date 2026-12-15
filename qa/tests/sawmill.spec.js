// قسم المنشرة: تحليل رسالة بعدة بنود، حفظ مستقل عن دخل ومصاريف المعرض.
const { test, expect } = require('@playwright/test');
const { openOffline } = require('./helpers');

test('تحليل بنود متعددة برسالة واحدة', async ({ page }) => {
  await openOffline(page, '/');
  const r = await page.evaluate(() => parseSawmillText('200000 مصروف رخام\n10,000 دخل بقايا\n٣٥٠٠٠ مصروف وقود؛ كلام بلا رقم\nمصروف\n1.250.000 نقل\n500 ماء').map(p => [p.type, p.amount, p.desc, p.ok]));
  expect(r).toEqual([
    ['out', 200000, 'رخام', true], ['in', 10000, 'بقايا', true], ['out', 35000, 'وقود', true],
    [null, 0, 'كلام بلا رقم', false], ['out', 1250000, 'نقل', true], ['out', 500, 'ماء', true],
  ]);
});

test('الحفظ بالمنشرة لا يمس دخل ولا مصاريف المعرض', async ({ page }) => {
  await openOffline(page, '/');
  const r = await page.evaluate(async () => {
    window.saveSettings = async () => {}; window.confirm = () => true;
    settings = { ...settings, sawmill: [] }; expenses = []; receipts = []; invoices = [];
    document.querySelector('.nav-item[data-view="sawmill"]').click();
    document.getElementById('swText').value = '200000 مصروف رخام\n10000 دخل بقايا';
    document.getElementById('swParse').click();
    const prevRows = document.querySelectorAll('#swPreview tbody tr').length;
    document.getElementById('swSaveAll').click();
    await new Promise(r => setTimeout(r, 200));
    return { prevRows, saved: settings.sawmill.map(x => [x.type, x.amount, x.desc]), exp: expenses.length, income: totalPaidAll(null, ''),
      inTxt: document.getElementById('swInTable').textContent, net: document.getElementById('swNet').textContent, active: document.getElementById('view-sawmill').classList.contains('active') };
  });
  expect(r.prevRows).toBe(2);
  expect(r.saved).toEqual([['out', 200000, 'رخام'], ['in', 10000, 'بقايا']]);
  expect(r.exp).toBe(0); expect(r.income).toBe(0);
  expect(r.inTxt).toContain('10,000');
  expect(r.net).toContain('190,000');
  expect(r.active).toBe(true);
});
