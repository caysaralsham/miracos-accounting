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
    window.__swItems = []; window.__swLog = []; expenses = []; receipts = []; invoices = [];
    document.querySelector('.nav-item[data-view="sawmill"]').click();
    document.getElementById('swText').value = '200000 مصروف رخام\n10000 دخل بقايا';
    document.getElementById('swParse').click();
    const prevRows = document.querySelectorAll('#swPreview tbody tr').length;
    document.getElementById('swSaveAll').click();
    await new Promise(r => setTimeout(r, 200));
    return { prevRows, saved: window.__swItems.map(x => [x.type, x.amount, x.desc]), exp: expenses.length, income: totalPaidAll(null, ''),
      inTxt: document.getElementById('swInTable').textContent, net: document.getElementById('swNet').textContent, active: document.getElementById('view-sawmill').classList.contains('active') };
  });
  expect(r.prevRows).toBe(2);
  expect(r.saved).toEqual([['out', 200000, 'رخام'], ['in', 10000, 'بقايا']]);
  expect(r.exp).toBe(0); expect(r.income).toBe(0);
  expect(r.inTxt).toContain('10,000');
  expect(r.net).toContain('190,000');
  expect(r.active).toBe(true);
});

test('أيقونة المنشرة فوق الإعدادات، وتطبيق المنشرة يفتح مباشرة على القسم', async ({ page }) => {
  await openOffline(page, '/?app=sawmill');
  const r = await page.evaluate(() => {
    const items = [...document.querySelectorAll('.nav-item')], i = items.findIndex(a => a.dataset.view === 'sawmill');
    return { nextIsSettings: items[i + 1] && items[i + 1].dataset.view === 'settings', active: document.getElementById('view-sawmill').classList.contains('active'),
      manifest: document.getElementById('appManifest').getAttribute('href') };
  });
  expect(r.nextIsSettings).toBe(true);
  expect(r.active).toBe(true);
  expect(r.manifest).toBe('manifest-sawmill.json');
});

test('تطبيق المنشرة: شاشة الدخول بكلمة سر فقط، ولا يظهر غير قسم المنشرة', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openOffline(page, '/?app=sawmill');
  const r = await page.evaluate(() => {
    const vis = id => { const e = document.getElementById(id); return !!e && getComputedStyle(e).display !== 'none'; };
    document.getElementById('loginScreen').style.display = 'none';
    return { userField: vis('loginUsernameField'), pass: vis('loginPassword'), sidebar: getComputedStyle(document.querySelector('.sidebar')).display,
      dash: vis('view-dashboard'), exp: vis('view-expenses'), saw: vis('view-sawmill'), email: SAWMILL_LOGIN_EMAIL };
  });
  expect(r.userField).toBe(false);
  expect(r.pass).toBe(true);
  expect(r.sidebar).toBe('none');
  expect(r.dash).toBe(false); expect(r.exp).toBe(false);
  expect(r.saw).toBe(true);
  await page.screenshot({ path: '/tmp/sawmill-app.png' });
});

