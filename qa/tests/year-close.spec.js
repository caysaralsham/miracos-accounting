// اختبارات إقفال السنة: الدخل والمصروف والعمولة تبدأ من صفر، والديون والدفعات القديمة تبقى سليمة.
// الشبكة مقطوعة عمداً، والبيانات كلها وهمية في الذاكرة فقط.
const { test, expect } = require('@playwright/test');
const { openOffline } = require('./helpers');

test.beforeEach(async ({ page }) => {
  const { res } = await openOffline(page, '/');
  expect(res.status()).toBe(200);
  // بيانات وهمية بالذاكرة، ومنع أي حفظ بالسحابة
  await page.evaluate(() => {
    window.saveSettings = async () => {}; window.saveReceipts = async () => {}; window.saveInvoices = async () => {}; window.saveExpenses = async () => {};
    window.exportExcelReport = () => {}; window.exportRestoreJSON = () => {};
    settings = { ...settings, commissionPercent: 100 / 3, yearClosings: [], finPinHash: '' };
    receipts = [
      { id: 'rA', no: '001', name: 'زبون أ', date: '2026-12-01', total: 1000000, remaining: 300000, delivered: false,
        payments: [{ id: 'p1', date: '2026-12-02', amount: 600000 }, { id: 'p2', date: '2026-12-05', amount: 100000 }] },
      { id: 'rB', no: '002', name: 'زبون مكتمل', date: '2026-11-01', total: 200000, remaining: 0, delivered: true, deliveredDate: '2026-11-20',
        items: [{ desc: 'حوض رخام' }], payments: [{ id: 'p3', date: '2026-11-02', amount: 200000 }] },
      { id: 'rC', no: '003', name: 'زبون قديم', date: '2025-05-01', total: 150000, remaining: 100000, delivered: false, pay1: 50000 },
    ];
    invoices = []; deletedReceipts = []; deletedInvoices = [];
    expenses = [{ id: 'e1', date: '2026-12-03', desc: 'كميون', category: 'كميون', amount: 5000 }, { id: 'e2', date: '2026-12-04', desc: 'ماصو', category: 'ماصو', amount: 3000 }];
  });
});

const closeNow = page => page.evaluate(async () => {
  document.getElementById('btnYearClose').click();
  document.getElementById('ycLabel').value = '2026';
  document.getElementById('ycConfirm').value = 'إقفال';
  document.getElementById('ycGo').click();
  for (let i = 0; i < 60 && document.getElementById('yearCloseOverlay'); i++) await new Promise(r => setTimeout(r, 100));
  return !document.getElementById('yearCloseOverlay');
});

test('العمولة الثلث بدقة وتُعرض 33.33', async ({ page }) => {
  const r = await page.evaluate(() => ({ a: pctFromInput('33.3333'), l: pctLabel(100 / 3), i: pctInputValue(100 / 3), d: DEFAULT_SETTINGS.commissionPercent }));
  expect(r.a).toBeCloseTo(100 / 3, 12);
  expect(r.l).toBe('33.33');
  expect(r.i).toBe('33.3333');
  expect(r.d).toBeCloseTo(100 / 3, 12);
});

test('قبل الإقفال: كل الدفعات بالدخل', async ({ page }) => {
  const r = await page.evaluate(() => ({ inc: totalPaidAll(), exp: viewExpenses().reduce((s, e) => s + e.amount, 0) }));
  expect(r.inc).toBe(600000 + 100000 + 200000 + 50000); // مع الدفعة القديمة pay1
  expect(r.exp).toBe(8000);
});

test('الإقفال يصفّر الدخل والمصروف والعمولة ويُبقي الديون', async ({ page }) => {
  const before = await page.evaluate(() => ({ rem: receipts.map(r => [r.id, r.remaining]), inc: totalPaidAll() }));
  expect(await closeNow(page)).toBe(true);
  const after = await page.evaluate(() => ({
    rem: receipts.map(r => [r.id, r.remaining]),
    inc: totalPaidAll(null, ''), exp: viewExpenses('').length,
    closings: yearClosings().length,
    dash: [document.getElementById('statIncome').textContent, document.getElementById('statExpenses').textContent, document.getElementById('statCommission').textContent],
    legacyHasIds: receipts[2].payments && receipts[2].payments.every(p => p.id) && receipts[2].pay1 === undefined,
    paymentsKept: receipts[0].payments.length,
  }));
  expect(after.closings).toBe(1);
  expect(after.inc).toBe(0);
  expect(after.exp).toBe(0);
  expect(after.rem).toEqual(before.rem);       // المتبقي على كل زبون لم يتغيّر
  expect(after.legacyHasIds).toBe(true);        // الدفعة القديمة (pay1) صار لها رقم ثابت
  expect(after.paymentsKept).toBe(2);           // الدفعات القديمة بقيت داخل الوصل
  expect(after.dash[0]).toContain('0');
  expect(after.dash[2]).toContain('0');
});

