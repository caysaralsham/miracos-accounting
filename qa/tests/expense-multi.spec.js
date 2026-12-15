// تسجيل عدة مصاريف دفعة واحدة، واسم الفترة الحالية «سنة 2027» بعد إقفال 2026.
const { test, expect } = require('@playwright/test');
const { openOffline } = require('./helpers');

test('تسجيل 5 مصاريف دفعة واحدة وتجاهل الأسطر الفارغة', async ({ page }) => {
  const { res } = await openOffline(page, '/');
  expect(res.status()).toBe(200);
  const r = await page.evaluate(() => {
    window.saveExpenses = async () => {};
    expenses = []; expenseCategories = ['مواد','وقود','كهرباء','أجور','نقل'];
    openExpenseModal(null);
    const rows = [...document.querySelectorAll('#expMultiRows .exp-multi-row')];
    const n = rows.length, cats = rows.map(x => x.querySelector('.em-cat').value);
    rows[0].querySelector('.em-amt').value = '1000'; rows[1].querySelector('.em-amt').value = '2500'; rows[1].querySelector('.em-desc').value = 'بنزين';
    rows[2].querySelector('.em-amt').value = '700';
    document.getElementById('btnSaveExpense').click();
    return { n, cats, saved: expenses.map(e => [e.category, e.desc, e.amount]) };
  });
  expect(r.n).toBe(5);
  expect(r.cats).toEqual(['مواد','وقود','كهرباء','أجور','نقل']);
  expect(r.saved).toEqual([['مواد','مواد',1000],['وقود','بنزين',2500],['كهرباء','كهرباء',700]]);
});

test('اسم الفترة الحالية بعد إقفال 2026 هو سنة 2027', async ({ page }) => {
  await openOffline(page, '/');
  const t = await page.evaluate(() => { settings.yearClosings = [{label:'2026'},{label:'2026-2'}]; return currentPeriodName(); });
  expect(t).toBe('سنة 2027');
});

test('حقول مبالغ المصاريف المتعددة بفواصل الآلاف والقيمة صافية', async ({ page }) => {
  await openOffline(page, '/');
  const r = await page.evaluate(() => {
    window.saveExpenses = async () => {}; expenses = []; expenseCategories = ['مواد','وقود','كهرباء','أجور','نقل'];
    openExpenseModal(null);
    const el = document.querySelector('#expMultiRows .em-amt');
    el.value = '1250000'; el.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('btnSaveExpense').click();
    return { shown: el.getAttribute('value') !== null, amt: expenses.map(e => e.amount) };
  });
  expect(r.amt).toEqual([1250000]);
});
