// اختبارات برنامج ميراكوس: الحسابات (الوصولات، الفواتير، القياسات)، الطباعة، والواجهة.
// الشبكة مقطوعة عمداً: لا اتصال بـ Firebase إطلاقاً، فلا يمكن أن يُكتب أو يُقرأ أي شيء من البيانات الحقيقية.
const { test, expect } = require('@playwright/test');
const { openOffline, scrollbarOnRight, horizontalOverflow } = require('./helpers');

// "7.200,5 دج" ← 7200.5
const num = s => Number(String(s).replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.'));

test.beforeEach(async ({ page }) => {
  const { res, errors } = await openOffline(page, '/');
  expect(res.status()).toBe(200);
  expect(errors, 'أخطاء JavaScript غير متوقعة عند فتح البرنامج').toEqual([]);
});

test('البرنامج يفتح على شاشة الدخول بدون أخطاء', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'دخول' })).toBeVisible();
  await expect(page).toHaveTitle(/إدارة الحسابات/);
});

test('البرنامج غير مفهرس في محركات البحث', async ({ page }) => {
  const robots = await page.$eval('meta[name="robots"]', e => e.content).catch(() => '');
  expect(robots).toMatch(/noindex/i);
});

test.describe('حساب الوصل', () => {
  const run = (page, rows, discount) => page.evaluate(({ rows, discount }) => {
    document.getElementById('itemsBody').innerHTML = rows.map(([q, p]) =>
      `<tr><td><input class="it-qty" value="${q}"></td><td><input class="it-price" value="${p}"></td></tr>`).join('');
    document.getElementById('rcpDiscount').value = discount;
    recalcTotals();
    return {
      total: document.getElementById('itemsTotalDisplay').textContent,
      sub: document.getElementById('itemsSubtotalDisplay').textContent,
    };
  }, { rows, discount });

  test('المجموع مع خصم', async ({ page }) => {
    const r = await run(page, [[2, 1500], [3.5, 1200]], 200);
    expect(num(r.sub)).toBe(7200);
    expect(num(r.total)).toBe(7000);
  });

  test('خصم أكبر من المجموع لا يعطي رقماً سالباً', async ({ page }) => {
    const r = await run(page, [[1, 5000]], 9000);
    expect(num(r.total)).toBe(0);
  });

  test('الأرقام الكبيرة تُكتب بفواصل صحيحة', async ({ page }) => {
    const r = await run(page, [[1, 1234567]], 0);
    expect(r.total).toContain('1.234.567');
  });
});

test.describe('حساب الفاتورة وعرض السعر', () => {
  const run = (page, type, rows, payments) => page.evaluate(({ type, rows, payments }) => {
    document.getElementById('invDocType').value = type;
    document.getElementById('invItemsBody').innerHTML = rows.map(([q, p]) =>
      `<tr><td><input class="inv-it-qty" value="${q}"></td><td><input class="inv-it-price" value="${p}"></td></tr>`).join('');
    document.getElementById('invPaymentsBody').innerHTML = payments.map(a =>
      `<tr><td><input class="inv-pm-amount" value="${a}"></td></tr>`).join('');
    const r = recalcInvoiceTotals();
    return { ...r, remaining: document.getElementById('invRemainingDisplay').textContent };
  }, { type, rows, payments });

  test('فاتورة: الضريبة 19% والباقي بعد الدفعات', async ({ page }) => {
    const r = await run(page, 'facture', [[10, 2500]], [10000]);
    expect(r.ht).toBe(25000);
    expect(r.tva).toBeCloseTo(4750, 6);
    expect(r.ttc).toBeCloseTo(29750, 6);
    expect(r.paid).toBe(10000);
    expect(num(r.remaining)).toBe(19750);
  });

  test('عرض سعر مبسط: بدون ضريبة', async ({ page }) => {
    const r = await run(page, 'simple', [[4, 3000], [1, 500]], []);
    expect(r.ht).toBe(12500);
    expect(r.tva).toBe(0);
    expect(r.ttc).toBe(12500);
  });

  test('دفعات أكثر من المبلغ تظهر كرقم سالب واضح', async ({ page }) => {
    const r = await run(page, 'simple', [[1, 1000]], [1500]);
    expect(num(r.remaining)).toBe(-500);
  });
});

test.describe('حساب القياسات', () => {
  const totals = (page, tables) => page.evaluate(t => computeMeasTotalsFrom(t), tables);

  test('متر مربع وطول ومكعب وعامود', async ({ page }) => {
    const t = await totals(page, [
      { type: 'مربع', rows: [{ l: 2, w: 1.5, count: 2 }, { l: 1, w: 1 }] },
      { type: 'طول', rows: [{ l: 3.25 }] },
      { type: 'مكعب', rows: [{ l: 1, w: 0.5, h: 0.2 }] },
      { type: 'عامود', rows: [{ l: 0.3, w: 2.5 }] },
    ]);
    expect(t['مربع']).toBeCloseTo(7, 9);
    expect(t['طول']).toBeCloseTo(3.25, 9);
    expect(t['مكعب']).toBeCloseTo(0.1, 9);
    expect(t['عامود']).toBeCloseTo(0.3 * 3.14 * 2.5, 9);
  });

  test('نص عامود ونص قاعدة ونص تاج = نص مساحة العامود', async ({ page }) => {
    const t = await totals(page, [
      { type: 'نص عامود', rows: [{ l: 0.3, w: 2.5, count: 2 }] },
      { type: 'نص قاعدة', rows: [{ l: 0.5, w: 0.25 }] },
      { type: 'نص تاج', rows: [{ l: 0.5, w: 0.3 }] },
    ]);
    expect(t['نص عامود']).toBeCloseTo(0.3 * 3.14 * 2.5 / 2 * 2, 9);
    expect(t['نص قاعدة']).toBeCloseTo(0.5 * 3.14 * 0.25 / 2, 9);
    expect(t['نص تاج']).toBeCloseTo(0.5 * 3.14 * 0.3 / 2, 9);
  });

  test('الدائرة بالقطر البراني والزاوية الطول × العرض', async ({ page }) => {
    const t = await totals(page, [
      { type: 'دائرة', rows: [{ l: 1.2, w: 0.8 }] },
      { type: 'زاوية', rows: [{ l: 0.4, w: 0.4 }] },
    ]);
    expect(t['دائرة']).toBeCloseTo(1.2, 9);
    expect(t['زاوية']).toBeCloseTo(0.16, 9);
  });

  test('العدد صفر لا يُحسب، والخانة الفارغة تعني قطعة واحدة', async ({ page }) => {
    const t = await totals(page, [{ type: 'مربع', rows: [{ l: 2, w: 2, count: 0 }, { l: 1, w: 1, count: '' }, { l: 1, w: 2, count: '3' }] }]);
    expect(t['مربع']).toBeCloseTo(0 + 1 + 6, 9);
  });

  test('سطر عدده صفر لا يدخل ورقة المعمل', async ({ page }) => {
    const pieces = await page.evaluate(() => calcToFactoryOrder([{ type: 'مربع', rows: [{ l: 2, w: 1, count: 0 }, { l: 1, w: 1, count: 2 }] }], '', '').pieces);
    expect(pieces.length).toBe(1);
    expect(Number(pieces[0].count)).toBe(2);
  });
});

test.describe('عرض الوصل وطباعته (بيانات وهمية في الذاكرة فقط)', () => {
  const FAKE = {
    id: 'qa-test', no: 77, name: 'زبون تجريبي <img src=x onerror="window.__xss=1">', phone: '0550000000',
    date: '2026-10-16', items: [{ qty: 2, desc: 'رخام كرارا', price: 1500, amount: 3000 }],
    total: 3000, discount: 0, remaining: 2000, payments: [{ date: '2026-10-16', amount: 1000 }],
  };
  const open = page => page.evaluate(r => {
    receipts.push(r); viewReceipt(r.id);
    return document.getElementById('viewReceiptOverlay').innerText;
  }, FAKE);

  test('الوصل يعرض البنود والمجموع والدفعات والباقي', async ({ page }) => {
    const text = await open(page);
    expect(text).toContain('رخام كرارا');
    expect(text).toContain('3.000 دج');
    expect(text).toContain('1.000 دج');
    expect(text).toContain('2.000 دج');
  });

  test('اسم الزبون لا يمكن أن يشغّل كوداً (حماية من XSS)', async ({ page }) => {
    const text = await open(page);
    expect(text).toContain('<img src=x');
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });

  test('طباعة الوصل PDF بحجم A4', async ({ page }) => {
    await open(page);
    await page.emulateMedia({ media: 'print' });
    const pdf = await page.pdf({ format: 'A4', printBackground: true });
    expect(pdf.length).toBeGreaterThan(20_000);
  });
});

test.describe('على الكمبيوتر', () => {
  test.use({ viewport: { width: 1366, height: 800 } });
  test('شريط التمرير على اليمين', async ({ page }) => {
    expect(await scrollbarOnRight(page)).toBe(true);
  });
});

test.describe('على الجوال', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test('لا يوجد تمرير أفقي', async ({ page }) => {
    expect(await horizontalOverflow(page)).toEqual([]);
  });
});

test.describe('الأرقام اللاتينية والأقواس وتأخر السداد', () => {
  test('الأرقام العربية المكتوبة تتحول إلى 0-9 (نص ورقم عشري)', async ({ page }) => {
    await page.evaluate(() => document.querySelectorAll('.view').forEach(v => v.classList.add('active')));
    await page.locator('#customerSearch').focus();
    await page.keyboard.type('هاتف ٠٥٥١٢');
    expect(await page.locator('#customerSearch').inputValue()).toBe('هاتف 05512');
    await page.locator('#rcpDiscount').evaluate(e => e.closest('[class*=overlay]')?.classList.add('show'));
    await page.locator('#rcpDiscount').focus();
    await page.keyboard.type('١٢٫٥');
    expect(await page.locator('#rcpDiscount').inputValue()).toBe('12.5');
  });

  test('البيان يأخذ اتجاهه من أول حرف (الأقواس بمكانها)', async ({ page }) => {
    const dir = await page.evaluate(() => {
      receipts.push({ id: 'bidi', no: 5, name: 'س', date: '2026-10-16', items: [{ qty: 1, desc: 'نافورة (قطر 1.20 م)', price: 1, amount: 1 }], remaining: 0, payments: [] });
      viewReceipt('bidi');
      const td = [...document.querySelectorAll('#viewReceiptOverlay td')].find(t => t.textContent.includes('نافورة'));
      return td && td.getAttribute('dir');
    });
    expect(dir).toBe('auto');
  });

  test('الزبون المستلم وعليه دين: يظهر عدد أيام التأخر، والأكثر تأخراً أولاً', async ({ page }) => {
    const r = await page.evaluate(() => {
      const ago = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
      receipts.push({ id: 'a', no: 1, name: 'زبون جديد', delivered: true, deliveredDate: ago(2), total: 100, remaining: 50, items: [], payments: [] });
      receipts.push({ id: 'b', no: 2, name: 'زبون قديم', delivered: true, deliveredDate: ago(30), total: 100, remaining: 80, items: [], payments: [] });
      receipts.push({ id: 'c', no: 3, name: 'زبون مسدد', delivered: true, deliveredDate: ago(40), total: 100, remaining: 0, items: [], payments: [] });
      renderDashboard();
      return [...document.querySelectorAll('#deliveredDueList tbody tr')].map(tr => tr.innerText.replace(/\s+/g, ' ').trim());
    });
    expect(r.length).toBe(2);
    expect(r[0]).toContain('زبون قديم');
    expect(r[0]).toContain('متأخر 30 يوم');
    expect(r[1]).toContain('متأخر 2 يوم');
  });
});

test('خانات الأرقام والتواريخ لغتها إنكليزية (أرقام 0-9 حتى على متصفح عربي)', async ({ page }) => {
  const notLatn = await page.$$eval('input[type=number],input[type=date]', els => els.filter(e => e.getAttribute('lang') !== 'en').length);
  expect(notLatn).toBe(0);
  const later = await page.evaluate(async () => { const i = document.createElement('input'); i.type = 'number'; document.body.appendChild(i); await new Promise(r => setTimeout(r, 50)); return i.getAttribute('lang'); });
  expect(later).toBe('en');
});

test('الأسماء: العرض المبسط اسمه Devis، والرسمي اسمه Facture proforma (المفاتيح بالبيانات كما هي)', async ({ page }) => {
  expect(await page.$eval('option[value="simple"]', o => o.textContent)).toMatch(/^Devis/);
  expect(await page.$eval('option[value="devis"]', o => o.textContent)).toContain('Facture proforma');
  expect(await page.evaluate(() => [CONV_TARGETS.simple, CONV_TARGETS.devis])).toEqual(['Devis', 'Facture proforma']);
});

test('الطلبيات: الافتراضي «الكل»', async ({ page }) => {
  const sel = page.locator('#view-fjobs select[data-f]');
  await expect(sel).toHaveCount(1);
  expect(await sel.inputValue()).toBe('all');
  expect(await sel.locator('option').first().getAttribute('value')).toBe('all');
});

test('البرنامج بيفتح بنافذة وحدة (ما بيفتح نافذة جديدة كل مرة)', async ({ request }) => {
  const m = await (await request.get('/manifest.json')).json();
  expect(m.launch_handler.client_mode[0]).toBe('focus-existing');
});

test('الطلبيات بالكل مرتّبة: بدون تنفيذ، بعدين قيد التنفيذ، بعدين تم التنفيذ', async ({ page }) => {
  const r = await page.evaluate(() => {
    const no = window.__fjobsTest([
      { id: 'a', no: 1, status: 'تم التنفيذ', at: 5 }, { id: 'b', no: 2, status: 'قيد التنفيذ', at: 4 },
      { id: 'c', no: 3, status: 'بدون تنفيذ', at: 3 }, { id: 'd', no: 4, status: 'قيد التنفيذ', at: 6 }, { id: 'e', no: 5, status: 'بدون تنفيذ', at: 7 },
    ]);
    return { no, hd: [...document.querySelectorAll('#view-fjobs [data-sthd]')].map(h => h.textContent) };
  });
  expect(r.hd.map(t => t.replace(/[^؀-ۿ ]/g, '').trim())).toEqual(['بدون تنفيذ', 'قيد التنفيذ', 'تم التنفيذ']);
  expect(r.no.length).toBe(5);
});

test('المشاركة: نافذة فيها «إرسال على واتساب» و«حفظ الصورة على الجهاز»، والحفظ بينزّل الصورة', async ({ page }) => {
  await page.evaluate(() => {
    receipts.push({ id: 'r1', no: 70, name: 'سفيان', phone: '', address: '', date: '2026-10-15', items: [], discount: 0, total: 0, paid: 0, remaining: 0, payments: [] });
    viewReceipt('r1');
    window.__sharePrep = { kind: 'rcp', id: 'r1', blob: new Blob(['x'], { type: 'image/jpeg' }), promise: Promise.resolve(null) };
  });
  await page.evaluate(() => document.getElementById('btnShareReceipt').click());
  const ov = page.locator('#shareChoiceOverlay');
  await expect(ov.getByText('إرسال على واتساب')).toBeVisible();
  await page.evaluate(() => { window.__saved = []; const o = downloadBlob; window.downloadBlob = (bl, n) => { window.__saved.push(n); return o(bl, n); }; });
  await Promise.all([page.waitForEvent('download'), ov.getByText('حفظ الصورة على الجهاز').click()]);
  expect(await page.evaluate(() => window.__saved)).toEqual(['وصل-70.jpg']);
  await expect(ov).toHaveCount(0);
});

test('التقارير: تقرير الشهر وملخص عام والمصاريف حسب الفئة مطوية افتراضياً', async ({ page }) => {
  for (const id of ['periodReportBox', 'repSummaryBox', 'expByCategoryBox']) {
    const box = page.locator('#' + id);
    await expect(box).toHaveCount(1);
    expect(await box.evaluate(e => e.tagName === 'DETAILS' && !e.open), id).toBe(true);
  }
});