test('دفعة جديدة على وصل قديم تُحسب دخلاً جديداً بعمولة الثلث', async ({ page }) => {
  await closeNow(page);
  const r = await page.evaluate(() => {
    receipts[0].payments.push({ id: 'n1', date: '2026-12-16', amount: 90000 });
    const inc = totalPaidAll(null, '');
    return { inc, com: inc * Number(settings.commissionPercent) / 100, old: totalPaidAll(null, '2026') };
  });
  expect(r.inc).toBe(90000);
  expect(r.com).toBeCloseTo(30000, 6);
  expect(r.old).toBe(900000 + 50000);           // سنة 2026 المقفلة: 600+100+200 ألف + دفعة pay1
});

test('إعادة حفظ الوصل لا تنقل دفعة قديمة للسنة الجديدة', async ({ page }) => {
  await closeNow(page);
  const r = await page.evaluate(() => {
    // نفس ما يفعله حفظ النموذج: إعادة بناء الدفعات بنفس الأرقام
    receipts[0].payments = receipts[0].payments.map(p => ({ id: p.id, date: p.date, amount: p.amount, method: 'نقدي' }));
    return totalPaidAll(null, '');
  });
  expect(r).toBe(0);
});

test('عرض السنة المقفلة والتراجع عن الإقفال', async ({ page }) => {
  await closeNow(page);
  const v = await page.evaluate(() => {
    setViewYear('2026');
    const res = { rep: document.getElementById('repTotalCollected').textContent, exp: document.getElementById('repTotalExp').textContent };
    resetViewYear();
    return res;
  });
  expect(v.rep.replace(/\D/g, '')).toBe('950000');
  expect(v.exp.replace(/\D/g, '')).toBe('8000');
  page.on('dialog', d => d.accept());
  await page.evaluate(() => document.getElementById('btnYearUndo').click());
  const r = await page.evaluate(() => ({ n: yearClosings().length, inc: totalPaidAll(null, '') }));
  expect(r.n).toBe(0);
  expect(r.inc).toBe(950000);
});

test('الزبائن المكتملون: جدول مطوي ويُفتح بالبحث', async ({ page }) => {
  const r = await page.evaluate(() => {
    const box = document.getElementById('doneBox');
    box.open = false; delete box.dataset.auto;
    const q = document.getElementById('customerSearch'); q.value = '';
    renderReceiptsTable();
    const closed = !box.open, count = document.getElementById('doneCount').textContent;
    q.value = 'مكتمل'; renderReceiptsTable();
    const opened = box.open, rows = document.querySelectorAll('#doneTableWrap tbody tr').length;
    const main = document.getElementById('receiptsTableWrap').textContent.includes('زبون مكتمل');
    q.value = ''; renderReceiptsTable();
    return { closed, count, opened, rows, main, closedAgain: !box.open };
  });
  expect(r.closed).toBe(true);
  expect(r.count).toContain('1');
  expect(r.opened).toBe(true);
  expect(r.rows).toBe(1);
  expect(r.main).toBe(false);                   // لا يظهر بالجدول الرئيسي
  expect(r.closedAgain).toBe(true);
});

test('التقارير القديمة بقائمة مطوية في آخر الصفحة، والمكتملون آخر الوصولات', async ({ page }) => {
  const before = await page.evaluate(() => { renderReports(); return getComputedStyle(document.getElementById('oldReportsBox')).display; });
  expect(before).toBe('none');
  await closeNow(page);
  const r = await page.evaluate(() => {
    renderReports(); renderExpensesTable();
    const box = document.getElementById('oldReportsBox');
    const last = [...document.getElementById('view-reports').children].filter(e => getComputedStyle(e).display !== 'none').pop();
    const btn = box.querySelector('[data-old-year]');
    const hadTopSelect = !!document.querySelector('#view-reports .topbar .year-view-select');
    btn.click();
    const banner = getComputedStyle(document.getElementById('repYearBanner')).display, yv = viewYear;
    document.querySelector('#repYearBanner [data-old-year]').click();
    const kids = [...document.getElementById('view-customers').querySelectorAll(':scope > details')].map(d => d.id);
    const expSel = !!document.querySelector('#view-expenses .year-view-select');
    return { open: box.open, isLast: last === box, hadTopSelect, banner, yv, back: viewYear, kids, expSel, title: document.querySelector('#doneBox summary').textContent };
  });
  expect(r.open).toBe(false);
  expect(r.isLast).toBe(true);
  expect(r.hadTopSelect).toBe(false);
  expect(r.banner).not.toBe('none');
  expect(r.yv).toBe('2026');
  expect(r.back).toBe('');
  expect(r.kids.slice(-2)).toEqual(['quotesBox', 'doneBox']);
  expect(r.expSel).toBe(true);
  expect(r.title).toContain('زبائن 2026');
});