test('تسجيل المنشرة بخانات، وطباعة الدخل والمصروف منفصلتان', async ({ page }) => {
  await openOffline(page, '/');
  const r = await page.evaluate(async () => {
    window.saveSettings = async () => {};
    window.__swItems = []; window.__swLog = [];
    document.querySelector('.nav-item[data-view="sawmill"]').click();
    document.getElementById('swGrid').click();
    const rows = [...document.querySelectorAll('#swGridRows .sg-row')], n = rows.length;
    rows[0].querySelector('.sg-amt').value = '200000'; rows[0].querySelector('.sg-desc').value = 'رخام';
    rows[1].querySelector('.sg-type').value = 'in'; rows[1].querySelector('.sg-amt').value = '10000'; rows[1].querySelector('.sg-desc').value = 'بقايا';
    rows[0].querySelector('.sg-amt').dispatchEvent(new Event('input', { bubbles: true }));
    const net = document.getElementById('swGridNet').textContent;
    document.getElementById('swGridSave').click();
    await new Promise(r => setTimeout(r, 200));
    const saved = window.__swItems.map(x => [x.type, x.amount, x.desc]);
    document.getElementById('swPrintOut').click();
    const outTitle = document.getElementById('ledgerViewTitle').textContent, outRows = document.querySelectorAll('#ledgerPrintArea tbody tr').length;
    document.getElementById('swPrintIn').click();
    const inTitle = document.getElementById('ledgerViewTitle').textContent, inTxt = document.getElementById('ledgerPrintArea').textContent;
    return { n, net, saved, outTitle, outRows, inTitle, inHas: inTxt.includes('بقايا') && !inTxt.includes('رخام') };
  });
  expect(r.n).toBe(5);
  expect(r.net).toBe('-190,000');
  expect(r.saved).toEqual([['out', 200000, 'رخام'], ['in', 10000, 'بقايا']]);
  expect(r.outTitle).toContain('سجل مصروف المنشرة'); expect(r.outRows).toBe(1);
  expect(r.inTitle).toContain('سجل دخل المنشرة'); expect(r.inHas).toBe(true);
});

test('المنشرة: تصحيح إملائي وتنبيه خطأ وترتيب الشاشة', async ({ page }) => {
  await openOffline(page, '/');
  const r = await page.evaluate(() => {
    const a = window.parseSawmillText('200000 مصرف رخام\n10000 دحل بقايا\n5000 بقايا\n300 مصروف');
    return a.map(x => [x.type, x.amount, x.fix || '', !!x.err, x.ok]);
  });
  expect(r[0].slice(0, 3)).toEqual(['out', 200000, 'مصرف ← مصروف']);
  expect(r[1].slice(0, 3)).toEqual(['in', 10000, 'دحل ← دخل']);
  expect(r[2][4]).toBe(false);          // بلا نوع → خطأ
  expect(r[2][3]).toBe(true);
  expect(r[3][0]).toBe('out');
  const order = await page.evaluate(() => {
    const ids = ['swDate', 'swText', 'swParse', 'swPreview', 'swInTable'];
    const els = ids.map(i => document.getElementById(i));
    return els.every((e, i) => i === 0 || (els[i - 1].compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING));
  });
  expect(order).toBe(true);
});

test('المنشرة: زر تسجيل ظاهر وتصحيح داخل الخانة', async ({ page }) => {
  await openOffline(page, '/');
  await page.evaluate(() => { document.getElementById('view-sawmill').style.display = 'block'; });
  await expect(page.locator('#swSaveNow')).toBeVisible();
  await page.fill('#swText', '200000 مصرف رخام');
  await page.locator('#swText').blur();
  await expect(page.locator('#swText')).toHaveValue('200,000 مصروف رخام');
  await expect(page.locator('#swNote')).toContainText('مصرف ← مصروف');
});

test('المنشرة: ملخص مالي دخل ومصروف ورصيد', async ({ page }) => {
  await openOffline(page, '/');
  const t = await page.evaluate(() => {
    window.__swItems = [{id:'a',type:'in',date:'2026-12-01',desc:'x',amount:10000,at:1},{id:'b',type:'out',date:'2026-12-02',desc:'y',amount:12000,at:2}];
    window.renderSawmill();
    return [swStatIn.textContent, swStatOut.textContent, swNet.textContent, swNet.className];
  });
  expect(t[0]).toContain('10'); expect(t[1]).toContain('12'); expect(t[2]).toContain('-'); expect(t[3]).toContain('neg');
});