test('التقارير: تقرير شهر / 6 أشهر / سنة يحسب الفترة الصحيحة', async ({ page }) => {
  const r = await page.evaluate(() => {
    const mk = (id, date, total, pay) => ({ id, no: 900, name: 'تجربة', date, items: [{ qty: 1, desc: 'رخام', price: total, amount: total }],
      total, discount: 0, remaining: total - pay, payments: [{ date, amount: pay }] });
    receipts.push(mk('q1', '2026-10-05', 1000, 400), mk('q2', '2026-06-10', 2000, 2000), mk('q3', '2026-02-01', 5000, 1000), mk('q4', '2025-12-20', 9000, 9000));
    expenses.push({ id: 'e1', date: '2026-10-03', amount: 100 }, { id: 'e2', date: '2026-03-03', amount: 50 });
    const box = document.getElementById('periodReportBox'); box.open = true;
    const k = box.querySelector('[data-k]'), m = box.querySelector('[data-m]');
    const read = () => [...box.querySelectorAll('[data-o] > div > div')].map(c => [...c.children].map(x => x.textContent));
    const set = (sel, v) => { sel.value = v; sel.dispatchEvent(new Event('change')); };
    const out = {};
    set(k, 'm'); set(m, '2026-10'); out.m = read();
    set(k, '6'); set(m, '2026-10'); out.six = read();
    set(k, 'y'); out.yv = m.value; set(m, '2026'); out.y = read();
    set(k, 'm'); out.back = m.value;
    return out;
  });
  const val = (rows, label) => num(rows.find(x => x[0].startsWith(label))[1]);
  expect(val(r.m, 'عدد الوصولات')).toBe(1);
  expect(val(r.m, 'المقبوض')).toBe(400);
  expect(val(r.six, 'عدد الوصولات')).toBe(2);       // 05/2026 → 10/2026
  expect(val(r.six, 'مجموع العمل')).toBe(3000);
  expect(val(r.y, 'عدد الوصولات')).toBe(3);         // سنة 2026 كاملة
  expect(val(r.y, 'المقبوض')).toBe(3400);
  expect(val(r.y, 'المصاريف')).toBe(150);
  expect(r.yv).toBe('2026');
  expect(r.back).toMatch(/^\d{4}-\d{2}$/);
});

test('الطلبيات: فتح الصفحة (من الجرس أو القائمة) بيشيل الرقم الأحمر، و«جديد» بيضل خلال الزيارة', async ({ page }) => {
  const r = await page.evaluate(() => {
    const other = 'xx-other', now = Date.now();
    window.__fjobsTest([
      { id: 'a', no: 1, at: now - 5000, status: 'بدون تنفيذ', upd: { by: other, at: now + 60000, txt: 'تعديل' } }, // ساعة الجهاز التاني متقدمة
      { id: 'b', no: 2, at: now - 4000, status: 'قيد التنفيذ', upd: { by: other, at: now - 1000, txt: 'تعديل' } },
    ]);
    window.__fjobsShow();
    const after = window.__fjobsBadge();
    document.querySelector('.nav-item[data-view="reports"]').click();
    window.__fjobsShow();
    return { after, again: window.__fjobsBadge() };
  });
  expect(r.after.shown).toBe(false);
  expect(r.after.fb).toBe(false);
  expect(r.after.fresh).toBe(2);
  expect(r.again.shown).toBe(false);
  expect(r.again.fresh).toBe(0);
});

test('الأكثر مبيعاً: بيعدّ الكمية المباعة (عدد الجرون) مش عدد الوصولات، والمتر لحاله', async ({ page }) => {
  const list = await page.evaluate(() => tsAggregate([
    { r: { name: 'أ', no: 1, items: [
      { qty: 3, desc: 'جرن رخام 60 سم', amount: 30000 },
      { qty: 2, desc: 'باسان صغير', amount: 10000 },
      { qty: 25.5, desc: 'تغليف واجهة حجر', amount: 50000 },
      { qty: 1, desc: 'خصم', amount: -5000 } ] }, d: null },
    { r: { name: 'ب', no: 2, items: [
      { qty: '4', desc: 'جرن مربع', amount: 40000 },
      { qty: 12, desc: 'كورنيش', unit: 'ml', amount: 12000 },
      { qty: 2, desc: 'كورنيش زاوية', unit: 'Pièce', amount: 4000 },
      { qty: 10, desc: 'بلاط رخام', measType: 'مربع', amount: 9000 },
      { qty: 1, desc: 'نقل', amount: 3000 } ] }, d: null },
  ]).map(s => [s.name, tsQtyText(s), s.sales.length]));
  const get = n => list.find(x => x[0] === n);
  expect(get('باسان')).toEqual(['باسان', '9 قطعة', 2]);        // 3 + 2 + 4 جرون، مش 2 وصل
  expect(get('واجهة')[1]).toBe('25.5 م²');
  expect(get('كورنيش')[1]).toBe('2 قطعة + 12 م.ط');
  expect(get('أرضية')[1]).toBe('10 م²');
  expect(get('نقل')[1]).toBe('1 قطعة');                   // حتى البنود بلا قسم بتنحسب
  expect(list[0][0]).toBe('باسان');
  expect(list.some(x => x[0] === 'خصم')).toBe(false);
});

test('ورقة قياس فاضية: متر مربع، 30 سطر، النتيجة فاضية، وبتطلع ورقة A4 وحدة', async ({ page }) => {
  const [pop] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => window.printBlankMeasSheet())]);
  await pop.waitForLoadState();
  expect(await pop.locator('tbody tr').count()).toBe(30);
  expect(await pop.locator('thead').innerText()).toContain('النتيجة (م²)');
  expect((await pop.locator('tbody').innerText()).replace(/[\s\d]/g, '')).toBe('');
  await pop.emulateMedia({ media: 'print' });
  const pdf = await pop.pdf({ preferCSSPageSize: true, printBackground: true, path: process.env.SHEET_PDF || undefined });
  const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  expect(pages).toBe(1);
});

test('ورقة قياس فاضية متر طول: بلا عمود العرض، 30 سطر، ورقة وحدة', async ({ page }) => {
  const [pop] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => window.printBlankMeasSheet('ml'))]);
  await pop.waitForLoadState();
  const head = await pop.locator('thead').innerText();
  expect(head).toContain('النتيجة (م.ط)');
  expect(head).not.toContain('العرض');
  expect(await pop.locator('tbody tr').count()).toBe(30);
  expect(await pop.locator('tbody tr').first().locator('td').count()).toBe(5);
  await pop.emulateMedia({ media: 'print' });
  const pdf = await pop.pdf({ preferCSSPageSize: true, printBackground: true, path: process.env.SHEET_PDF || undefined });
  expect((pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length).toBe(1);
});

test('حاسبة القياسات: الجداول تحت أزرار الحفظ، والإجمالي بس للجداول الموجودة', async ({ page }) => {
  const r = await page.evaluate(() => {
    const bar = document.getElementById('measActionsBar'), wrap = document.getElementById('measTablesWrap');
    const after = !!(bar.compareDocumentPosition(wrap) & Node.DOCUMENT_POSITION_FOLLOWING);
    const el = document.createElement('div');
    renderMeasTotals([{ type: 'مربع', rows: [{ l: '2', w: '1.5', count: '1' }] }], el);
    const one = el.innerText;
    renderMeasTotals([{ type: 'مربع', rows: [] }, { type: 'طول', rows: [] }], el);
    const two = el.innerText;
    renderMeasTotals([], el);
    return { after, one, two, none: el.innerText.trim(), hidden: el.style.display };
  });
  expect(r.after).toBe(true);
  expect(r.one).toContain('إجمالي متر مربع');
  expect(r.one).not.toContain('متر طول');
  expect(r.one).not.toContain('مكعب');
  expect(r.two).toContain('متر طول');
  expect(r.two).not.toContain('مكعب');
  expect(r.none).toBe('');
  expect(r.hidden).toBe('none');
});

// ---- الطباعة: لا ورقة تانية فاضية ولا «الباقي» لحاله (حتى لو المتصفح ما بعت حدث beforeprint متل سفاري الآيفون) ----
const pdfPages = buf => (buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
const fakeRcp = n => ({ id:'pp'+n, no:300+n, name:'زبون تجريبي', phone:'+213 550 12 34 56', address:'دالي ابراهيم', date:'2026-10-16', duration:15,
  items:Array.from({length:n},(_,i)=>({qty:2,desc:'رخام كرارا '+(i+1),price:1500,amount:3000})), total:3000*n, discount:0, remaining:3000*n-1000,
  payments:[{id:'pm',date:'2026-10-16',amount:1000}] });
// لحد ما بتساع بتصغير معقول = ورقة وحدة مليانة (ما في ورقة تانية فيها سطر والمجموع بس)، وأكتر = صفحات مرتّبة
for (const [n, pages] of [[1,1],[18,1],[21,1],[30,2],[60,3]]) {
  test(`طباعة وصل فيه ${n} بند = ${pages} ورقة، والمجموع والباقي ما بينقسموا`, async ({ page }) => {
    await page.evaluate(r => { receipts.push(r); viewReceipt(r.id); }, fakeRcp(n));
    await page.waitForTimeout(150);
    await page.evaluate(() => document.getElementById('viewReceiptOverlay').__fitReady);
    await page.emulateMedia({ media: 'print' });
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    expect(pdfPages(pdf)).toBe(pages);
    // صندوق المجموع بكامله على نفس الورقة (ما بينكسر بالنص)
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('#receiptPrintArea .totals-box')).breakInside)).toBe('avoid');
  });
}

test.describe('الزبائن والفواتير على الجوال والكمبيوتر', () => {
  for (const [w, h] of [[1366, 800], [390, 844], [360, 740]]) {
    test(`بلا تحريك يمين/يسار بعرض ${w}، وكل المعلومات والأزرار موجودة، والهاتف ما بينقلب`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      const out = await page.evaluate(() => {
        document.getElementById('loginScreen').style.display = 'none';
        for (let i = 1; i <= 3; i++) receipts.push({ id:'c'+i, no:400+i, name:'عبد الرحمن بن محمد الجزائري '+i, phone:'+213 550 12 34 5'+i, date:'2026-10-01', duration:20,
          items:[{qty:2,desc:'نافورة رخام بيج مع حوض دائري قطر 120 سم وتفاصيل نحت',price:150000,amount:300000}], total:300000, discount:0, remaining:200000, payments:[] });
        invoices.push({ id:'ci', docType:'devis', no:'D9', date:'2026-10-01', clientName:'زبون فاتورة', clientPhone:'0661 22 33 44', items:[], ttc:500000, remaining:500000, payments:[] });
        document.querySelector('.nav-item[data-view="customers"]').click(); renderReceiptsTable(); renderInvoicesTable();
        const w = document.getElementById('receiptsTableWrap'), iw = document.getElementById('invoicesTableWrap');
        // الهاتف مخفي بجدول الوصولات (2026-11-09) — منفحص اتجاه الرقم من نفس الدالة اللي بتعرضه بباقي الجداول
        const box = document.createElement('div'); box.innerHTML = phoneHtml('+213 550 12 34 53'); document.body.appendChild(box);
        const ph = box.querySelector('bdi.ph');
        return { rcp: w.scrollWidth - w.clientWidth, inv: iw.scrollWidth - iw.clientWidth, page: document.documentElement.scrollWidth - innerWidth,
          text: w.innerText, buttons: w.querySelectorAll('.row-actions button').length, phDir: ph && getComputedStyle(ph).direction, phText: ph && ph.textContent,
          rcpPhone: !!w.querySelector('bdi.ph') };
      });
      expect(out.rcp).toBeLessThanOrEqual(1); expect(out.inv).toBeLessThanOrEqual(1); expect(out.page).toBeLessThanOrEqual(1);
      for (const t of ['403', '300.000 دج', '200.000 دج']) expect(out.text).toContain(t);
      expect(out.buttons).toBeGreaterThanOrEqual(12);
      expect(out.phDir).toBe('ltr'); expect(out.phText).toBe('+213 550 12 34 53'); expect(out.rcpPhone).toBe(false);
    });
  }
});

// ---- صورة المنتج بالوصل وبالطلبية (بيانات وهمية، بلا سحابة) ----
test.describe('صورة المنتج', () => {
  // صورة PNG كبيرة (2400×1600) لتجربة الضغط والتصغير
  const bigPng = async page => Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 2400; c.height = 1600; const x = c.getContext('2d');
    for (let i = 0; i < 40; i++) { x.fillStyle = `hsl(${i * 9},60%,50%)`; x.fillRect(i * 60, 0, 60, 1600); } return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  test('إضافة صورة → بتنحفظ مع الوصل، بتطلع بالورقة ≤ 10×10 سم مع اسم المنتج، والوصل القصير ورقة وحدة', async ({ page }) => {
    await page.evaluate(() => { document.getElementById('loginScreen').style.display = 'none'; openReceiptModal(null);
      document.getElementById('rcpName').value = 'زبون صورة'; const r = document.querySelector('#itemsBody tr');
      r.querySelector('.it-desc').value = 'شمينة رخام بيج 180×120 سم'; r.querySelector('.it-qty').value = 1; r.querySelector('.it-price').value = 250000; recalcTotals(); });
    const btn = page.locator('#receiptOverlay [data-ph-add]');
    await expect(btn).toHaveText(/إضافة صورة/);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), btn.click()]);
    await chooser.setFiles({ name: 'p.png', mimeType: 'image/png', buffer: await bigPng(page) });
    await expect(page.locator('#receiptOverlay [data-ph-list] img')).toHaveCount(1);
    // الاسم بينحط تلقائياً من أول بند، وبيقدر يعدّله
    await expect(page.locator('#receiptOverlay [data-ph-cap="0"]')).toHaveValue('شمينة رخام بيج 180×120 سم');
    await page.click('#btnSaveReceipt');
    await expect(page.locator('#receiptOverlay')).not.toHaveClass(/show/);
    const id = await page.evaluate(() => receipts.find(r => r.name === 'زبون صورة').id);
    const saved = await page.evaluate(id => receipts.find(r => r.id === id).productPhotos, id);
    expect(saved.length).toBe(1); expect(saved[0].id).toMatch(/^mirsam_drw_/);
    // الصورة الكبيرة (2400×1600) انضغطت: أقل من 380KB
    expect(await page.evaluate(() => document.querySelector('#receiptOverlay [data-ph-list] img').src.length)).toBeLessThan(380000);
    await page.evaluate(id => viewReceipt(id), id);
    const im = page.locator('#receiptPrintArea .prod-photo-block img');
    await expect(im).toBeVisible();
    await expect(page.locator('#receiptPrintArea .prod-photo-block .cap')).toHaveText('شمينة رخام بيج 180×120 سم');
    await page.emulateMedia({ media: 'print' });
    const box = await im.boundingBox();
    expect(box.width).toBeLessThanOrEqual(378 + 1); expect(box.height).toBeLessThanOrEqual(378 + 1); // 100mm = 378px
    expect(Math.abs(box.width / box.height - 1.5)).toBeLessThan(0.02); // بلا تشويه
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    expect(pdfPages(pdf)).toBe(1);
    expect(pdf.toString('latin1')).toMatch(/\/Subtype\s*\/Image/);
  });
  test('تحويل الوصل لـ Devis وإرساله للمعمل: نفس الصورة (نفس الرقم) بلا نسخة جديدة', async ({ page }) => {
    const out = await page.evaluate(() => {
      const r = { id: 'pr1', no: 501, name: 'زبون', phone: '', date: '2026-10-20', items: [{ qty: 1, desc: 'نافورة', price: 1, amount: 1 }], total: 1, discount: 0, remaining: 1, payments: [],
        productPhotos: [{ id: 'mirsam_drw_x1', caption: 'نافورة 120 سم' }] };
      receipts.push(r);
      const d = docFromReceipt(r); convertDocTo('simple', d);
      return { doc: d.photos, form: [...document.querySelectorAll('#invoiceOverlay [data-ph-list] [data-ph-cap]')].map(t => t.value) };
    });
    expect(out.doc).toEqual([{ id: 'mirsam_drw_x1', caption: 'نافورة 120 سم' }]);
    expect(out.form).toEqual(['نافورة 120 سم']);
  });
});

