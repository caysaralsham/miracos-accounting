// سجل العمليات على الوصولات: الحذف والاسترجاع والتعديل تُسجَّل مع الوقت والجهاز، وسلة المهملات 90 يوماً.
const { test, expect } = require('@playwright/test');
const { openOffline } = require('./helpers');

test.beforeEach(async ({ page }) => {
  const { res } = await openOffline(page, '/');
  expect(res.status()).toBe(200);
  await page.evaluate(() => {
    window.saveSettings = async () => {}; window.saveReceipts = async () => {}; window.saveDeletedReceipts = async () => {};
    window.savePaymentHistory = async () => {}; window.confirm = () => true;
    settings = { ...settings, auditLog: [] };
    receipts = [
      { id: 'rA', no: '046', name: 'ابراهيم', date: '2026-09-21', total: 530000, remaining: 230000, payments: [{ id: 'p1', date: '2026-10-14', amount: 300000 }] },
      { id: 'rB', no: '047', name: 'زبون ب', date: '2026-09-22', total: 100000, remaining: 0, payments: [{ id: 'p2', date: '2026-09-22', amount: 100000 }] },
    ];
    invoices = []; deletedReceipts = []; deletedInvoices = []; paymentHistory = [];
  });
});

test('حذف واسترجاع الوصل يُسجَّلان بالسجل مع الجهاز والوقت', async ({ page }) => {
  const r = await page.evaluate(async () => {
    await deleteReceipt('rA');
    await restoreReceiptFromTrash('rA');
    const log = settings.auditLog.map(x => [x.a, x.no, x.name, x.total, !!x.t, !!x.dev]);
    renderAudit();
    return { log, rows: document.querySelectorAll('#auditWrap tbody tr').length, count: document.getElementById('auditCount').textContent };
  });
  expect(r.log).toEqual([['استرجاع وصل', '046', 'ابراهيم', 530000, true, true], ['حذف وصل', '046', 'ابراهيم', 530000, true, true]]);
  expect(r.rows).toBe(2);
  expect(r.count).toBe('2');
});

test('المسح النهائي من السلة يُسجَّل', async ({ page }) => {
  const r = await page.evaluate(async () => {
    window.prompt = () => '047';
    await deleteReceipt('rB');
    await permanentlyDeleteFromTrash('rB');
    return settings.auditLog.map(x => x.a);
  });
  expect(r).toEqual(['حذف نهائي من السلة', 'حذف وصل']);
});

test('مهلة السلة 90 يوماً: وصل عمره 60 يوماً بالسلة يبقى، وعمره 100 يوم يُمسح ويُسجَّل', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const d = n => new Date(Date.now() - n * 864e5).toISOString();
    deletedReceipts = [
      { id: 'x1', no: '010', name: 'قديم 60', total: 1, deletedAt: d(60) },
      { id: 'x2', no: '011', name: 'قديم 100', total: 2, deletedAt: d(100) },
    ];
    await purgeOldTrash();
    return { left: deletedReceipts.map(x => x.id), log: settings.auditLog.map(x => [x.a, x.no]) };
  });
  expect(r.left).toEqual(['x1']);
  expect(r.log).toEqual([['مسح تلقائي بعد 90 يوماً', '011']]);
});

test('وصل يختفي بلا حذف من هذا الجهاز (جهاز آخر) يُرصد بالسجل', async ({ page }) => {
  await page.waitForTimeout(4500);                       // أول لقطة بالمراقب
  await page.evaluate(() => { receipts = receipts.filter(r => r.id !== 'rB'); });
  await page.waitForTimeout(4500);
  const log = await page.evaluate(() => settings.auditLog.map(x => [x.a, x.no]));
  expect(log).toEqual([['اختفاء وصل', '047']]);
});
