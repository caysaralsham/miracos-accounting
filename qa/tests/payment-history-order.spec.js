// سجل الدفعات: الزبون، المبلغ، التفاصيل، التاريخ، الوقت، المستند، طريقة الدفع، حذف. والطباعة: الزبون، المبلغ، التفاصيل، التاريخ.
const { test, expect } = require('@playwright/test');
const { openOffline } = require('./helpers');

test('ترتيب أعمدة سجل الدفعات بالشاشة والطباعة', async ({ page }) => {
  await openOffline(page, '/');
  const r = await page.evaluate(() => {
    paymentHistory = [{ id: 'h1', date: '2026-12-01', customerName: 'ابراهيم', details: 'حوض رخام كبير جداً '.repeat(8), amount: 300000, docType: 'وصل', docNo: '046', method: 'نقداً', loggedAt: Date.now() }];
    renderPaymentHistoryTable();
    const heads = [...document.querySelectorAll('#paymentHistoryTableWrap thead th')].map(t => t.textContent.trim());
    const dw = document.querySelector('#paymentHistoryTableWrap .details-wrap'), oneLine = getComputedStyle(dw).whiteSpace;
    document.getElementById('btnPrintPaymentHistory').click();
    const ph = [...document.querySelectorAll('#ledgerPrintArea thead tr:not(.print-head-row) th')].map(t => t.textContent.trim());
    const cells = [...document.querySelectorAll('#ledgerPrintArea tbody tr:first-child td')].map(t => t.textContent.trim());
    return { heads, oneLine, ph, cells };
  });
  expect(r.heads.slice(0, 5)).toEqual(['المبلغ', 'الزبون', 'تفاصيل', 'التاريخ', 'الوقت']);
  expect(r.heads.slice(5)).toEqual(['المستند', 'طريقة الدفع', '']);
  expect(r.oneLine).toBe('nowrap');
  expect(r.ph).toEqual(['N°', 'المبلغ', 'الزبون', 'التفاصيل', 'التاريخ']);
  expect(r.cells[2]).toBe('ابراهيم'); expect(r.cells[1]).toContain('300'); expect(r.cells[4]).toBe('2026-12-01');
});

test('ترتيب أعمدة المصروف بالشاشة والطباعة', async ({ page }) => {
  await openOffline(page, '/');
  const r = await page.evaluate(() => {
    expenses = [{ id: 'e1', date: '2026-12-15', desc: 'شراء مواد', category: 'مواد', amount: 5000 }];
    renderExpensesTable();
    const heads = [...document.querySelectorAll('#expensesTableWrap thead th')].map(t => t.textContent.trim());
    const cells = [...document.querySelectorAll('#expensesTableWrap tbody tr:first-child td')].slice(0, 4).map(t => t.textContent.trim());
    document.getElementById('btnPrintExpenseLedger').click();
    const ph = [...document.querySelectorAll('#ledgerPrintArea thead tr:not(.print-head-row) th')].map(t => t.textContent.trim());
    const pc = [...document.querySelectorAll('#ledgerPrintArea tbody tr:first-child td')].map(t => t.textContent.trim());
    return { heads, cells, ph, pc };
  });
  expect(r.heads.slice(0, 4)).toEqual(['المبلغ', 'البيان', 'الفئة', 'التاريخ']);
  expect(r.cells[1]).toBe('شراء مواد'); expect(r.cells[3]).toBe('2026-12-15');
  expect(r.ph).toEqual(['N°', 'المبلغ', 'البيان', 'الفئة', 'التاريخ']);
  expect(r.pc[2]).toBe('شراء مواد'); expect(r.pc[3]).toBe('مواد'); expect(r.pc[4]).toBe('2026-12-15');
});