test('حالات الطلبية الخمسة، وتأخر الاستلام بالأحمر حسب عدد الأيام بالإعدادات، والتسليم بيوقف العلامة', async ({ page }) => {
  const day = 864e5, now = Date.now();
  const r = await page.evaluate(({ day, now }) => {
    settings.pickupLateDays = 5;
    const no = window.__fjobsTest([
      { id: 'a', no: 1, status: 'بدون تنفيذ', at: 1 },
      { id: 'b', no: 2, status: 'قيد التنفيذ', at: 2 },
      { id: 'c', no: 3, status: 'تم التنفيذ', at: 3, doneAt: now - 2 * day },                // خلصت من يومين: مش متأخرة
      { id: 'd', no: 4, status: 'جاهزة للاستلام', at: 4, doneAt: now - 9 * day, notifiedAt: now - 6 * day, cust: { name: 'متأخر' } }, // انبلّغ من 6 أيام: متأخرة
      { id: 'e', no: 5, status: 'تم التسليم', at: 5, doneAt: now - 30 * day, notifiedAt: now - 29 * day, deliveredAt: now - 1 * day }, // انسلّمت: لا
    ]);
    const late = [...document.querySelectorAll('#view-fjobs [data-late="1"]')].length;
    const hd = [...document.querySelectorAll('#view-fjobs [data-sthd]')].map(h => h.textContent.replace(/[^؀-ۿ ]/g, '').trim());
    const opts = [...document.querySelectorAll('#view-fjobs select[data-f] option')].map(o => o.value);
    const panel = document.getElementById('latePickupPanel');
    const st = window.__orderStatus;
    return { late, hd, opts, panelShown: panel.style.display !== 'none', panelText: panel.innerText,
      norm: ['جاهز', 'تم التسليم', 'تم التنفيذ', 'شي غلط'].map(st.normSt) };
  }, { day, now });
  expect(r.hd).toEqual(['بدون تنفيذ', 'قيد التنفيذ', 'تم التنفيذ', 'جاهزة للاستلام', 'تم التسليم']);
  expect(r.late).toBe(1);
  expect(r.panelShown).toBe(false);   // الصندوق الأحمر ملغى؛ التأخر صار بصندوق «جاهزة للاستلام» بلوحة التحكم
  expect(r.opts).toEqual(expect.arrayContaining(['قيد التنفيذ', 'تم التنفيذ', 'جاهزة للاستلام', 'تم التسليم', 'late']));
  // «تم التسليم» بتضل «تم التسليم» (ما بتنقلب «تم التنفيذ»)، و«جاهز» القديمة = جاهزة للاستلام
  expect(r.norm).toEqual(['جاهزة للاستلام', 'تم التسليم', 'تم التنفيذ', 'بدون تنفيذ']);
});

// ---- تحويل Devis لوصل: الدفعة بتنتقل (ما بتختفي وما بتنحسب مرتين) ----
test.describe('تحويل Devis إلى وصل مع الدفعات', () => {
  const run = (page, paid) => page.evaluate(async paid => {
    document.getElementById('loginScreen').style.display = 'none';
    const inv = { id: 'dv1', docType: 'simple', no: 'S0099', date: '2026-10-01', clientName: 'زبون الدوفي', clientPhone: '0550', clientAddress: '',
      items: [{ qty: 1, desc: 'نافورة رخام', unit: '', price: 100000, amount: 100000 }], ht: 100000, tva: 0, ttc: 100000,
      payments: paid ? [{ id: 'pmD', date: '2026-10-02', amount: paid, method: 'نقدي' }] : [], remaining: 100000 - paid };
    invoices.push(inv);
    if (paid) paymentHistory.push({ id: 'h1', paymentId: 'pmD', loggedAt: '2026-10-02T10:00:00Z', date: '2026-10-02', customerName: 'زبون الدوفي', amount: paid, method: 'نقدي', docType: 'Devis', docNo: 'S0099' });
    const sumAll = () => receipts.reduce((s, r) => s + getReceiptPayments(r).reduce((a, p) => a + Number(p.amount), 0), 0) + invoices.reduce((s, i) => s + (i.payments || []).reduce((a, p) => a + Number(p.amount), 0), 0);
    const before = sumAll();
    window.confirm = () => true;
    convertInvoiceToReceipt('dv1');
    const formRemaining = document.getElementById('paymentsBody').querySelectorAll('tr').length;
    const fromLabel = (document.querySelector('#paymentsBody .pm-from') || {}).textContent || '';
    // ضغط الحفظ مرتين بسرعة
    document.getElementById('btnSaveReceipt').click(); document.getElementById('btnSaveReceipt').click();
    await new Promise(r => setTimeout(r, 400));
    const rcps = receipts.filter(r => r.name === 'زبون الدوفي');
    // بعد التحويل الأصلي بيروح لسلة المهملات (ما بيضل بالقائمة)
    const r = rcps[0], v = deletedInvoices.find(i => i.id === 'dv1');
    return { receipts: rcps.length, rPays: getReceiptPayments(r), rRemaining: r.remaining, vPays: v.payments, vMoved: (v.movedPayments || []).map(p => [p.id, p.amount, p.date, p.toReceiptNo]),
      conv: v.convertedTo && v.convertedTo.receiptNo === r.no, before, after: sumAll(), hist: paymentHistory.filter(h => h.paymentId === 'pmD').map(h => [h.docType, h.amount, h.date]),
      formRemaining, fromLabel, inList: invoices.some(i => i.id === 'dv1'), trashCount: deletedInvoices.filter(i => i.id === 'dv1').length };
  }, paid);

  test('دوفي 100,000 عليه دفعة 30,000 → الوصل: الدفعة نفسها والباقي 70,000، والمجموع ما تغيّر', async ({ page }) => {
    const r = await run(page, 30000);
    expect(r.receipts).toBe(1);                       // ضغطتين على الحفظ = وصل واحد
    expect(r.rPays.length).toBe(1);
    expect(r.rPays[0]).toMatchObject({ id: 'pmD', date: '2026-10-02', amount: 30000, method: 'نقدي' });
    expect(r.rRemaining).toBe(70000);
    expect(r.vPays).toEqual([]);                      // ما بتنحسب مرتين
    expect(r.vMoved).toEqual([['pmD', 30000, '2026-10-02', r.vMoved[0][3]]]);
    expect(r.conv).toBe(true);
    expect(r.after).toBe(r.before);                   // مجموع المقبوضات بلوحة التحكم نفسه
    expect(r.hist).toEqual([['وصل', 30000, '2026-10-02']]); // سطر واحد بالسجل، صار يشاور عالوصل
    expect(r.fromLabel).toContain('Devis رقم S0099');
    expect(r.inList).toBe(false);                     // الأصلي ما عاد بالقائمة
    expect(r.trashCount).toBe(1);                     // انحط بسلة المهملات مرة وحدة
  });
  test('دوفي بلا دفعة → وصل بلا دفعات والباقي 100,000', async ({ page }) => {
    const r = await run(page, 0);
    expect(r.rPays).toEqual([]); expect(r.rRemaining).toBe(100000); expect(r.after).toBe(r.before);
  });
  test('دوفي مدفوع بالكامل → الوصل مدفوع بالكامل والباقي 0', async ({ page }) => {
    const r = await run(page, 100000);
    expect(r.rPays.length).toBe(1); expect(r.rRemaining).toBe(0); expect(r.vPays).toEqual([]); expect(r.after).toBe(r.before);
  });
});

test('تقرير الدفعات المشكوك فيها: بيلقط التكرار الحقيقي والمشتبه، وما بيعدّل أي بيانات', async ({ page }) => {
  const r = await page.evaluate(() => {
    const R = [
      { id: 'r1', no: 10, name: 'أحمد', total: 100000, remaining: 70000, payments: [{ id: 'P1', date: '2026-10-02', amount: 30000 }] },          // نفس P1 على الدوفي كمان
      { id: 'r2', no: 11, name: 'سمير', total: 50000, remaining: 20000, payments: [{ id: 'P2', date: '2026-10-03', amount: 30000 }] },          // تحويل قديم: انعادت كتابتها
      { id: 'r3', no: 12, name: 'كريم', total: 40000, remaining: 0, payments: [{ id: 'P3', date: '2026-10-05', amount: 20000 }, { id: 'P4', date: '2026-10-05', amount: 20000 }] },
      { id: 'r4', no: 13, name: 'نظيف', total: 10000, remaining: 5000, payments: [{ id: 'P5', date: '2026-10-06', amount: 5000 }] },
      { id: 'r5', no: 14, name: 'غلط بالباقي', total: 10000, remaining: 10000, payments: [{ id: 'P6', date: '2026-10-07', amount: 4000 }] },
    ];
    const I = [
      { id: 'i1', docType: 'simple', no: 'S1', clientName: 'أحمد', ttc: 100000, remaining: 70000, payments: [{ id: 'P1', date: '2026-10-02', amount: 30000 }] },
      { id: 'i2', docType: 'simple', no: 'S2', clientName: 'سمير', ttc: 50000, remaining: 20000, convertedTo: { receiptNo: 11 }, payments: [{ id: 'Q2', date: '2026-10-01', amount: 30000 }] },
    ];
    const H = [...R, ...I].flatMap(d => d.payments.map(p => ({ id: 'h' + p.id + d.id, paymentId: p.id, amount: p.amount, date: p.date, customerName: d.name || d.clientName, docType: d.no && d.clientName ? 'Devis' : 'وصل', docNo: d.no })));
    const snap = JSON.stringify([R, I, H]);
    const out = computePaymentAudit(R, I, H);
    return { out, untouched: snap === JSON.stringify([R, I, H]) };
  });
  expect(r.untouched).toBe(true);
  const has = (lvl, name, rx) => r.out.some(x => x.level === lvl && x.name === name && rx.test(x.why));
  expect(has('مؤكد', 'أحمد', /الدفعة نفسها/)).toBe(true);
  expect(has('مشتبه', 'سمير', /حُوّل إلى الوصل 11/)).toBe(true);
  expect(has('مشتبه', 'كريم', /المبلغ نفسه والتاريخ نفسه مرتين/)).toBe(true);
  expect(has('غير مطابق', 'غلط بالباقي', /الباقي المحفوظ/)).toBe(true);
  expect(r.out.some(x => x.name === 'نظيف')).toBe(false);
  // كل سطر فيه الأعمدة المطلوبة
  for (const x of r.out) for (const k of ['ref', 'name', 'devNo', 'rcpNo', 'amount', 'date', 'why']) expect(x).toHaveProperty(k);
  // الواجهة بتفتح وفيها العناوين المطلوبة
  await page.evaluate(() => { receipts.push({ id: 'ux', no: 90, name: 'س', total: 10, remaining: 0, payments: [{ id: 'D', date: '2026-10-01', amount: 10 }] });
    invoices.push({ id: 'uy', docType: 'simple', no: 'S9', clientName: 'س', ttc: 10, remaining: 0, payments: [{ id: 'D', date: '2026-10-01', amount: 10 }] });
    document.getElementById('btnPaymentAudit').click(); });
  const head = await page.locator('#paymentAuditOverlay').innerText();
  for (const t of ['رقم السجل', 'اسم الزبون', 'رقم الدوفي', 'رقم الوصل', 'قيمة الدفعة', 'تاريخ الدفعة', 'سبب الاشتباه', 'قراءة فقط']) expect(head).toContain(t);
});

test.describe('البحث الشامل', () => {
  const seed = page => page.evaluate(() => {
    document.getElementById('loginScreen').style.display = 'none';
    receipts.push({ id: 'g1', no: 321, name: 'عبد الرحمن بلقاسم', phone: '0550 12 34 56', address: 'الشراقة', date: '2026-10-01', items: [{ qty: 1, desc: 'نافورة موديل F-204 رخام بيج', price: 1, amount: 1 }], total: 1, remaining: 0, payments: [] });
    receipts.push({ id: 'g2', no: 322, name: 'فاطمة الزهراء', phone: '+213 661 00 11 22', address: 'دالي ابراهيم', date: '2026-10-02', items: [{ qty: 1, desc: 'شمينة رخام', price: 1, amount: 1 }], total: 1, remaining: 0, payments: [] });
    invoices.push({ id: 'g3', docType: 'simple', no: 'S0450', date: '2026-10-03', clientName: 'عبدالرحمن بلقاسم', clientPhone: '0550123456', clientAddress: '', items: [{ qty: 1, desc: 'جرن حمام', unit: '', price: 1, amount: 1 }], ttc: 1, remaining: 1, payments: [] });
    priceCategories.push({ id: 'c1', name: 'نوافير' }); priceList.push({ id: 'p1', categoryId: 'c1', type: 'نافورة F-204', measurement: '120 سم', color: 'بيج', price: 90000 });
  });
  const titles = (page, q) => page.evaluate(q => globalSearch(q).map(x => x.type + ':' + x.title), q);

  test('رقم الموديل بيجيب المنتج والوصل المرتبطين فيه', async ({ page }) => {
    await seed(page);
    const r = await titles(page, 'f204');
    expect(r.some(t => t.startsWith('وصل:وصل 321'))).toBe(true);
    expect(r.some(t => t.startsWith('منتج / موديل:'))).toBe(true);
  });
  test('الهاتف بأي كتابة (مسافات، 0 أو 213+، أرقام عربية) بيجيب الوصل والدوفي', async ({ page }) => {
    await seed(page);
    for (const q of ['0550123456', '550 12 34 56', '+213550123456', '٠٥٥٠١٢٣٤٥٦']) {
      const r = await titles(page, q);
      expect(r.some(t => t.includes('وصل 321')), q).toBe(true);
      expect(r.some(t => t.includes('Devis S0450')), q).toBe(true);
    }
    expect((await titles(page, '661001122')).some(t => t.includes('وصل 322'))).toBe(true);
  });
  test('الاسم مع اختلاف المسافات والهمزة، ورقم الدوفي والوصل والعنوان', async ({ page }) => {
    await seed(page);
    const r = await titles(page, 'عبدالرحمن');
    expect(r.some(t => t.includes('وصل 321'))).toBe(true); expect(r.some(t => t.includes('S0450'))).toBe(true);
    expect((await titles(page, 'فاطمه')).some(t => t.includes('وصل 322'))).toBe(true);
    expect((await titles(page, 's0450')).length).toBe(1);
    expect((await titles(page, '٣٢٢')).some(t => t.includes('وصل 322'))).toBe(true);
    expect((await titles(page, 'دالي إبراهيم')).some(t => t.includes('وصل 322'))).toBe(true);
  });
  test('خانة البحث على لوحة التحكم بتعرض النتائج وبتفتح الوصل، وبلا تمرير أفقي على الجوال', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await seed(page);
    await page.click('#gsToggle'); await page.fill('#globalSearchInput', 'بلقاسم');
    await expect(page.locator('#globalSearchResults [data-gs]')).toHaveCount(2);
    await page.locator('#globalSearchResults [data-gs]').first().click();
    await expect(page.locator('#viewReceiptOverlay.show, #viewInvoiceOverlay.show')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  });
});

test('لوحة «زبائن واتساب» ملغاة من الصفحة الرئيسية (في قسم «زبائن» بيكفي)', async ({ page }) => {
  expect(await page.locator('#waPanel').count()).toBe(0);
});

