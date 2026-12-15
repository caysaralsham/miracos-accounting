// الوصل المعلَّم «جاهزة للاستلام» بيظهر بلوحة التحكم حتى لو ما إلو طلبية بالمعمل.
const { test, expect } = require('@playwright/test');
const { openOffline } = require('./helpers');

test('الوصل الجاهز للاستلام يظهر بلوحة التحكم ويختفي بعد التسليم', async ({ page }) => {
  const { res } = await openOffline(page, '/');
  expect(res.status()).toBe(200);
  const r = await page.evaluate(() => {
    receipts = [
      { id: 'a', no: '046', name: 'ابراهيم', date: '2026-09-21', total: 530000, remaining: 230000, ready: true, readyDate: '2026-12-15', payments: [] },
      { id: 'b', no: '047', name: 'زبون ب', date: '2026-09-22', total: 100, remaining: 0, ready: false, payments: [] },
      { id: 'c', no: '048', name: 'زبون ج', date: '2026-09-22', total: 100, remaining: 0, ready: true, delivered: true, payments: [] },
    ];
    invoices = []; renderDashboard();
    const shown = !document.getElementById('readyPanel').hidden, txt = document.getElementById('readyList').textContent;
    window.__cell = document.getElementById('readyList').textContent;
    receipts[0].delivered = true; renderDashboard();
    return { shown, txt, count: document.getElementById('readyCount').textContent, cell: window.__cell, hiddenAfter: document.getElementById('readyPanel').hidden };
  });
  expect(r.shown).toBe(true);
  expect(r.cell).toContain('أيام التأخر');
  expect(r.txt).toContain('ابراهيم');
  expect(r.txt).not.toContain('زبون ب');
  expect(r.txt).not.toContain('زبون ج');
  expect(r.hiddenAfter).toBe(true);
});