test('المنشرة: طباعة الملخص وترتيب أعمدة التقرير', async ({ page }) => {
  await openOffline(page, '/');
  const r = await page.evaluate(() => {
    window.__swItems = [{id:'a',type:'in',date:'2026-12-01',desc:'بقايا',amount:10000,at:1},{id:'b',type:'out',date:'2026-12-02',desc:'رخام',amount:4000,at:2}];
    window.renderSawmill();
    document.getElementById('swPrintSum').click();
    const area = document.getElementById('ledgerPrintArea');
    return { title: document.getElementById('ledgerViewTitle').textContent, heads: [...area.querySelectorAll('th')].map(x => x.textContent), rows: area.querySelectorAll('tbody tr').length, txt: area.textContent };
  });
  expect(r.title).toContain('الملخص المالي للمنشرة');
  expect(r.heads).toEqual(['N°','المبلغ','البيان','الفئة','التاريخ']);
  expect(r.rows).toBe(2);
  expect(r.txt).toContain('الرصيد الصافي'); expect(r.txt).toContain('6,000');
});

test('عمولة مقرّبة بدون كسور وملخص المنشرة بلوحة التحكم منفصل', async ({ page }) => {
  await openOffline(page, '/');
  const r = await page.evaluate(() => {
    window.__swItems = [{id:'a',type:'in',date:'2026-12-01',desc:'x',amount:10000,at:1},{id:'b',type:'out',date:'2026-12-02',desc:'y',amount:3000,at:2}];
    window.updateSawDash();
    const wrapInsideFin = !!document.getElementById('finStats').contains(document.getElementById('swDashWrap'));
    return { i: swDashIn.textContent, o: swDashOut.textContent, n: swDashNet.textContent, wrapInsideFin, com: document.getElementById('statCommission').textContent };
  });
  expect(r.i).toContain('10'); expect(r.o).toContain('3'); expect(r.n).toContain('7');
  expect(r.wrapInsideFin).toBe(false);
  expect(r.com).not.toMatch(/[.,]\d{3},\d|,\d{1,2}\s/);
});

test('أيقونة البحث بلوحة التحكم تفتح الخانة وتغلقها', async ({ page }) => {
  await openOffline(page, '/');
  const r = await page.evaluate(() => {
    const box = document.getElementById('globalSearchBox'), b = document.getElementById('gsToggle');
    const a = box.style.display; b.click(); const o = box.style.display;
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); const c = box.style.display;
    return [a, o, c, !!b.closest('.fin-lock-row')];
  });
  expect(r).toEqual(['none', '', 'none', true]);
});

test('فواصل الآلاف أثناء الكتابة بخانة المنشرة', async ({ page }) => {
  await openOffline(page, '/');
  const r = await page.evaluate(() => {
    const ta = document.getElementById('swText'); ta.value = '٢٠٠٠٠٠ مصروف رخام'; ta.setSelectionRange(6, 6);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    const a = ta.value, caret = ta.selectionStart;
    ta.value = '200000 مصروف رخام\n10000 دخل'; ta.dispatchEvent(new Event('input', { bubbles: true }));
    return { a, caret, b: ta.value, parsed: window.parseSawmillText(ta.value).map(x => x.amount) };
  });
  expect(r.a).toBe('200,000 مصروف رخام'); expect(r.caret).toBe(7);
  expect(r.b).toBe('200,000 مصروف رخام\n10,000 دخل'); expect(r.parsed).toEqual([200000, 10000]);
});

test('ملف الاسترجاع يحتوي بيانات المنشرة', async ({ page }) => {
  await openOffline(page, '/');
  const txt = await page.evaluate(async () => {
    window.__swItems = [{id:'a',type:'in',date:'2026-12-01',desc:'بقايا',amount:10000,at:1}]; window.__swLog = [];
    let blobTxt = ''; const orig = URL.createObjectURL; URL.createObjectURL = (b) => { b.text().then(t => { blobTxt = t; }); return 'blob:x'; };
    exportRestoreJSON(true); await new Promise(r => setTimeout(r, 300)); URL.createObjectURL = orig; return blobTxt;
  });
  const d = JSON.parse(txt);
  expect(d.sawmill.items.length).toBe(1); expect(d.sawmill.items[0].amount).toBe(10000);
});