test('البيان بجدول الوصولات: الصف يبقى سطراً واحداً، والتفاصيل في لوحة بعرض الجدول (كمبيوتر) أو نافذة سفلية (هاتف)', async ({ page }) => {
  for (const w of [1920, 1366, 390]) {
    await page.setViewportSize({ width: w, height: 900 });
    const r = await page.evaluate(async () => {
      const wait = () => new Promise(res => setTimeout(res, 120));
      document.getElementById('loginScreen').style.display = 'none';
      if (!receipts.some(x => x.id === 'RD1')) receipts.push({ id: 'RD1', no: 100, name: 'زبون تفاصيل', phone: '0551000000', date: '2026-12-01', items: [{ qty: 1, desc: 'رخام كرارة '.repeat(30), price: 175000, amount: 175000 }], total: 175000, remaining: 100000, payments: [] });
      renderAllViews(); document.querySelector('.nav-item[data-view="customers"]').click(); await wait();
      const find = () => [...document.querySelectorAll('#receiptsTableWrap tbody tr.rd-can')].find(t => t.textContent.includes('زبون تفاصيل'));
      const h1 = find().getBoundingClientRect().height;
      find().querySelector('.details-wrap').click(); await wait();
      const h2 = find().getBoundingClientRect().height;
      const box = document.querySelector('#rdSheet .rd, tr.rd-row .rd');
      const out = { h1, h2, sheet: !!document.getElementById('rdSheet'), text: box.textContent, width: box.getBoundingClientRect().width };
      renderReceiptsTable(); await wait();
      out.kept = !!document.querySelector('#rdSheet .rd, tr.rd-row .rd');
      const urls = [], real = window.openWA; const texts = []; window.openWA = (p, t) => { urls.push(p); texts.push(t); };
      [...document.querySelectorAll('#rdSheet .rd button, tr.rd-row .rd button')].find(b => b.textContent === 'واتساب')?.click();
      // وصل بلا رقم: الزر يبقى ظاهراً ويفتح واتساب لاختيار المحادثة
      const rec = receipts.find(x => x.id === 'RD1'), saved = rec.phone; rec.phone = '';
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); renderReceiptsTable(); await wait();
      find().querySelector('.details-wrap').click(); await wait();
      [...document.querySelectorAll('#rdSheet .rd button, tr.rd-row .rd button')].find(b => b.textContent === 'واتساب')?.click();
      rec.phone = saved;
      window.openWA = real; out.wa = urls[0]; out.noPhone = urls[1]; out.msg = texts[0];
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      out.closed = !document.querySelector('#rdSheet, tr.rd-row');
      return out;
    });
    expect(r.h2, 'w ' + w).toBe(r.h1);
    expect(r.sheet, 'w ' + w).toBe(w <= 700);
    expect(r.width, 'w ' + w).toBeGreaterThan(w <= 700 ? 340 : 700);
    expect(r.text).toContain('المدفوع75.000 دج');
    expect(r.kept && r.closed, 'w ' + w).toBe(true);
    if (w > 700) {
      expect(r.wa).toBe('213551000000');
      expect(r.noPhone).toBe('');
      expect(r.msg).toContain('وصل رقم 100');
      expect(r.msg).toContain('الباقي: 100.000 دج');
    }
  }
});

test('عرض الوصل على الجوال (390): الورقة والأزرار و× كلها جوّا الشاشة، بلا تحريك يمين/يسار', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const r = await page.evaluate(() => {
    document.getElementById('loginScreen').style.display = 'none';
    receipts.push({ id: 'mob1', no: 52, name: 'ابراهيم', phone: '0557004615', address: 'بوزريعة', date: '2026-10-01', items: [{ qty: 1, desc: 'رفوف رخام احمر', price: 75000, amount: 75000 }], total: 75000, remaining: 65000, payments: [{ id: 'p1', amount: 10000, date: '2026-10-01' }] });
    viewReceipt('mob1');
    const W = document.documentElement.clientWidth, o = document.getElementById('viewReceiptOverlay');
    const out = [...o.querySelectorAll('.modal *')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.right > W + 1 || b.left < -1); }).length;
    return { out, page: document.documentElement.scrollWidth - innerWidth };
  });
  expect(r.out).toBe(0);
  expect(r.page).toBeLessThanOrEqual(1);
});

test('جاهز للتسليم: أزرق بدل «متأخر»، وبعد الموعد بيعدّ تأخر الزبون عن الاستلام، والتسليم بيلغيه', async ({ page }) => {
  const r = await page.evaluate(() => {
    const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return localDate(x); };
    const base = { phone: '', items: [{ qty: 1, desc: 'جرن', price: 1, amount: 1 }], total: 1, remaining: 0, payments: [] };
    const lateOurs = deliveryCell({ ...base, date: d(-30), duration: '20' });                                 // متأخر علينا
    const readyEarly = deliveryCell({ ...base, date: d(-5), duration: '20', ready: true, readyDate: d(-1) });   // جاهز قبل الموعد
    const readyLate = deliveryCell({ ...base, date: d(-30), duration: '20', ready: true, readyDate: d(-15) });  // الموعد قبل 10 أيام
    const readyAfter = deliveryCell({ ...base, date: d(-30), duration: '10', ready: true, readyDate: d(-4) });  // جهز بعد الموعد بـ4 أيام
    const deliv = deliveryCell({ ...base, date: d(-30), duration: '10', ready: true, readyDate: d(-4), delivered: true });
    return { lateOurs, readyEarly, readyLate, readyAfter, deliv };
  });
  expect(r.lateOurs).toContain('تأخر 10 يوم');
  expect(r.readyEarly).toContain('جاهز للتسليم'); expect(r.readyEarly).not.toContain('متأخر');
  expect(r.readyLate).toContain('متأخر 10 يوم'); expect(r.readyLate).toContain('#2D6FA3');
  expect(r.readyAfter).toContain('متأخر 4 يوم');
  expect(r.deliv).toContain('تم التسليم');
});


// ---- تعديلات 2026-11-06 ----
test('خانات المبالغ: فواصل الآلاف وانت عم تكتب، والقيمة المحسوبة صافية', async ({ page }) => {
  const r = await page.evaluate(() => { document.getElementById('loginScreen').style.display = 'none'; openReceiptModal(null); newPaymentRow(); return true; });
  const pm = page.locator('#paymentsBody .pm-amount').last();
  await pm.click(); await pm.fill(''); await page.keyboard.type('1500000');
  expect(await pm.inputValue()).toBe('1,500,000');
  expect(await pm.evaluate(e => e.value)).toBe('1500000');
  const pr = page.locator('#itemsBody .it-price').first();
  await pr.click(); await page.keyboard.type('٢٥٠٠٠');
  expect(await pr.inputValue()).toBe('25,000');
  // تعديل بالنص: المؤشر بيضل بمكانه
  await pm.evaluate(e => { e.focus(); e.setSelectionRange(1, 1); }); await page.keyboard.type('2');
  expect(await pm.inputValue()).toBe('12,500,000');
  // تعبئة من الكود (تعديل وصل قديم) بتطلع بفواصل
  await page.evaluate(() => { document.getElementById('rcpDiscount').value = 30000; });
  expect(await page.locator('#rcpDiscount').inputValue()).toBe('30,000');
});

test('تعديل دفعة أو سعر بالوصل بيتعدّل بسجل الدفعات ولوحة التحكم والتقارير', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const rc = { id: 'sy1', no: 901, name: 'زبون مزامنة', date: '2026-11-01', items: [{ qty: 1, desc: 'جرن', price: 100000, amount: 100000 }], total: 100000, remaining: 40000, payments: [{ id: 'syp1', date: '2026-11-01', amount: 60000 }] };
    receipts.push(rc);
    paymentHistory.push({ id: 'h1', paymentId: 'syp1', amount: 60000, date: '2026-11-01', customerName: 'زبون مزامنة', docNo: 901, docType: 'وصل' },
                        { id: 'h2', paymentId: 'syp1', amount: 60000, date: '2026-11-01', customerName: 'زبون مزامنة', docNo: 901, docType: 'وصل' }); // مكررة
    receipts[receipts.length - 1] = { ...rc, payments: [{ id: 'syp1', date: '2026-11-01', amount: 75000 }], remaining: 25000 };
    saveReceipts();
    await new Promise(res => setTimeout(res, 700));
    const h = paymentHistory.filter(x => x.paymentId === 'syp1');
    return { n: h.length, amt: h[0] && h[0].amount, income: document.getElementById('statIncome').textContent, col: document.getElementById('repTotalCollected').textContent };
  });
  expect(r.n).toBe(1);
  expect(r.amt).toBe(75000);
  expect(num(r.income)).toBe(75000);
  expect(num(r.col)).toBe(75000);
});

test('أزرار الوصل بسطر أفقي، وتقارير الزبائن بلا تحريك يمين/يسار', async ({ page }) => {
  for (const w of [1366, 1024, 390]) {
    await page.setViewportSize({ width: w, height: 900 });
    const r = await page.evaluate(() => {
      document.getElementById('loginScreen').style.display = 'none';
      if (!receipts.some(x => x.id === 'lay1')) for (let i = 1; i < 5; i++) {
        const mk = d => ({ id: 'lay' + i + d, no: 500 + i + (d ? 10 : 0), name: 'زبون طويل الاسم عبد الرحمن ' + i, phone: '0550123456', date: '2026-10-02', duration: 15, delivered: d, deliveredDate: d ? '2026-10-20' : '', items: [{ qty: 1, desc: 'رخام كرارا مع تفاصيل طويلة', price: 300000, amount: 300000 }], total: 300000, remaining: 50000, payments: [] });
        receipts.push(mk(false), mk(true));
      }
      document.querySelector('.nav-item[data-view="customers"]').click();
      const acts = [...document.querySelectorAll('#receiptsTableWrap .row-actions')].map(a => { const bs = [...a.querySelectorAll('button')].map(b => Math.round(b.getBoundingClientRect().top)); return new Set(bs).size; });
      document.querySelector('.nav-item[data-view="customer-reports"]').click();
      const wraps = ['deliveryTrackWrap', 'deliveredCustomersWrap'].map(id => { const e = document.getElementById(id); return e.scrollWidth - e.clientWidth; });
      return { acts, wraps, page: document.documentElement.scrollWidth - innerWidth };
    });
    expect(r.acts.every(n => n === 1), 'width ' + w).toBe(true);
    expect(r.wraps, 'width ' + w).toEqual([0, 0]);
    expect(r.page).toBeLessThanOrEqual(1);
  }
});

test('النسخة اليومية الساعة 5: بتصير والبرنامج مفتوح (بلا إعادة تشغيل)، ومرة وحدة باليوم، ونسخة مبارح الفايتة بتنعمل', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const calls = []; window.exportExcelReport = () => calls.push('x'); window.exportRestoreJSON = () => calls.push('j');
    receipts.push({ id: 'bk', no: 1, name: 'a', items: [], total: 0, remaining: 0, payments: [] });
    localStorage.removeItem(dailyBkKey());
    const at = (h, dd) => { const d = new Date(); d.setDate(d.getDate() + (dd || 0)); d.setHours(h, 0, 0, 0); return d; };
    const before5 = dailyBackupDueDay(at(16)), after5 = dailyBackupDueDay(at(17));
    localStorage.setItem(dailyBkKey(), localDate(at(12)));
    const doneToday = dailyBackupDueDay(at(18));
    localStorage.setItem(dailyBkKey(), localDate(at(12, -3)));
    const missed = dailyBackupDueDay(at(9)), yday = localDate(at(9, -1));
    // تشغيل فعلي
    localStorage.setItem(dailyBkKey(), localDate(at(12, -1)));
    const RealDate = Date; const fake = at(17).getTime() + 60000;
    window.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [fake])); } static now() { return fake; } };
    runDailyBackupIfNeeded();
    await new Promise(res => setTimeout(res, 4500));
    runDailyBackupIfNeeded(); await new Promise(res => setTimeout(res, 3500));
    window.Date = RealDate;
    return { before5, after5: !!after5, doneToday, missed, yday, calls: calls.join(''), notice: (settings.auditLog||[]).some(x => x.did === 'system' && /تنزيل النسخة/.test(x.name)) && !document.getElementById('dailyBackupNotice') };
  });
  expect(r.before5).toBe('');
  expect(r.after5).toBe(true);
  expect(r.doneToday).toBe('');
  expect(r.missed).toBe(r.yday);
  expect(r.calls).toBe('xj');
  expect(r.notice).toBe(true);
});

test('الطباعة: إذا الورقة انسكّرت قبل ما تجهز ما بتطلع ورقة فاضية، وCtrl+P بلا ورقة بيطبع الصفحة', async ({ page }) => {
  const r = await page.evaluate(async () => {
    document.getElementById('loginScreen').style.display = 'none';
    // الطباعة الحقيقية مخفية بالاختبار
    let printed = 0; const orig = Window.prototype.print; Window.prototype.print = () => { printed++; };
    window.print(); await new Promise(res => setTimeout(res, 400));
    Window.prototype.print = orig;
    return { printed };
  });
  expect(r.printed).toBe(0);
  await page.evaluate(() => { window.dispatchEvent(new Event('beforeprint')); });
  await page.emulateMedia({ media: 'print' });
  const vis = await page.evaluate(() => getComputedStyle(document.querySelector('.view.active')).visibility + '|' + getComputedStyle(document.querySelector('.app')).display);
  expect(vis).toBe('visible|block');
});

test('حذف دفعة/وصل/مستند/مصروف أو تعديل سعر: القيمة بتتغيّر بكل البرنامج (لوحة التحكم، التقارير، تقرير الشهر، Excel، السجل)', async ({ page }) => {
  const r = await page.evaluate(async () => {
    document.getElementById('loginScreen').style.display = 'none';
    window.confirm = () => true;
    const wait = ms => new Promise(res => setTimeout(res, ms));
    // معاملات السحابة (بلا نت بالاختبار): بتتطبّق على البيانات المحلية
    window.saveReceiptsTx = async f => { receipts = f(receipts); return true; };
    window.saveInvoicesTx = async f => { invoices = f(invoices); return true; };
    const mon = '2026-11';
    receipts.push(
      { id: 'A', no: 801, name: 'زبون A', date: mon + '-01', items: [{ qty: 1, desc: 'جرن', price: 100000, amount: 100000 }], total: 100000, remaining: 30000, payments: [{ id: 'a1', date: mon + '-01', amount: 50000 }, { id: 'a2', date: mon + '-02', amount: 20000 }] },
      { id: 'B', no: 802, name: 'زبون قديم', date: mon + '-03', items: [{ qty: 1, desc: 'درج', price: 40000, amount: 40000 }], total: 40000, remaining: 25000, pay1: 15000 });
    invoices.push(
      { id: 'C', no: 'D-1', docType: 'simple', clientName: 'زبون C', date: mon + '-04', items: [], total: 30000, payments: [{ id: 'c1', date: mon + '-04', amount: 10000 }] },
      { id: 'D', no: 'F-1', docType: 'facture', clientName: 'زبون D', date: mon + '-05', items: [], total: 60000, ttc: 60000, payments: [{ id: 'd1', date: mon + '-05', amount: 5000 }] });
    expenses.push({ id: 'E', date: mon + '-06', desc: 'نقل', category: 'نقل', amount: 4000 });
    paymentHistory.push({ id: 'hB', amount: 15000, date: mon + '-03', customerName: 'زبون قديم', docType: 'وصل', docNo: 802 });
    saveReceipts(); await wait(700);
    const xl = () => { let rows; const o = window.buildXlsx; window.buildXlsx = (rs, w) => { rows = rs; return new Blob(['x']); }; const oc = URL.createObjectURL; URL.createObjectURL = () => 'blob:x';
      HTMLAnchorElement.prototype.click = function () {}; exportExcelReport(true); window.buildXlsx = o; URL.createObjectURL = oc;
      const row = rows.find(x => x && x.cells && x.cells[0] && x.cells[0].v === 'الدخل (المقبوضات فعلياً)'); return row.cells[1].v; };
    const inMon = d => String(d || '').slice(0, 7) === mon;
    const snap = () => ({ dash: document.getElementById('statIncome').textContent, rep: document.getElementById('repTotalCollected').textContent,
      month: totalPaidAll(inMon), xl: xl(), exp: document.getElementById('statExpenses').textContent, inv: document.getElementById('repTotalInvoiced').textContent,
      hist: paymentHistory.filter(h => ['زبون A', 'زبون قديم', 'زبون C', 'زبون D'].includes(h.customerName)).reduce((s, h) => s + h.amount, 0) });
    const out = { start: snap() };
    // 1) حذف دفعة من الوصل + تعديل السعر
    receipts = receipts.map(x => x.id === 'A' ? { ...x, items: [{ qty: 1, desc: 'جرن', price: 120000, amount: 120000 }], total: 120000, payments: [x.payments[0]], remaining: 70000 } : x);
    saveReceipts(); await wait(700); out.editA = snap();
    // 2) حذف وصل قديم (دفعته بلا رقم)
    await deleteReceipt('B'); await wait(700); out.delB = snap();
    // 3) حذف دفعة من سجل الدفعات بالتقارير (Devis)
    const hc = paymentHistory.find(h => h.paymentId === 'c1'); await deletePaymentHistoryEntry(hc.id); await wait(700); out.delC = snap();
    out.cPays = invoices.find(i => i.id === 'C').payments.length;
    // 4) إلغاء الفاتورة
    await deleteInvoice('D'); await wait(700); out.cancelD = snap();
    // 5) حذف مصروف
    const e0 = document.getElementById('statExpenses').textContent; await deleteExpense('E'); await wait(700); out.delE = [e0, document.getElementById('statExpenses').textContent];
    return out;
  });
  const n = s => num(s);
  const all = s => [n(s.dash), n(s.rep), s.month, s.xl, s.hist];
  expect(all(r.start)).toEqual([100000, 100000, 100000, 100000, 100000]);
  expect(all(r.editA)).toEqual([80000, 80000, 80000, 80000, 80000]);
  expect(n(r.editA.inv) - n(r.start.inv)).toBe(20000);
  expect(all(r.delB)).toEqual([65000, 65000, 65000, 65000, 65000]);
  expect(all(r.delC)).toEqual([55000, 55000, 55000, 55000, 55000]);
  expect(r.cPays).toBe(0);
  expect(all(r.cancelD)).toEqual([50000, 50000, 50000, 50000, 50000]);
  expect(n(r.delE[0]) - n(r.delE[1])).toBe(4000);
});

