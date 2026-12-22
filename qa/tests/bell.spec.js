// جرس التنبيهات: تطبيق المنشرة وطلبيات المعمل فقط، والإغلاق يعلّم التنبيهات مقروءة.
const { test, expect } = require('@playwright/test');
const { openOffline } = require('./helpers');

test('الجرس ينبّه لتطبيق المنشرة وطلبيات المعمل فقط، وإغلاق القائمة يعلّمها مقروءة', async ({ page }) => {
  await openOffline(page, '/');
  const r = await page.evaluate(async () => {
    window.saveSettings = async () => {};
    const count = () => document.getElementById('bellCount').hidden ? 0 : Number(document.getElementById('bellCount').textContent);
    const openAndClose = async () => {
      document.getElementById('bellBtn').click();
      document.getElementById('bellBtn').click();
      await new Promise(res => setTimeout(res, 100));
    };
    const entry = (id, dev) => ({ id, src: 'sw', did: 'other-device', ack: false, dev, a: 'منشرة: إضافة', t: '', name: 'مصروف' });
    window.__swLog = [entry('a', 'ويندوز')]; renderBell();
    const otherComputer = count();
    window.__swLog = [entry('b', 'أندرويد / تطبيق المنشرة')]; renderBell();
    const sawmill = count();
    await openAndClose();
    const sawmillAfter = count();
    window.__ordersJobs = [{ id: 'j1', no: 1, cust: { name: 'زبون' }, upd: { by: 'factory', at: Date.now() + 1000 } }]; renderBell();
    const factory = count();
    await openAndClose();
    return { otherComputer, sawmill, sawmillAfter, factory, factoryAfter: count() };
  });
  expect(r).toEqual({ otherComputer: 0, sawmill: 1, sawmillAfter: 0, factory: 1, factoryAfter: 0 });
});

test('إضافة مصروف تُسجَّل بالسجل', async ({ page }) => {
  await openOffline(page, '/');
  const r = await page.evaluate(async () => {
    window.saveSettings = async () => {};
    settings = { ...settings, auditLog: [] }; expenses = [];
    await new Promise(r => setTimeout(r, 1800));                // أخذ لقطة أولية
    expenses.push({ id: 'e1', date: '2026-12-15', desc: 'وقود', category: 'وقود', amount: 5000 });
    await saveExpenses();
    return settings.auditLog.map(x => x.a);
  });
  expect(r).toEqual(['إضافة مصروف']);
});