test('تطبيق المنشرة على هاتف: لا تمرير أفقي', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await openOffline(page, '/index.html?app=sawmill');
  const r = await page.evaluate(() => {
    document.getElementById('view-sawmill').style.display = 'block';
    window.__swItems = []; for (let i = 0; i < 12; i++) window.__swItems.push({id:'i'+i,type:i%2?'in':'out',date:'2026-12-'+String(i+1).padStart(2,'0'),desc:'مصروف طويل جداً لبيان مصطفى والعمال والرخام رقم '+i,amount:1000000+i,at:i});
    window.renderSawmill();
    const de = document.documentElement;
    return { sw: de.scrollWidth, cw: de.clientWidth, ox: getComputedStyle(document.body).overflowX };
  });
  expect(r.sw).toBeLessThanOrEqual(r.cw + 1);
  expect(r.ox).toBe('hidden');
  await ctx.close();
});

test('المنشرة: تصفية سريعة، تعديل وحذف بلا نسخ، سلة محذوفات، تصدير، قفل', async ({ page }) => {
  await openOffline(page, '/');
  const r = await page.evaluate(async () => {
    const t = new Date(); const p = n => (n<10?'0':'')+n; const today = t.getFullYear()+'-'+p(t.getMonth()+1)+'-'+p(t.getDate());
    const old = new Date(t.getTime() - 40*86400000); const oldS = old.getFullYear()+'-'+p(old.getMonth()+1)+'-'+p(old.getDate());
    window.__swItems = [{id:'a',type:'in',date:today,desc:'اليوم',amount:100,at:1},{id:'b',type:'out',date:oldS,desc:'قديم',amount:50,at:2}];
    window.__swTrash = []; window.renderSawmill();
    document.querySelector('#swRange [data-sw-range="today"]').click();
    const todayIn = swStatIn.textContent, todayOut = swStatOut.textContent;
    document.querySelector('#swRange [data-sw-range=""]').click();
    const allOut = swStatOut.textContent;
    const hasCopy = document.querySelectorAll('[data-sw-copy]').length, hasEdit = document.querySelectorAll('[data-sw-edit]').length, hasDel = document.querySelectorAll('[data-sw-del]').length;
    const trashBtn = swTrashBtn.textContent;
    return { todayIn, todayOut, allOut, hasCopy, hasEdit, hasDel, trashBtn, lock: !!document.getElementById('swExport') };
  });
  expect(r.todayIn).toContain('100'); expect(r.todayOut).toContain('0 '); expect(r.allOut).toContain('50');
  expect(r.hasCopy).toBe(0); expect(r.hasEdit).toBe(2); expect(r.hasDel).toBe(2); expect(r.lock).toBe(true);
});

test('المنشرة: عدة بنود بسطر واحد، والرقم مع وحدة يبقى ببيانه', async ({ page }) => {
  await openOffline(page, '/');
  const r = await page.evaluate(() => {
    const f = s => window.parseSawmillText(s).map(p => [p.type, p.amount, p.desc, p.ok]);
    return {
      a: f('2000 مصروف نقل 55999 دخل بقايا'),
      b: f('مصروف 2000 55999 دخل'),
      c: f('مصروف 2000\n55999 دخل'),
      d: f('2000 مصروف رخام 20 متر 5000 دخل بقايا'),
      e: f('2,000 مصروف نقل 55,999 دخل بقايا'),
      g: f('مصروف\n2000 رخام 3000 نقل'),
      h: f('2000 55999 دخل'),
    };
  });
  expect(r.a).toEqual([['out', 2000, 'نقل', true], ['in', 55999, 'بقايا', true]]);
  expect(r.b).toEqual([['out', 2000, '', true], ['in', 55999, '', true]]);
  expect(r.c).toEqual(r.b);
  expect(r.d).toEqual([['out', 2000, 'رخام 20 متر', true], ['in', 5000, 'بقايا', true]]);
  expect(r.e).toEqual([['out', 2000, 'نقل', true], ['in', 55999, 'بقايا', true]]);
  expect(r.g).toEqual([['out', 2000, 'رخام', true], ['out', 3000, 'نقل', true]]);
  expect(r.h[0][3]).toBe(false);   // 2000 بلا نوع → خطأ أحمر لا يُحفظ
  expect(r.h[1]).toEqual(['in', 55999, '', true]);
});