test('البحث بالتاريخ: يوم.شهر.سنة (20.01.2026) بكل خانات البحث والبحث الشامل', async ({ page }) => {
  await page.evaluate(() => {
    document.getElementById('loginScreen').style.display = 'none';
    receipts.push({ id: 'dt1', no: 701, name: 'زبون تاريخ', date: '2026-01-20', delivered: true, deliveredDate: '2026-02-03', items: [{ qty: 1, desc: 'جرن', price: 1000, amount: 1000 }], total: 1000, remaining: 0, payments: [{ id: 'dtp', date: '2026-01-20', amount: 1000 }] },
                  { id: 'dt2', no: 702, name: 'زبون تاني', date: '2026-01-21', items: [{ qty: 1, desc: 'درج', price: 1000, amount: 1000 }], total: 1000, remaining: 1000, payments: [] });
    paymentHistory.push({ id: 'dth', paymentId: 'dtp', date: '2026-01-20', amount: 1000, customerName: 'زبون تاريخ', docNo: 701, docType: 'وصل' });
    document.querySelector('.nav-item[data-view="customer-reports"]').click();
  });
  const dd = page.locator('#deliveredCustomerDate');
  await dd.click(); await page.keyboard.type('20012026');
  expect(await dd.inputValue()).toBe('20.01.2026');
  expect(await dd.evaluate(e => e.value)).toBe('2026-01-20');
  expect(await page.locator('#deliveredCustomersWrap').innerText()).toContain('زبون تاريخ');
  await dd.fill(''); await dd.click(); await page.keyboard.type('21012026');
  expect(await page.locator('#deliveredCustomersWrap').innerText()).not.toContain('زبون تاريخ');
  const r = await page.evaluate(() => {
    const ph = document.getElementById('paymentHistoryFrom'); ph.value = '2026-01-20';
    const shown = ph.ownerDocument && Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').get.call(ph);
    const gs = globalSearch('20.01.2026').map(x => x.title).join('|');
    const gs2 = globalSearch('20/1/2026').length;
    return { shown, gs, gs2, part: dmyMatch('20.01', '2026-01-20'), no: dmyMatch('01.20.2026', '2026-01-20') };
  });
  expect(r.shown).toBe('20.01.2026');
  expect(r.gs).toContain('زبون تاريخ'); expect(r.gs).not.toContain('زبون تاني');
  expect(r.gs2).toBeGreaterThan(0);
  expect(r.part).toBe(true); expect(r.no).toBe(false);
  await page.evaluate(() => document.querySelector('.nav-item[data-view="customers"]').click());
  await page.locator('#customerSearch').fill('21.01.2026');
  const t = await page.locator('#receiptsTableWrap').innerText();
  expect(t).toContain('زبون تاني');
});

test('لوحة التحكم: زر «عرض» بالمبالغ المتبقية، الزبائن المستلمين وعليهم دين، وآخر الحركات', async ({ page }) => {
  const r = await page.evaluate(() => {
    document.getElementById('loginScreen').style.display = 'none';
    receipts.push({ id: 'vw1', no: 951, name: 'زبون عرض', date: '2026-01-20', delivered: true, deliveredDate: '2026-02-01', items: [{ qty: 1, desc: 'جرن', price: 9000, amount: 9000 }], total: 9000, remaining: 4000, payments: [{ id: 'vwp', date: '2026-01-20', amount: 5000 }] });
    expenses.push({ id: 'vwe', date: '2026-01-21', desc: 'مصروف عرض', category: 'نقل', amount: 100 });
    renderDashboard();
    const btn = id => [...document.querySelectorAll('#' + id + ' button')].filter(b => /عرض/.test(b.textContent));
    const out = { due: btn('dueList').length, deliv: btn('deliveredDueList').length, recent: btn('recentList').length };
    btn('deliveredDueList')[0].click();
    out.view = document.getElementById('viewReceiptOverlay').classList.contains('show') && document.getElementById('receiptPrintArea').innerText.includes('زبون عرض');
    document.getElementById('viewReceiptOverlay').classList.remove('show');
    btn('recentList').find(b => /مصروف/.test(b.title)).click();
    out.exp = document.getElementById('expenseOverlay').classList.contains('show');
    return out;
  });
  expect(r.due).toBeGreaterThan(0); expect(r.deliv).toBeGreaterThan(0); expect(r.recent).toBeGreaterThan(1);
  expect(r.view).toBe(true); expect(r.exp).toBe(true);
});

test('الـ Facture بتطلع مع الزبائن والوصولات (TTC)، والقسم التاني اسمه «عروض الأسعار»، والتسليم والتقارير بيحسبوها', async ({ page }) => {
  const r = await page.evaluate(async () => {
    document.getElementById('loginScreen').style.display = 'none';
    const wait = ms => new Promise(res => setTimeout(res, ms));
    const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return localDate(x); };
    invoices.push(
      { id: 'FX', docType: 'facture', no: 'F001/2026', date: d(-10), delay: '30 jours', clientName: 'اللجنة الدينية', items: [{ qty: 1, desc: 'تغليف رخام', price: 1000000, amount: 1000000 }], ht: 1000000, tva: 190000, ttc: 1190000, payments: [{ id: 'fxp', date: d(-5), amount: 190000 }], paid: 190000, remaining: 1000000 },
      { id: 'DV', docType: 'simple', no: 'D020/2026', date: d(-2), clientName: 'زبون عرض', items: [], ttc: 5000, payments: [], remaining: 5000 },
      { id: 'FC', docType: 'facture', no: 'F002/2026', date: d(-2), clientName: 'ملغاة', cancelled: true, items: [], ttc: 7000, payments: [], remaining: 7000 });
    const before = { inv: document.getElementById('repTotalInvoiced').textContent };
    renderAllViews();
    const rcpTxt = document.getElementById('receiptsTableWrap').innerText;
    const invTxt = document.getElementById('invoicesTableWrap').innerText;
    const heading = [...document.querySelectorAll('#view-customers h2, #view-customers #quotesBox > summary')].map(h => h.textContent).join('|');
    const btn = document.getElementById('btnNewInvoice').textContent.trim();
    const track = document.getElementById('deliveryTrackWrap').innerText;
    const due = document.getElementById('dueList').innerText;
    const rep = { inv: document.getElementById('repTotalInvoiced').textContent, due: document.getElementById('repTotalDue').textContent };
    // تعديل: تم التسليم
    editInvoice('FX');
    const wrapShown = getComputedStyle(document.getElementById('invDeliveredWrap')).display !== 'none';
    document.getElementById('invDelivered').checked = true;
    await buildAndSaveInvoiceFromForm(); await wait(600);
    const fx = invoices.find(i => i.id === 'FX');
    const deliv = document.getElementById('deliveredCustomersWrap').innerText;
    const ddue = document.getElementById('deliveredDueList').innerText;
    const rcpAfter = document.getElementById('receiptsTableWrap').innerText;
    // الملغاة بتضل ملغاة بعد التعديل
    editInvoice('FC'); await buildAndSaveInvoiceFromForm(); await wait(300);
    const fcCancelled = invoices.find(i => i.id === 'FC').cancelled;
    return { rcpTxt, invTxt, heading, btn, track, due, rep, wrapShown, fxDelivered: fx.delivered && !!fx.deliveredDate, deliv, ddue, rcpAfter, fcCancelled };
  });
  expect(r.rcpTxt).toContain('اللجنة الدينية'); expect(r.rcpTxt).toContain('F001/2026'); expect(r.rcpTxt).toContain('1.190.000');
  expect(r.rcpTxt).not.toContain('زبون عرض');
  expect(r.invTxt).toContain('زبون عرض'); expect(r.invTxt).not.toContain('اللجنة الدينية'); expect(r.invTxt).toContain('ملغاة');
  expect(r.heading).toContain('عروض الأسعار'); expect(r.heading).not.toContain('الفواتير');
  expect(r.btn).toBe('عرض سعر جديد');
  expect(r.track).toContain('اللجنة الدينية'); expect(r.track).toContain('30 يوم');
  expect(r.due).toContain('اللجنة الدينية'); expect(r.due).toContain('1.000.000');
  expect(num(r.rep.inv)).toBe(1190000); expect(num(r.rep.due)).toBe(1000000);
  expect(r.wrapShown).toBe(true); expect(r.fxDelivered).toBe(true);
  expect(r.deliv).toContain('اللجنة الدينية'); expect(r.ddue).toContain('اللجنة الدينية');
  // مسلَّمة وعليها دين (1.000.000) → بتضل بالقائمة الرئيسية لحد ما تتسدّد
  expect(r.rcpAfter).toContain('اللجنة الدينية'); expect(r.rcpAfter).toContain('عليه دين');
  expect(r.fcCancelled).toBe(true);
});

test('اسم الزبون سطر واحد أفقي بكل الجداول، والجدول بيساع الصفحة', async ({ page }) => {
  for (const w of [1920, 1366, 1024, 390]) {
    await page.setViewportSize({ width: w, height: 900 });
    const r = await page.evaluate(() => {
      document.getElementById('loginScreen').style.display = 'none';
      if (!invoices.some(i => i.id === 'NMF')) {
        invoices.push({ id: 'NMF', docType: 'facture', no: 'F009/2026', date: '2026-11-06', delay: '45 jours', clientName: 'اللجنة الدينية لمسجد ابي ذر الغفاري', clientPhone: '0662161580', items: [{ qty: 1, desc: 'عامود مدور — قطع لصق — قطر 65 سم', price: 1, amount: 1 }], ttc: 14470495.2, payments: [], remaining: 14470495.2 });
        receipts.push({ id: 'NM1', no: 76, name: 'eurl hd travaux et service', phone: '0561775118', date: '2026-10-20', duration: 10, delivered: true, deliveredDate: '2026-10-30', items: [{ qty: 1, desc: 'مجسم', price: 1, amount: 1 }], total: 2355000, remaining: 1155000, payments: [] });
      }
      renderAllViews();
      const out = {};
      for (const v of ['customers', 'customer-reports', 'dashboard']) {
        document.querySelector(`.nav-item[data-view="${v}"]`).click();
        const tds = [...document.querySelectorAll('#view-' + v + ' td.rt-name')].filter(td => td.offsetParent);
        const lh = tds.map(td => { const n = td.querySelector('.nm'); return n ? Math.round(n.getBoundingClientRect().height) : 99; });
        const over = [...document.querySelectorAll('#view-' + v + ' table.rt-cards')].filter(t => t.offsetParent).map(t => Math.round(t.getBoundingClientRect().width - t.parentElement.clientWidth));
        out[v] = { n: tds.length, maxH: Math.max(0, ...lh), over: Math.max(0, ...over) };
      }
      return out;
    });
    for (const [v, x] of Object.entries(r)) {
      expect(x.n, v + ' ' + w).toBeGreaterThan(0);
      expect(x.maxH, v + ' ' + w).toBeLessThan(30);
      expect(x.over, v + ' ' + w).toBeLessThanOrEqual(1);
    }
  }
});

test('إزالة الرسمة من الوصل: النوع والتفاصيل والسعر بيضلوا، ورسمة جديدة بعدين ما بتمسحهم', async ({ page }) => {
  const r = await page.evaluate(async () => {
    document.getElementById('loginScreen').style.display = 'none';
    receipts.push({ id: 'MDR', no: 990, name: 'زبون رسمة', date: '2026-11-06', items: [{ qty: 1, desc: 'نافورة — قطر 120 سم', price: 250000, amount: 250000, md: 1 }, { qty: 2, desc: 'جرن', price: 1000, amount: 2000 }],
      total: 252000, remaining: 252000, payments: [], mirsamDrawing: { kind: 'pure', title: 'نافورة', img: 'data:image/png;base64,iVBORw0KGgo=' } });
    editReceipt('MDR'); await new Promise(res => setTimeout(res, 300));
    const del = document.querySelector('#receiptOverlay [data-mirsam-del]');
    const had = !!del; if (del) del.click();
    await buildAndSaveReceiptFromForm(); await new Promise(res => setTimeout(res, 300));
    const rc = receipts.find(x => x.id === 'MDR');
    return { had, items: rc.items.map(i => [i.desc, i.price, i.md || 0]), drawing: !!rc.mirsamDrawing };
  });
  expect(r.had).toBe(true);
  expect(r.items).toEqual([['نافورة — قطر 120 سم', 250000, 0], ['جرن', 1000, 0]]);
  expect(r.drawing).toBe(false);
});

test('كل كتابة بالجدول سطر أفقي («جاهز — متأخر» كمان)، وكبسة على الاسم أو البيان بتعرض الباقي', async ({ page }) => {
  for (const w of [1920, 1366, 1280, 390]) {
    await page.setViewportSize({ width: w, height: 900 });
    const r = await page.evaluate(() => {
      document.getElementById('loginScreen').style.display = 'none';
      const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return localDate(x); };
      if (!receipts.some(x => x.id === 'HZ1')) receipts.push(
        { id: 'HZ1', no: 66, name: 'اللجنة الدينية لمسجد ابي ذر الغفاري', phone: '0551387142', date: d(-30), duration: 10, ready: true, readyDate: d(-15), items: [{ qty: 1, desc: 'جرن مدور 40 سم جهة حائط بدون نحت للوزات ارتفاع 90', price: 1, amount: 1 }], total: 60000, remaining: 50000, payments: [] },
        { id: 'HZ2', no: 76, name: 'eurl hd travaux et service', phone: '0561775118', date: d(-20), duration: 10, items: [{ qty: 1, desc: 'مجسم', price: 1, amount: 1 }], total: 2355000, remaining: 1155000, payments: [] });
      renderAllViews(); document.querySelector('.nav-item[data-view="customers"]').click();
      const wrap = document.getElementById('receiptsTableWrap'), t = wrap.querySelector('table');
      const row = [...t.querySelectorAll('tbody tr')].find(tr => tr.textContent.includes('جاهز'));
      const cells = [...row.cells].filter(td => !td.classList.contains('rt-actions'));
      const lineH = parseFloat(getComputedStyle(row.cells[0]).lineHeight) || 22;
      const tall = cells.filter(td => { const kids = td.querySelectorAll('.nm, .details-wrap'); const el = kids[0] || td.firstElementChild || td; const range = document.createRange(); range.selectNodeContents(el); return range.getBoundingClientRect().height > lineH * 1.6; }).map(td => td.textContent.trim().slice(0, 25));
      const nm = row.querySelector('td.rt-name .nm'); const h1 = nm.getBoundingClientRect().height, w1 = nm.scrollWidth > nm.clientWidth;
      nm.click(); const h2 = nm.getBoundingClientRect().height, open = nm.classList.contains('expanded'); nm.click();
      const dw = row.querySelector('.details-wrap'); dw.click(); const dOpen = dw.classList.contains('expanded'); dw.click();
      return { tall, truncated: w1, open, grew: h2 > h1, dOpen, over: Math.round(t.getBoundingClientRect().width - wrap.clientWidth) };
    });
    expect(r.tall, 'w ' + w).toEqual([]);
    expect(r.over, 'w ' + w).toBeLessThanOrEqual(1);
    expect(r.open && r.dOpen, 'w ' + w).toBe(true);
    if (r.truncated) expect(r.grew, 'w ' + w).toBe(true);
  }
});


