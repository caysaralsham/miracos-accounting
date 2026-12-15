// جرس التنبيهات: عمليات الأجهزة الأخرى فقط، وعمليات «أجهزتي» لا تنبّه، وتعليم «سجّلته».
const { test, expect } = require('@playwright/test');
const { openOffline } = require('./helpers');

test('الجرس ينبّه على الأجهزة الأخرى فقط وعلى مصاريف تُضاف', async ({ page }) => {
  await openOffline(page, '/');
  const r = await page.evaluate(async () => {
    window.saveSettings = async () => {}; window.saveExpenses0 = 0;
    settings = { ...settings, auditLog: [], myDevices: [] };
    const me = myDeviceId();
    logAudit('إضافة وصل', { no: '001', name: 'أ', total: 1000 });          // من هذا الجهاز
    const countBefore = document.getElementById('bellCount').textContent;
    renderBell();
    const hiddenWhenOwn = [document.getElementById('bellCount').hidden, countBefore];
    settings.auditLog[0].did = 'other-device';                                 // صار من جهاز آخر
    renderBell();
    const shown = [document.getElementById('bellCount').hidden, document.getElementById('bellCount').textContent];
    settings.myDevices.push('other-device'); renderBell();
    const mineHidden = document.getElementById('bellCount').hidden;
    settings.myDevices = []; renderBell();
    document.getElementById('bellBtn').click();
    document.querySelector('[data-ack]').click();
    await new Promise(r => setTimeout(r, 100));
    return { hiddenWhenOwn, shown, mineHidden, afterAck: document.getElementById('bellCount').hidden, me: !!me };
  });
  expect(r.shown).toEqual([false, '1']);
  expect(r.mineHidden).toBe(true);
  expect(r.afterAck).toBe(true);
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