test('المنشرة: المعاينة الحيّة تفصل البنود أثناء الكتابة', async ({ page }) => {
  await openOffline(page, '/');
  await page.evaluate(() => { document.querySelector('.nav-item[data-view="sawmill"]').click(); });
  await page.locator('#swText').pressSequentially('2000 مصروف نقل 55999 دخل بقايا');
  await expect(page.locator('#swPreview tbody tr')).toHaveCount(2);
  await expect(page.locator('#swSaveAll')).toContainText('سجّل الكل (2)');
});

test('المنشرة: الملخص تحت العنوان، والأزرار الستة بآخر الصفحة', async ({ page }) => {
  await openOffline(page, '/');
  const r = await page.evaluate(() => {
    const ids = ['swSummaryLabel', 'swText', 'swRange', 'swOutTable', 'swInTable', 'swActions'];
    const els = ids.map(i => document.getElementById(i));
    const ordered = els.every((e, i) => i === 0 || (els[i - 1].compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING));
    const btns = ['swPrintIn', 'swPrintOut', 'swPrintSum', 'swExport', 'swTrashBtn'].map(i => document.getElementById('swActions').contains(document.getElementById(i)));
    return { ordered, btns, topbarBtns: document.querySelectorAll('#view-sawmill .topbar button').length };
  });
  expect(r.ordered).toBe(true);
  expect(r.btns).toEqual([true, true, true, true, true]);
  expect(r.topbarBtns).toBe(0);
});

test('المنشرة: قرص رخام بدل المنشار، بلا عبارة الحساب المستقل، وعمود الأزرار ضيّق', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openOffline(page, '/');
  const r = await page.evaluate(() => {
    window.__swItems = [{ id: 'a', type: 'in', date: '2026-12-18', desc: 'بقايا رخام كبيرة للبيع', amount: 55999, at: 1 }];
    window.renderSawmill();
    const v = document.getElementById('view-sawmill');
    const cols = [...v.querySelectorAll('#swInTable col')].map(c => c.style.width);
    return { saw: document.body.innerHTML.includes('🪚'), disc: !!v.querySelector('h1 svg.sw-disc'), dash: !!document.querySelector('#swDashWrap svg.sw-disc'),
      note: v.textContent.includes('حساب مستقل') || document.getElementById('swDashWrap').textContent.includes('حساب مستقل'), cols,
      btns: v.querySelectorAll('#swInTable [data-sw-edit], #swInTable [data-sw-del]').length };
  });
  expect(r.saw).toBe(false); expect(r.disc).toBe(true); expect(r.dash).toBe(true); expect(r.note).toBe(false);
  expect(r.cols).toEqual(['78px', '', '70px', '66px']); expect(r.btns).toBe(2);
});