// ---- تعديلات 2026-11-09: حالة العمل بالوصولات (نفس حالات طلبيات المعمل، للشاشة بس) ----
test('حالة العمل: عمود بالزبائن والوصولات بحالات الطلبيات، بتتغيّر من الجدول والفورم، وما بتطلع بالطباعة', async ({ page }) => {
  const r = await page.evaluate(async () => {
    document.getElementById('loginScreen').style.display = 'none';
    window.confirm = () => true;
    window.saveReceiptsTx = async f => { receipts = f(receipts); return true; };
    window.saveInvoicesTx = async f => { invoices = f(invoices); return true; };
    const base = { phone: '', date: localDate(), duration: '10', items: [{ qty: 1, desc: 'جرن', price: 1, amount: 1 }], total: 1, remaining: 1, payments: [] };
    receipts.push({ ...base, id: 'W1', no: 901, name: 'زبون جديد' }, { ...base, id: 'W2', no: 902, name: 'زبون جاهز', ready: true, readyDate: localDate() });
    invoices.push({ id: 'WF', no: 'F-9', docType: 'facture', clientName: 'فاتورة', date: localDate(), delay: '10 jours', items: [], total: 5, ttc: 5, payments: [] });
    renderAllViews(); document.querySelector('.nav-item[data-view="customers"]').click();
    const wrap = document.getElementById('receiptsTableWrap');
    const heads = [...wrap.querySelectorAll('thead th')].map(t => t.textContent.trim());
    const chipOf = id => wrap.querySelector(`.ws-chip[data-ws-id="${id}"]`);
    const before = { w1: chipOf('W1').textContent.trim(), w2: chipOf('W2').textContent.trim(), wf: chipOf('WF').textContent.trim() };
    // من الجدول: «قيد التنفيذ»
    chipOf('W1').click();
    const menuItems = [...document.querySelectorAll('.ws-menu [data-ws-set]')].map(b => b.textContent.trim());
    document.querySelector('.ws-menu [data-ws-set="قيد التنفيذ"]').click();
    await new Promise(res => setTimeout(res, 50));
    const w1 = receipts.find(x => x.id === 'W1');
    const afterRun = { st: w1.workStatus, log: (w1.workLog || []).length, chip: chipOf('W1').textContent.trim() };
    // «تم التسليم» بيعلّم الوصل مسلَّم (بينتقل لقائمة تم تسليمهم)
    await applyRowWorkStatus('rcp', 'W2', 'تم التسليم');
    const w2 = receipts.find(x => x.id === 'W2');
    const delivered = { d: w2.delivered, dd: !!w2.deliveredDate, ready: w2.ready, gone: !chipOf('W2') };
    // الـ Facture كمان
    await applyRowWorkStatus('inv', 'WF', 'جاهزة للاستلام');
    const wf = invoices.find(x => x.id === 'WF');
    // الفورم: القائمة بتطلع بالحالة الحالية وبتحرّك خانتي جاهز/تسليم المخفيين
    editReceipt('W1');
    const sel = document.getElementById('rcpWorkStatus');
    const formVal = sel.value;
    sel.value = 'جاهزة للاستلام'; sel.dispatchEvent(new Event('change'));
    const boxes = { ready: document.getElementById('rcpReady').checked, deliv: document.getElementById('rcpDelivered').checked };
    document.getElementById('receiptOverlay').classList.remove('show');
    // الطباعة: ما في أي ذكر لحالة العمل
    viewReceipt('W1');
    const printTxt = document.getElementById('receiptPrintArea').textContent;
    return { heads, before, menuItems, afterRun, delivered, wf: { ready: wf.ready, st: wf.workStatus }, formVal, boxes,
      printHas: ['قيد التنفيذ', 'حالة العمل', 'بدون تنفيذ'].filter(t => printTxt.includes(t)) };
  });
  expect(r.heads).toContain('حالة العمل');
  expect(r.before).toEqual({ w1: 'بدون تنفيذ', w2: 'جاهزة للاستلام', wf: 'بدون تنفيذ' });
  expect(r.menuItems).toEqual(['بدون تنفيذ', 'قيد التنفيذ', 'تم التنفيذ', 'جاهزة للاستلام', 'تم التسليم']);
  expect(r.afterRun).toEqual({ st: 'قيد التنفيذ', log: 1, chip: 'قيد التنفيذ' });
  // عليه دين (الباقي 1) → بيضل بالقائمة الرئيسية مع «عليه دين»
  expect(r.delivered).toEqual({ d: true, dd: true, ready: false, gone: false });
  expect(r.wf).toEqual({ ready: true, st: 'جاهزة للاستلام' });
  expect(r.formVal).toBe('قيد التنفيذ');
  expect(r.boxes).toEqual({ ready: true, deliv: false });
  expect(r.printHas).toEqual([]);
});

test('حالة العمل مع طلبية المعمل: التغيير من الوصل بيغيّر الطلبية، وتغيير المعمل بيغيّر الوصل (وطلبية قديمة ما بترجّع وصل لورا)', async ({ page }) => {
  test.skip(await page.evaluate(() => FS_DOC === 'factory'), 'الطلبيات بتنبعت من وصولات المعرض بس');
  const r = await page.evaluate(async () => {
    document.getElementById('loginScreen').style.display = 'none';
    window.confirm = () => true;
    window.saveReceiptsTx = async f => { receipts = f(receipts); return true; };
    const base = { phone: '', date: localDate(), duration: '10', items: [], total: 1, remaining: 1, payments: [] };
    receipts.push({ ...base, id: 'J1', no: 911, name: 'مربوط' }, { ...base, id: 'J2', no: 912, name: 'قديم', ready: true, readyDate: localDate() });
    const now = Date.now();
    const jobs = [
      { id: 'job1', no: 5, rcpId: 'J1', status: 'بدون تنفيذ', cust: { name: 'مربوط' }, log: [] },
      { id: 'job2', no: 6, rcpId: 'J2', status: 'قيد التنفيذ', cust: { name: 'قديم' }, log: [{ at: now - 86400000, txt: 'الحالة: قيد التنفيذ' }] }];
    window.__ordersJobs = jobs;
    window.__jobForRow = row => jobs.find(j => j.rcpId === row.id) || null;
    const pushed = [];
    window.__setJobStatus = async (id, v) => { pushed.push([id, v]); const j = jobs.find(x => x.id === id); j.status = v; j.log.push({ at: Date.now() + 5, txt: 'الحالة: ' + v }); return true; };
    // من الوصل → الطلبية
    await applyRowWorkStatus('rcp', 'J1', 'قيد التنفيذ');
    // المعمل خلّص الطلبية بعدين → الوصل بيصير «تم التنفيذ»
    await new Promise(res => setTimeout(res, 20));
    jobs[0].status = 'تم التنفيذ'; jobs[0].log.push({ at: Date.now() + 1000, txt: 'الحالة: تم التنفيذ' });
    await syncWorkFromJobs();
    const j1 = receipts.find(x => x.id === 'J1'), j2 = receipts.find(x => x.id === 'J2');
    renderAllViews(); document.querySelector('.nav-item[data-view="customers"]').click();
    const chip = document.querySelector('.ws-chip[data-ws-id="J1"]');
    return { pushed, j1: j1.workStatus, j2: { ready: j2.ready, st: rowWorkStatus(j2) }, chip: chip.textContent.trim(), linked: !!chip.querySelector('.ws-ord') };
  });
  expect(r.pushed).toEqual([['job1', 'قيد التنفيذ']]);
  expect(r.j1).toBe('تم التنفيذ');
  expect(r.j2).toEqual({ ready: true, st: 'جاهزة للاستلام' });
  expect(r.chip).toContain('تم التنفيذ');
  expect(r.linked).toBe(true);
});

test('الإعدادات: النسخة الاحتياطية وسلة المهملات والطلبيات مطوية، وتاريخ آخر نسخة بيبيّن وهي مطوية، والطلبية حمرا بعد يومين افتراضياً', async ({ page }) => {
  const r = await page.evaluate(() => {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.getElementById('view-settings').classList.add('active');
    const shown = el => !!el && getComputedStyle(el).display !== 'none';
    const out = { collapsed: {}, late: null };
    for (const id of ['backupPanel', 'trashPanel', 'ordersSettingsPanel']) out.collapsed[id] = document.getElementById(id).classList.contains('collapsed');
    settings.lastCloudBackupAt = '2026-11-10T10:02:44Z'; updateCloudBackupLabel();
    const sum = document.querySelector('#backupPanel > .when-collapsed');
    out.sumShown = shown(sum); out.sumText = sum.textContent;
    out.bodyHidden = !shown(document.getElementById('btnExportBackup')) && !shown(document.getElementById('trashWrap'));
    document.querySelector('#backupPanel > .panel-head').click();
    out.opened = shown(document.getElementById('btnExportBackup')) && !shown(sum);
    delete settings.pickupLateDays;
    const d = 864e5, now = Date.now();
    out.late = [window.__orderStatus.pickupLate({ status: 'جاهزة للاستلام', notifiedAt: now - 1 * d }), window.__orderStatus.pickupLate({ status: 'جاهزة للاستلام', notifiedAt: now - 2 * d })];
    return out;
  });
  expect(r.collapsed).toEqual({ backupPanel: true, trashPanel: true, ordersSettingsPanel: true });
  expect(r.sumShown).toBe(true);
  expect(r.sumText).toMatch(/10\/11\/2026/);
  expect(r.bodyHidden).toBe(true);
  expect(r.opened).toBe(true);
  expect(r.late).toEqual([null, 2]);
});

// ---- الطباعة على صفحتين أو أكتر: رأس كامل بأول صفحة بس، عناوين الأعمدة بكل صفحة، ورقم الصفحة تحت بالنص ----
test('ورقة طويلة: الرأس بأول صفحة بس، سطر تكملة وعناوين الأعمدة بالباقي، و«الصفحة الأخيرة» مع رقمها تحت بالنص', async ({ page }) => {
  await page.evaluate(r => { receipts.push(r); viewReceipt(r.id); }, fakeRcp(60));
  await page.waitForTimeout(150);
  const r = await page.evaluate(async () => {
    const o = document.getElementById('viewReceiptOverlay'); await o.__fitReady; await o.__fitBusy;
    const sheets = [...o.querySelectorAll(':scope > .print-sheets > .print-sheet')];
    return {
      n: sheets.length,
      heads: sheets.map(s => s.querySelectorAll('.receipt-top').length),
      conts: sheets.map(s => (s.querySelector('.print-cont') || {}).textContent || ''),
      cols: sheets.map(s => [...s.querySelectorAll('tr')].filter(t => t.children.length && [...t.children].every(c => c.tagName === 'TH')).length),
      rows: sheets.map(s => s.querySelectorAll('td.row-no').length),
      totals: sheets.map(s => s.querySelectorAll('.totals-box').length),
      foots: sheets.map(s => s.querySelector('.print-sheet-foot').textContent),
      ids: o.querySelectorAll('.print-sheets [id]').length,
    };
  });
  expect(r.n).toBe(3);
  expect(r.heads).toEqual([1, 0, 0]);
  expect(r.conts[0]).toBe('');
  expect(r.conts[1]).toContain('وصل دفع #360');
  expect(r.conts[1]).toContain('زبون تجريبي');
  expect(r.cols).toEqual([1, 1, 1]);
  expect(r.rows.reduce((a, b) => a + b, 0)).toBe(60);
  expect(r.totals).toEqual([0, 0, 1]);
  expect(r.foots).toEqual(['صفحة 1 من 3', 'صفحة 2 من 3', 'الصفحة الأخيرة 3 من 3']);
  expect(r.ids).toBe(0);
  await page.emulateMedia({ media: 'print' });
  // كل صفحة جوّا ورقتها: ما في سطر مقطوع ولا كتابة طالعة لتحت رقم الصفحة
  const over = await page.evaluate(() => [...document.querySelectorAll('#viewReceiptOverlay .print-sheet')].map(s => {
    const lim = s.querySelector('.print-sheet-foot').getBoundingClientRect().top;
    return Math.max(...[...s.querySelectorAll('tr, .totals-box')].map(e => e.getBoundingClientRect().bottom)) <= lim;
  }));
  expect(over).toEqual([true, true, true]);
  expect(pdfPages(await page.pdf({ preferCSSPageSize: true, printBackground: true }))).toBe(3);
});

test('ورقة وحدة: بلا رقم صفحة، وفتح وصل قصير بعد وصل طويل ما بيترك صفحات قديمة', async ({ page }) => {
  const count = () => page.evaluate(async () => { const o = document.getElementById('viewReceiptOverlay'); await o.__fitReady; await o.__fitBusy;
    return { sheets: o.querySelectorAll('.print-sheet').length, flag: o.hasAttribute('data-sheets') }; });
  await page.evaluate(r => { receipts.push(r); viewReceipt(r.id); }, fakeRcp(60));
  await page.waitForTimeout(150);
  expect((await count()).sheets).toBe(3);
  await page.evaluate(r => { document.getElementById('viewReceiptOverlay').classList.remove('show'); receipts.push(r); viewReceipt(r.id); }, fakeRcp(3));
  await page.waitForTimeout(150);
  expect(await count()).toEqual({ sheets: 0, flag: false });
  await page.emulateMedia({ media: 'print' });
  expect(pdfPages(await page.pdf({ preferCSSPageSize: true, printBackground: true }))).toBe(1);
});

test('Facture طويلة: رقم الصفحة بالفرنسي والتواقيع بآخر صفحة', async ({ page }) => {
  await page.evaluate(() => { const n = 40, inv = { id: 'ivp', no: 'F-12', docType: 'facture', clientName: 'SARL Exemple', date: '2026-10-16',
    items: Array.from({ length: n }, (_, i) => ({ qty: 2, desc: 'Marbre ' + (i + 1), unit: 'm²', price: 1500, amount: 3000, total: 3000 })), ht: 3000 * n, tva: 570 * n, ttc: 3570 * n, remaining: 3570 * n, payments: [] };
    invoices.push(inv); viewInvoice(inv.id); });
  await page.waitForTimeout(150);
  const r = await page.evaluate(async () => { const o = document.getElementById('viewInvoiceOverlay'); await o.__fitReady; await o.__fitBusy;
    const sheets = [...o.querySelectorAll('.print-sheet')];
    return { foots: sheets.map(s => s.querySelector('.print-sheet-foot').textContent), sig: sheets.map(s => s.querySelectorAll('.sig-block').length), cont: sheets[1].querySelector('.print-cont').textContent }; });
  expect(r.foots).toEqual(['Page 1 / 2', 'Dernière page 2 / 2']);
  expect(r.sig).toEqual([0, 1]);
  expect(r.cont).toContain('F-12');
});

test('الطلبيات: تاريخ التسليم وتاريخ إبلاغ الزبون بأرقام 0-9 (يوم.شهر.سنة)، والحفظ بنفس القيمة', async ({ page }) => {
  expect(await page.locator('input[type=date]').count()).toBe(0);
  const r = await page.evaluate(async () => {
    window.__fjobsShow();
    window.__fjobsTest([{ id: 'a', no: 1, status: 'جاهزة للاستلام', at: Date.now(), due: '2026-11-20', notifiedAt: new Date('2026-11-12T12:00').getTime(), items: [{ qty: '1', desc: 'جرن' }] }]);
    document.querySelector('#view-fjobs [data-ed="a"]').click();
    await new Promise(r => setTimeout(r, 80));
    const nf = document.querySelector('#view-fjobs [data-nf="a"]'), du = document.querySelector('#view-fjobs [data-du="a"]');
    const shown = { nf: nf.getAttribute('value'), du: du.getAttribute('value'), type: nf.type };
    const iso = { nf: nf.value, du: du.value };
    nf.focus(); nf.value = ''; document.execCommand('insertText', false, '١٣١١٢٠٢٦');
    return { shown, iso, typed: Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').get.call(nf), typedIso: nf.value, list: document.querySelector('#view-fjobs [data-list]').innerText };
  });
  expect(r.shown).toEqual({ nf: '12.11.2026', du: '20.11.2026', type: 'text' });
  expect(r.iso).toEqual({ nf: '2026-11-12', du: '2026-11-20' });
  expect(r.typed).toBe('13.11.2026');
  expect(r.typedIso).toBe('2026-11-13');
  expect(r.list).not.toMatch(/[٠-٩۰-۹]/);
});

test('عروض الأسعار مطوية افتراضياً مع العدد، وبتنفتح بكبسة', async ({ page }) => {
  const r = await page.evaluate(() => {
    invoices.push({ id: 'q1', docType: 'simple', no: 'D900/2026', clientName: 'زبون عرض', date: '2026-11-10', items: [], ttc: 1000, remaining: 1000, payments: [] });
    renderInvoicesTable();
    const box = document.getElementById('quotesBox'), before = box.open, h = box.querySelector('#invoicesTableWrap').getBoundingClientRect().height;
    box.querySelector('summary').click();
    return { before, h, after: box.open, sum: box.querySelector('summary').textContent, rows: box.querySelectorAll('#invoicesTableWrap tbody tr').length };
  });
  expect(r.before).toBe(false); expect(r.h).toBe(0);
  expect(r.after).toBe(true);
  expect(r.sum).toContain('عروض الأسعار'); expect(r.sum).toContain('(1)');
  expect(r.rows).toBe(1);
});

test('طلبية الـ Facture: رقمها بيطلع جنب رقم الفاتورة متل الوصولات، مع زر الإرسال للمعمل', async ({ page }) => {
  test.skip(await page.evaluate(() => FS_DOC === 'factory'), 'الطلبيات بتنبعت من وصولات المعرض بس');
  const r = await page.evaluate(() => {
    invoices.push({ id: 'fq', docType: 'facture', no: 'F900/2026', clientName: 'لجنة المسجد', date: '2026-11-01', delay: '40', items: [{ qty: 1, desc: 'عامود' }], ht: 100, tva: 19, ttc: 119, remaining: 119, payments: [] });
    receipts.push({ id: 'rq', no: 901, name: 'زبون وصل', date: '2026-11-01', items: [{ qty: 1, desc: 'جرن', price: 1, amount: 1 }], total: 1, remaining: 1, payments: [] });
    window.__fjobsTest([{ id: 'j1', no: 40, status: 'قيد التنفيذ', at: 1, invId: 'fq', cust: { name: 'لجنة المسجد' } }, { id: 'j2', no: 41, status: 'قيد التنفيذ', at: 2, rcpId: 'rq', cust: { name: 'زبون وصل' } }]);
    renderReceiptsTable();
    const row = t => [...document.querySelectorAll('#receiptsTableWrap tbody tr')].find(x => x.textContent.includes(t));
    const f = row('F900/2026'), c = row('901');
    return { f: (f.cells[0].querySelector('.ord-chip') || {}).textContent, c: (c.cells[0].querySelector('.ord-chip') || {}).textContent, send: !!f.querySelector('.ord-send') };
  });
  expect(r.f).toContain('ط-040');
  expect(r.c).toContain('ط-041');
  expect(r.send).toBe(true);
});

test('تعديل وصل إله طلبية: الطلبية بتتحدّث لحالها بالبنود الجديدة، وتعديل دفعة بس ما بيبعت شي', async ({ page }) => {
  test.skip(await page.evaluate(() => FS_DOC === 'factory'), 'الطلبيات بتنبعت من وصولات المعرض بس');
  const r = await page.evaluate(async () => {
    const saved = [];
    const job = { id: 'j9', no: 7, status: 'قيد التنفيذ', at: 1, rcpId: 'ru', rcpNo: '950', cust: { name: 'زبون' }, items: [{ qty: '1', desc: 'جرن', unit: '' }], photos: [], note: '' };
    db = { collection: () => ({ doc: () => ({ get: async () => ({ exists: true, data: () => ({ jobs: [job], seq: 7 }) }), set: async d => { saved.push(d); } }) }) };
    window.__fjobsTest([job]);
    const prev = { id: 'ru', no: '950', name: 'زبون', phone: '', address: '', date: '2026-11-01', duration: '10', items: [{ qty: 1, desc: 'جرن', price: 100, amount: 100 }], total: 100, remaining: 100, payments: [], note: '' };
    const paidOnly = { ...prev, payments: [{ date: '2026-11-02', amount: 50 }], remaining: 50, items: [{ qty: 1, desc: 'جرن', price: 120, amount: 120 }] };
    const a = await window.__autoUpdateOrder('rcp', paidOnly, prev);
    const n1 = saved.length;
    const edited = { ...prev, items: [{ qty: 2, desc: 'جرن كبير', price: 100, amount: 200 }, { qty: 1, desc: 'نافورة', price: 5, amount: 5 }], note: 'مستعجل' };
    const b = await window.__autoUpdateOrder('rcp', edited, prev);
    const j = saved.length ? saved[saved.length - 1].jobs[0] : null;
    const none = await window.__autoUpdateOrder('rcp', { ...edited, id: 'other' }, { ...prev, id: 'other', no: '999' });
    return { a, n1, b, items: j && j.items.map(x => x.qty + '×' + x.desc), note: j && j.note, status: j && j.status, no: j && j.no, by: j && j.upd.txt, none, hasPrice: j && JSON.stringify(j.items).includes('price') };
  });
  expect(r.a).toBe(false); expect(r.n1).toBe(0);
  expect(r.b).toBe(true);
  expect(r.items).toEqual(['2×جرن كبير', '1×نافورة']);
  expect(r.note).toBe('مستعجل');
  expect(r.status).toBe('قيد التنفيذ'); expect(r.no).toBe(7);
  expect(r.by).toContain('تعديل الوصل');
  expect(r.hasPrice).toBe(false);
  expect(r.none).toBe(false);
});

test.describe('جدول الزبائن والوصولات على شاشة 1366', () => {
  test.use({ viewport: { width: 1349, height: 768 } });
  test('الجدول لا يخرج عن اللوحة من اليسار، ولكل زر مكان ثابت', async ({ page }) => {
    const r = await page.evaluate(() => {
      document.getElementById('loginScreen').style.display = 'none';
      const mk = (no, name, total) => ({ id: 'L' + no, no, name, date: '2026-11-01', duration: '30', workStatus: 'قيد التنفيذ', items: [{ qty: 1, desc: 'شمينه رخام ابيض مع تركيب', price: total, amount: total }], total, remaining: total - 1000, payments: [{ date: '2026-11-01', amount: 1000 }] });
      receipts.push(mk('067', 'eurl hd travaux et services', 3708000), mk('068', 'احمد خبزاوي', 130000));
      invoices.push({ id: 'LF', docType: 'facture', no: 'F001/2026', date: '2026-11-01', delay: '40 يوم', clientName: 'اللجنة الدينية لمسجد النور', items: [], ttc: 14470495.2, payments: [], workStatus: 'قيد التنفيذ' });
      document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
      const wrap = document.getElementById('receiptsTableWrap');
      wrap.closest('.view').classList.add('active');
      renderReceiptsTable();
      wrap.querySelectorAll('tbody tr').forEach(tr => { const c = document.createElement('span'); c.textContent = '🏭 b-036'; c.style.cssText = 'display:inline-block;margin-inline-start:6px;font-size:11px;padding:0 6px'; tr.cells[0].appendChild(c); });
      const t = wrap.querySelector('table').getBoundingClientRect(), w = wrap.getBoundingClientRect();
      const lefts = sel => [...wrap.querySelectorAll('.row-actions ' + sel)].map(b => Math.round(b.getBoundingClientRect().left));
      return { over: Math.round(w.left - t.left), view: lefts('[onclick^="view"]'), del: lefts('[onclick^="delete"]') };
    });
    expect(r.over, 'الجدول خارج عن اللوحة من اليسار').toBeLessThanOrEqual(0);
    expect(new Set(r.view).size).toBe(1);
    expect(new Set(r.del).size).toBe(1);
  });
});

test('الأقسام المطوية بسطر واحد: التقارير (4) والإعدادات (2+2)، وبينفتح واحد بس، وكل بطاقات الإعدادات بنفس العرض', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const r = await page.evaluate(async () => {
    document.getElementById('loginScreen').style.display = 'none';
    const go = v => document.querySelector(`.nav-item[data-view="${v}"]`).click();
    const tick = () => new Promise(res => setTimeout(res, 60));
    const tops = row => [...row.children].map(b => Math.round(b.getBoundingClientRect().top));
    const shown = id => getComputedStyle(document.getElementById(id)).display !== 'none';
    const out = {};
    go('reports'); await tick();
    const ids = ['periodReportBox', 'repSummaryBox', 'topSalesBox', 'expByCategoryBox'];
    const rep = document.querySelector('#view-reports .fold-row');
    out.repTabs = rep.children.length; out.repOneLine = new Set(tops(rep)).size === 1;
    out.repClosed = ids.every(id => !shown(id));
    rep.children[1].click(); await tick(); out.open1 = ids.map(shown);
    rep.children[3].click(); await tick(); out.open2 = ids.map(shown);
    rep.children[3].click(); await tick(); out.open3 = ids.map(shown);
    go('settings'); await tick();
    const rows = [...document.querySelectorAll('#view-settings .fold-row')];
    out.setRows = rows.map(x => [...x.children].map(b => b.querySelector('.ft-title').textContent));
    out.setOneLine = rows.every(x => new Set(tops(x)).size === 1);
    out.loginClosed = !shown('loginPanel');
    const boxes = [...document.querySelectorAll('#view-settings > .panel:not(.fold-body), #view-settings > .fold-row')].map(e => e.getBoundingClientRect());
    out.sameEdges = new Set(boxes.map(b => Math.round(b.left) + ':' + Math.round(b.right))).size === 1;
    document.getElementById('currentAdminEmail').textContent = 'a@b.dz'; await tick();
    out.email = rows[1].children[0].querySelector('.ft-meta').textContent;
    rows[1].children[0].click(); await tick(); out.s1 = [shown('loginPanel'), shown('backupPanel')];
    rows[1].children[1].click(); await tick(); out.s2 = [shown('loginPanel'), shown('backupPanel'), shown('btnExportBackup')];
    out.page = document.documentElement.scrollWidth - innerWidth;
    return out;
  });
  expect(r.repTabs).toBe(4); expect(r.repOneLine).toBe(true); expect(r.repClosed).toBe(true);
  expect(r.open1).toEqual([false, true, false, false]);
  expect(r.open2).toEqual([false, false, false, true]);
  expect(r.open3).toEqual([false, false, false, false]);
  expect(r.setRows[0][0]).toContain('الطلبيات'); expect(r.setRows[0][1]).toContain('Firebase');
  expect(r.setRows[1]).toEqual(['حساب الدخول', 'نسخة احتياطية']);
  expect(r.setOneLine).toBe(true); expect(r.loginClosed).toBe(true); expect(r.sameEdges).toBe(true);
  expect(r.email).toBe('a@b.dz');
  expect(r.s1).toEqual([true, false]); expect(r.s2).toEqual([false, true, true]);
  expect(r.page).toBeLessThanOrEqual(1);
});

test('المصاريف: فئات المصاريف مطوية، و«+ فئة جديدة» بتفتحها', async ({ page }) => {
  const r = await page.evaluate(() => {
    document.querySelector('.nav-item[data-view="expenses"]').click();
    const p = document.getElementById('expCategoriesPanel'), chips = document.getElementById('expenseCategoryChips');
    const shown = el => getComputedStyle(el).display !== 'none';
    const out = { closed: p.classList.contains('collapsed') && !shown(chips), btn: shown(document.getElementById('btnAddExpenseCategory')) };
    window.prompt = () => null; document.getElementById('btnAddExpenseCategory').click();
    out.opened = !p.classList.contains('collapsed') && shown(chips);
    p.querySelector('.panel-head h2').click(); out.closedAgain = p.classList.contains('collapsed');
    return out;
  });
  expect(r).toEqual({ closed: true, btn: true, opened: true, closedAgain: true });
});

test('البحث بيتفرّغ لما تنتقل لقسم تاني، والقائمة بترجع كاملة', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const tick = () => new Promise(res => setTimeout(res, 250));
    const go = v => document.querySelector(`.nav-item[data-view="${v}"]`).click();
    const mk = (id, no, name) => ({ id, no, name, date: '2026-11-01', items: [{ qty: 1, desc: 'رخام', price: 100, amount: 100 }], total: 100, discount: 0, remaining: 100, payments: [] });
    receipts.push(mk('s1', 801, 'سليم بحث'), mk('s2', 802, 'كريم بحث'));
    expenses.push({ id: 'x1', date: '2026-11-02', amount: 10, desc: 'مازوت' }, { id: 'x2', date: '2026-11-02', amount: 20, desc: 'كهرباء' });
    const type = (id, v) => { const i = document.getElementById(id); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); };
    const rows = id => document.querySelectorAll('#' + id + ' tbody tr').length;
    const out = {};
    go('customers'); type('customerSearch', 'سليم'); out.filtered = rows('receiptsTableWrap');
    go('customers'); await tick(); out.sameSection = document.getElementById('customerSearch').value;
    go('expenses'); await tick(); type('expenseSearch', 'مازوت'); out.expFiltered = rows('expensesTableWrap');
    out.custCleared = document.getElementById('customerSearch').value;
    go('customers'); await tick();
    out.back = rows('receiptsTableWrap'); out.expCleared = document.getElementById('expenseSearch').value;
    go('dashboard'); await tick(); type('globalSearchInput', 'سليم'); await tick();
    out.gs = document.querySelectorAll('#globalSearchResults [data-gs]').length;
    go('reports'); await tick(); type('paymentHistoryFrom', '01.11.2026');
    out.gsCleared = document.getElementById('globalSearchInput').value + '|' + document.querySelectorAll('#globalSearchResults [data-gs]').length;
    go('expenses'); await tick(); out.dateCleared = document.getElementById('paymentHistoryFrom').value; out.expAll = rows('expensesTableWrap');
    return out;
  });
  expect(r.filtered).toBe(1); expect(r.sameSection).toBe('سليم');
  expect(r.expFiltered).toBe(1); expect(r.custCleared).toBe('');
  expect(r.back).toBe(2); expect(r.expCleared).toBe('');
  expect(r.gs).toBe(1); expect(r.gsCleared).toBe('|0');
  expect(r.dateCleared).toBe(''); expect(r.expAll).toBe(2);
});