test('المنشرة: البحث حسب الاسم وملخصه، وربط القيود القديمة', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openOffline(page, '/');
  const r = await page.evaluate(async () => {
    window.saveSettings = async () => {}; window.confirm = () => true;
    window.__swItems = [{id:'o',type:'out',date:'2026-12-01',desc:'محامي',amount:15000,at:1}]; window.__swLog = [];
    document.getElementById('loginScreen').style.display = 'none';
    document.querySelector('.nav-item[data-view="sawmill"]').click();
    document.getElementById('swName').value = 'أحمد';
    document.getElementById('swText').value = '20000 مصروف خشب\n50000 دخل بيع';
    document.getElementById('swParse').click(); document.getElementById('swSaveAll').click();
    await new Promise(r => setTimeout(r, 200));
    const find = v => { const i = document.getElementById('swSearch'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); return document.getElementById('swNameSum').textContent; };
    const topOut = () => document.getElementById('swStatOut').textContent;
    const sum = find('احمد'), top = topOut();
    const desc = find('خشب');
    find('محامي'); document.getElementById('swLinkOld').click();
    await new Promise(r => setTimeout(r, 200));
    const linked = window.__swItems.find(x => x.id === 'o').name, after = document.getElementById('swNameSum').textContent;
    find('احمد');
    return { sum, top, desc, linked, after, wide: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  expect(r.sum).toContain('50,000'); expect(r.sum).toContain('20,000'); expect(r.sum).toContain('30,000');
  expect(r.top).toContain('35,000');
  expect(r.desc).toContain('لا توجد عمليات');
  expect(r.linked).toBe('محامي'); expect(r.after).toContain('15,000');
  expect(r.wide).toBeLessThanOrEqual(1);
  await page.locator('#swSearch').scrollIntoViewIfNeeded();
  await page.screenshot({ path: '/tmp/sw-name.png' });
});

test('المنشرة: المصروف يمينًا والدخل يسارًا على الكمبيوتر، وتبويبان على الجوال', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openOffline(page, '/');
  await page.evaluate(() => {
    window.__swItems = [{id:'a',type:'out',date:'2026-12-01',name:'أحمد',desc:'خشب',amount:20000,at:1},{id:'b',type:'in',date:'2026-12-02',name:'أحمد',desc:'بيع',amount:50000,at:2}];
    document.getElementById('loginScreen').style.display = 'none';
    document.querySelector('.nav-item[data-view="sawmill"]').click();
  });
  const out = page.locator('#swOutPanel'), inn = page.locator('#swInPanel');
  await expect(out).toBeVisible(); await expect(inn).toBeVisible();
  await expect(page.locator('#swTabs')).toBeHidden();
  expect((await out.boundingBox()).x).toBeGreaterThan((await inn.boundingBox()).x);
  await out.scrollIntoViewIfNeeded(); await page.screenshot({ path: '/tmp/cols-desk.png' });
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(out).toBeVisible(); await expect(inn).toBeHidden();
  await page.locator('#swTabs [data-sw-tab="in"]').click();
  await expect(inn).toBeVisible(); await expect(out).toBeHidden();
  await page.locator('#swTabs').scrollIntoViewIfNeeded(); await page.screenshot({ path: '/tmp/cols-phone.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test('المنشرة: البحث على يسار التسجيل السريع، والاسم على يسار التاريخ', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openOffline(page, '/');
  await page.evaluate(() => {
    window.__swItems = [{id:'a',type:'out',date:'2026-12-01',name:'أحمد',desc:'خشب',amount:20000,at:1}];
    document.getElementById('loginScreen').style.display = 'none';
    document.querySelector('.nav-item[data-view="sawmill"]').click();
    const i = document.getElementById('swSearch'); i.value = 'أحمد'; i.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const box = async s => page.locator(s).boundingBox();
  const quick = await box('#swTop > .panel:nth-child(1)'), find = await box('#swTop > .panel:nth-child(2)');
  expect(find.x + find.width).toBeLessThanOrEqual(quick.x);
  expect(Math.abs(find.y - quick.y)).toBeLessThan(2);
  await expect(page.locator('#swText')).toHaveAttribute('placeholder', 'اكتب بنداً بكل سطر');
  await page.locator('#swTop').scrollIntoViewIfNeeded(); await page.screenshot({ path: '/tmp/top-desk.png' });
  await page.setViewportSize({ width: 390, height: 800 });
  const d = await box('#swDate'), n = await box('#swName');
  expect(n.x + n.width).toBeLessThanOrEqual(d.x);
  expect(Math.abs((n.y + n.height / 2) - (d.y + d.height / 2))).toBeLessThan(4);
  expect((await box('#swSearch')).y).toBeGreaterThan((await box('#swText')).y);
  await page.locator('#swDate').scrollIntoViewIfNeeded(); await page.screenshot({ path: '/tmp/top-phone.png' });
});