test('الطلبيات: الرسمة مطوية وبتنفتح بكبسة على الاسم، والصفحة بتضل ثابتة على الطلبية بعد أي تحديث', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 700 });
  const r = await page.evaluate(async () => {
    document.getElementById('loginScreen').style.display = 'none';
    const tick = () => new Promise(res => setTimeout(res, 80));
    const mk = (i, extra) => ({ id: 'k' + i, no: i, status: i > 28 ? 'تم التسليم' : 'قيد التنفيذ', at: 1000 - i, cust: { name: 'زبون ' + i }, items: [{ qty: '1', desc: 'جرن رخام' }, { qty: '2', desc: 'درج' }], photos: [], note: '', ...extra });
    const list = () => Array.from({ length: 40 }, (_, i) => mk(i + 1, i === 24 ? { draw: { id: 'nodraw', kind: 'pure' } } : {}));
    window.__fjobsShow(); window.__fjobsTest(list());
    const ov = document.getElementById('view-fjobs'), card = id => ov.querySelector(`[data-job="${id}"]`), top = id => Math.round(card(id).getBoundingClientRect().top);
    const out = {};
    out.noDrawName = !card('k3').querySelector('[data-nm]');
    out.imgClosed = !!card('k25').querySelector('img[data-jdraw]');
    card('k25').scrollIntoView({ block: 'center' }); await tick();
    const t0 = top('k25');
    card('k25').querySelector('[data-nm]').click();
    out.imgOpen = !!card('k25').querySelector('img[data-jdraw]'); out.t1 = top('k25') - t0;
    await tick(); await tick(); out.t1b = top('k25') - t0;
    card('k25').querySelector('[data-nm]').click(); out.imgClosedAgain = !card('k25').querySelector('img[data-jdraw]');
    // تحديث من السحابة: طلبيات فوقها بتغيّر مكانها/حجمها، وحالتها هي بتتغيّر (بتنتقل لمجموعة تانية)
    card('k25').querySelector('[data-ed]').click(); out.t2 = top('k25') - t0;
    ov.querySelector('[data-cx]').click(); out.t3 = top('k25') - t0;
    const l2 = list(); l2[24].status = 'تم التنفيذ'; l2[3].note = 'ملاحظة طويلة '.repeat(40); l2.splice(1, 2);
    window.__fjobsTest(l2); out.t4 = top('k25') - t0;
    out.inView = top('k25') >= 0 && top('k25') < innerHeight;
    window.__fjobsShow(); out.resetTop = scrollY;
    return out;
  });
  expect(r.noDrawName).toBe(true);
  expect(r.imgClosed).toBe(false); expect(r.imgOpen).toBe(true); expect(r.imgClosedAgain).toBe(true);
  for (const k of ['t1', 't1b', 't2', 't3', 't4']) expect(Math.abs(r[k]), k).toBeLessThanOrEqual(2);
  expect(r.inView).toBe(true); expect(r.resetTop).toBe(0);
});

test('إزالة الرسمة من الوصل بتشيلها من الطلبية، وتعديل البنود بلا رسمة ما بيمسح رسمة المعمل', async ({ page }) => {
  test.skip(await page.evaluate(() => FS_DOC === 'factory'), 'الطلبيات بتنبعت من وصولات المعرض بس');
  const r = await page.evaluate(async () => {
    const saved = [];
    const job = { id: 'jd', no: 9, status: 'قيد التنفيذ', at: 1, rcpId: 'rd', rcpNo: '960', cust: { name: 'زبون' }, items: [{ qty: '1', desc: 'نافورة', unit: '' }], photos: [], note: '', draw: { id: 'd1', kind: 'pure' } };
    db = { collection: () => ({ doc: () => ({ get: async () => ({ exists: true, data: () => ({ jobs: [job], seq: 9 }) }), set: async d => { saved.push(d); } }) }) };
    window.__fjobsTest([job]);
    const base = { id: 'rd', no: '960', name: 'زبون', phone: '', address: '', date: '2026-11-01', duration: '10', items: [{ qty: 1, desc: 'نافورة', price: 100, amount: 100 }], total: 100, remaining: 100, payments: [], note: '' };
    const withDraw = { ...base, mirsamDrawing: { id: 'd1', kind: 'pure' } };
    await window.__autoUpdateOrder('rcp', base, withDraw);
    const removed = saved[saved.length - 1].jobs[0].draw;
    await window.__autoUpdateOrder('rcp', { ...base, note: 'تعديل' }, base);
    const kept = saved[saved.length - 1].jobs[0].draw;
    return { removed, kept: kept && kept.id };
  });
  expect(r.removed).toBe(null);
  expect(r.kept).toBe('d1');
});

test('سجل المصروف والدخل: 22 سطر بكل صفحة، من الأحدث للأقدم، وعمود N°، وتحت الباركود «تواصل معنا»', async ({ page }) => {
  await page.evaluate(() => {
    expenses.length = 0;
    for (let i = 50; i >= 1; i--) {   // مدخلة من الجديد للقديم وبصيغ تاريخ مختلفة
      const dd = String(((i - 1) % 28) + 1).padStart(2, '0'), mm = String(Math.ceil(i / 28)).padStart(2, '0');
      expenses.push({ id: 'e' + i, date: i % 2 ? `2026-${mm}-${dd}` : `${dd}.${mm}.2026`, desc: 'مصروف ' + i, category: '', amount: 100 * i });
    }
    document.getElementById('btnPrintExpenseLedger').click();
  });
  await page.waitForTimeout(200);
  const r = await page.evaluate(async () => {
    const o = document.getElementById('ledgerViewOverlay'); await o.__fitReady; await o.__fitBusy;
    const sheets = [...o.querySelectorAll(':scope > .print-sheets > .print-sheet')];
    const descs = [...o.querySelectorAll('#ledgerPrintArea tbody tr')].map(t => t.children[2].textContent);
    return {
      rows: sheets.map(s => s.querySelectorAll('td.row-no').length),
      cols: sheets.map(s => [...s.querySelectorAll('th')].map(t => t.textContent).join('|')),
      first: descs[0], last: descs[descs.length - 1],
      foot: sheets.length ? sheets[sheets.length - 1].querySelector('.print-sheet-foot').textContent : '',
      qr: docQrHtml('ar').includes('تواصل معنا') && docQrHtml('fr').includes('Contactez-nous'),
    };
  });
  expect(r.rows).toEqual([22, 22, 6]);
  expect(r.cols.every(c => c.startsWith('N°'))).toBe(true);
  expect(r.first).toBe('مصروف 50');
  expect(r.last).toBe('مصروف 1');
  expect(r.foot).toBe('الصفحة الأخيرة 3 من 3');
  expect(r.qr).toBe(true);
});

test('الطلبيات المتأخرة: بلا «خلصت / انبلّغ الزبون»، وأيام التأخير بالأحمر بس', async ({ page }) => {
  const r = await page.evaluate(() => {
    window.__fjobsShow();
    const old = new Date('2026-10-31T12:00').getTime();
    window.__fjobsTest([
      { id: 'L', no: 7, status: 'جاهزة للاستلام', at: old, doneAt: old, notifiedAt: old, items: [{ qty: '1', desc: 'جرن' }], cust: { name: 'متأخر' } },
      { id: 'N', no: 8, status: 'تم التنفيذ', at: Date.now(), doneAt: Date.now(), items: [], cust: { name: 'جديد' } }]);
    const t = id => document.querySelector(`#view-fjobs [data-job="${id}"]`).innerText;
    const badge = [...document.querySelectorAll('#view-fjobs [data-job="L"] span')].find(s => /لم يستلمها/.test(s.textContent));
    return { late: t('L'), fresh: t('N'), red: badge && getComputedStyle(badge).backgroundColor };
  });
  expect(r.late).not.toContain('اكتملت');
  expect(r.late).not.toContain('أُبلغ الزبون');
  expect(r.late).toMatch(/مدة التأخر: \d+ يوم/);
  expect(r.red).toBe('rgb(192, 57, 43)');
  expect(r.fresh).toContain('اكتملت');
});

test('طباعة الطلبيات للمعمل: بدون تنفيذ وقيد التنفيذ بس، بورقة وحدة بلا أسعار', async ({ page }) => {
  await page.evaluate(() => {
    window.__fjobsShow();
    window.__fjobsTest([
      { id: 'a', no: 1, status: 'قيد التنفيذ', at: 2, items: [{ qty: '2', desc: 'عامود رخام' }], cust: { name: 'زبون أ', phone: '0555' } },
      { id: 'b', no: 2, status: 'بدون تنفيذ', at: 3, items: [{ qty: '1', desc: 'جرن' }], note: 'لون بيج', cust: { name: 'زبون ب' } },
      { id: 'c', no: 3, status: 'تم التنفيذ', at: 1, items: [{ qty: '1', desc: 'درج' }], cust: { name: 'زبون ج' } },
      { id: 'd', no: 4, status: 'تم التسليم', at: 1, items: [], cust: { name: 'زبون د' } }]);
  });
  const [pop] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => document.querySelector('#view-fjobs [data-pall]').click())]);
  await pop.waitForLoadState();
  const txt = await pop.locator('body').innerText();
  expect(await pop.locator('.ord').count()).toBe(2);
  expect(txt).toContain('زبون أ'); expect(txt).toContain('زبون ب'); expect(txt).toContain('لون بيج');
  expect(txt).not.toContain('زبون ج'); expect(txt).not.toContain('زبون د'); expect(txt).not.toContain('0555');
  expect(txt).not.toMatch(/[٠-٩]/);
  const order = await pop.locator('.ord .on').allInnerTexts();
  expect(order).toEqual(['طلبية ط-002', 'طلبية ط-001']);
  await pop.emulateMedia({ media: 'print' });
  const pdf = await pop.pdf({ preferCSSPageSize: true, printBackground: true });
  expect((pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length).toBe(1);
});

// ---- أرشيف الطلبيات، والوصل المسلَّم اللي عليه دين ----
test('الوصل «تم التسليم» وعليه دين بيضل بالقائمة الرئيسية، والمسدَّد بينتقل لـ«تم تسليمهم»', async ({ page }) => {
  const r = await page.evaluate(() => {
    receipts.push({ id: 'd1', no: 901, name: 'مسلّم عليه دين', delivered: true, deliveredDate: '2026-11-01', total: 100000, remaining: 40000, items: [], payments: [] });
    receipts.push({ id: 'd2', no: 902, name: 'مسلّم ومسدّد', delivered: true, deliveredDate: '2026-11-01', total: 100000, remaining: 0, items: [], payments: [] });
    receipts.push({ id: 'd3', no: 903, name: 'لسا ما تسلّم', delivered: false, total: 50000, remaining: 50000, items: [], payments: [] });
    renderReceiptsTable();
    return document.getElementById('receiptsTableWrap').innerText;
  });
  expect(r).toContain('مسلّم عليه دين');
  expect(r).toContain('عليه دين');
  expect(r).toContain('لسا ما تسلّم');
  expect(r).not.toContain('مسلّم ومسدّد');
});

test('أرشيف الطلبيات: تسليم بلا دين = أرشيف، تسليم مع دين = بتضل، والأرشيف ظاهر بفلتر «الأرشيف» بس', async ({ page }) => {
  const r = await page.evaluate(() => {
    receipts.push({ id: 'r1', no: 911, name: 'أ', delivered: true, total: 100, remaining: 0, items: [], payments: [] });
    receipts.push({ id: 'r2', no: 912, name: 'ب', delivered: true, total: 100, remaining: 30, items: [], payments: [] });
    receipts.push({ id: 'r3', no: 913, name: 'ج', delivered: false, total: 100, remaining: 0, items: [], payments: [] });
    const w = window.__archWantedTest;
    const wanted = [w({ rcpId: 'r1', status: 'تم التسليم' }), w({ rcpId: 'r2', status: 'تم التسليم' }), w({ rcpId: 'r3', status: 'تم التنفيذ' }), w({ status: 'تم التسليم' }), w({ status: 'قيد التنفيذ' })];
    const all = window.__fjobsTest([
      { id: 'x1', no: 1, status: 'تم التسليم', at: 1, archived: true },
      { id: 'x2', no: 2, status: 'قيد التنفيذ', at: 2 },
    ]);
    const sel = document.querySelector('#view-fjobs select[data-f]');
    sel.value = 'archive'; sel.dispatchEvent(new Event('change', { bubbles: true }));
    const arch = [...document.querySelectorAll('#view-fjobs [data-list] b[style*="brass"]')].map(b => b.textContent);
    return { wanted, all, arch, opts: [...sel.options].map(o => o.value) };
  });
  expect(r.wanted).toEqual([true, false, false, true, false]);
  expect(r.all).toEqual(['ط-002']);
  expect(r.opts).toContain('archive');
  expect(r.arch).toEqual(['ط-001']);
});

test('أكبر الزبائن حسب المدفوع: ترتيب وعدد وتجميع بالهاتف', async ({ page }) => {
  await openOffline(page, '/');
  const r = await page.evaluate(() => {
    const t = '2026-03-10';
    receipts.length = 0; invoices.length = 0;
    const mk = (no, name, phone, amts) => ({ id: 'r' + no, no, name, phone, date: t, items: [{ desc: 'x', amount: 1000000 }], payments: amts.map((a, i) => ({ id: 'p' + no + i, amount: a, date: t })) });
    receipts.push(mk(1, 'علي', '0550000001', [100000]), mk(2, 'علي', '0550000001', [50000]), mk(3, 'سامر', '0550000002', [120000]), mk(4, 'منى', '0550000003', [30000]));
    renderTopSales();
    const rows = [...document.querySelectorAll('#tsTop tbody tr')].map(tr => tr.children[1].textContent + '|' + tr.children[2].textContent);
    return { rows, title: document.querySelector('#topSalesBox summary').textContent };
  });
  expect(r.rows[0]).toBe('علي|2');
  expect(r.rows[1]).toBe('سامر|1');
  expect(r.rows.length).toBe(3);
  expect(r.title).toContain('أكبر الزبائن');
});

test('الهاتف: لا تمرير أفقي للصفحة، والخلفية ثابتة تحت نافذة التفاصيل ثم تعود لمكانها', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const r = await page.evaluate(async () => {
    const wait = () => new Promise(res => setTimeout(res, 150));
    document.getElementById('loginScreen').style.display = 'none';
    for (let i = 0; i < 30; i++) receipts.push({ id: 'LK' + i, no: 200 + i, name: 'زبون ' + i, date: '2026-12-01', items: [{ qty: 1, desc: 'رخام', price: 1000, amount: 1000 }], total: 1000, remaining: 1000, payments: [] });
    renderAllViews(); document.querySelector('.nav-item[data-view="customers"]').click(); await wait();
    const out = { html: getComputedStyle(document.documentElement).overflowX, side: getComputedStyle(document.querySelector('.sidebar')).overflowX };
    window.scrollTo(0, 900); await wait(); out.y = scrollY;
    [...document.querySelectorAll('#receiptsTableWrap tbody tr.rd-can')].find(t => t.getBoundingClientRect().top > 100).querySelector('.details-wrap').click(); await wait();
    out.locked = document.body.style.position;
    out.bottom = Math.round(document.querySelector('#rdSheet .rd-box').getBoundingClientRect().bottom);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await wait();
    out.after = scrollY; out.free = document.body.style.position;
    return out;
  });
  expect(r.html).toBe('hidden');
  expect(r.side).toBe('auto');
  expect(r.y).toBeGreaterThan(0);
  expect(r.locked).toBe('fixed');
  expect(r.bottom).toBe(844);
  expect(r.free).toBe('');
  expect(r.after).toBe(r.y);
});

test('الهاتف: زر «مشاركة» في تفاصيل الوصل يفتح الإرسال، والرسالة فيها رابط صفحة الروابط', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const r = await page.evaluate(async () => {
    const wait = () => new Promise(res => setTimeout(res, 150));
    document.getElementById('loginScreen').style.display = 'none';
    receipts.push({ id: 'SH1', no: 46, name: 'زبون مشاركة', date: '2026-12-01', items: [{ qty: 1, desc: 'رخام', price: 1000, amount: 1000 }], total: 1000, remaining: 1000, payments: [] });
    renderAllViews(); document.querySelector('.nav-item[data-view="customers"]').click(); await wait();
    [...document.querySelectorAll('#receiptsTableWrap tbody tr.rd-can')].find(t => t.textContent.includes('زبون مشاركة')).querySelector('.details-wrap').click(); await wait();
    const names = [...document.querySelectorAll('#rdSheet .rd-acts button')].map(b => b.textContent);
    [...document.querySelectorAll('#rdSheet .rd-acts button')].find(b => b.textContent === 'مشاركة').click(); await wait();
    return { names, sheet: !!document.getElementById('rdSheet'), chooser: !!document.getElementById('shareChoiceOverlay'), id: currentViewedReceiptId, msg: shareMsg('وصل #46') };
  });
  expect(r.names).not.toContain('واتساب');
  expect(r.sheet).toBe(false);
  expect(r.chooser).toBe(true);
  expect(r.id).toBe('SH1');
  expect(r.msg).toBe('السلام عليكم،\nوصل رقم 46\n\nالموقع على الخريطة والكتالوج وصفحاتنا:\nhttps://cesar-alcham.com/links');
});
