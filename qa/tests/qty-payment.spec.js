const { test, expect } = require('@playwright/test');
const { openOffline } = require('./helpers');

// خانة العدد (0.45) وسطر الدفعة الجاهز — في الوصل وفي Devis/Facture
for (const k of [
  { n: 'الوصل', open: 'openReceiptModal', ov: '#receiptOverlay', qty: '.it-qty', price: '.it-price', desc: '.it-desc', total: '#itemsTotalDisplay', body: '#paymentsBody', pm: '.pm-amount', add: '#btnAddPaymentRow', paid: '#paidTotalDisplay' },
  { n: 'المستند', open: 'openInvoiceModal', ov: '#invoiceOverlay', qty: '.inv-it-qty', price: '.inv-it-price', desc: '.inv-it-desc', total: '#invHTDisplay', body: '#invPaymentsBody', pm: '.inv-pm-amount', add: '#btnAddInvoicePaymentRow', paid: '#invPaidDisplay' },
]) {
  for (const width of [1280, 390]) {
    test(`${k.n}: العدد العشري والدفعة الجاهزة (${width})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 850 });
      const { errors } = await openOffline(page, '/');
      await page.evaluate(f => {
        document.querySelectorAll('#loginScreen,#loginOverlay').forEach(e => { e.style.display = 'none'; });
        for (let e = document.getElementById('receiptOverlay').parentElement; e; e = e.parentElement) if (getComputedStyle(e).display === 'none') e.style.display = 'block';
        window.eval(f)(null);
      }, k.open);
      const q = page.locator(`${k.ov} ${k.qty}`).first(), p = page.locator(`${k.ov} ${k.price}`).first();
      await p.fill('1000');
      const shown = () => q.evaluate(e => Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').get.call(e));
      for (const [typed, want, amt] of [['.45', '0.45', '450'], ['045', '0.45', '450'], ['45.', '0.45', '450'], ['45', '45', '45.000'], ['45.5', '45.5', '45.500'], ['0,45', '0.45', '450'], ['٠٫٤٥', '0.45', '450'], ['12.25', '12.25', '12.250']]) {
        await q.fill(''); await q.pressSequentially(typed);
        expect(await q.evaluate(e => e.value), 'قبل الخروج ' + typed).toBe(want);
        await expect(page.locator(k.total)).toContainText(amt);
        await p.focus();
        expect(await shown(), typed).toBe(want);
        await expect(page.locator(k.total)).toContainText(amt);
      }
      if (width > 700) {
        await page.locator(`${k.ov} .qty-sp [data-step="1"]`).first().click(); expect(await shown()).toBe('12.26');
        await page.locator(`${k.ov} .qty-sp [data-step="-1"]`).first().click(); expect(await shown()).toBe('12.25');
      } else await expect(page.locator(`${k.ov} .qty-sp`).first()).toBeHidden();
      const pm = page.locator(`${k.body} ${k.pm}`);
      await expect(pm).toHaveCount(1); await expect(pm).toHaveValue('');
      await page.click(k.add); await expect(pm).toHaveCount(1); await expect(pm).toBeFocused();
      await pm.pressSequentially('5000'); await page.click(k.add);
      await expect(pm).toHaveCount(2); await expect(pm.nth(1)).toBeFocused();
      await expect(page.locator(k.paid)).toContainText('5.000');
      if (process.env.SHOT) { await q.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOT}-${k.open}-${width}.png` }); await pm.last().scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOT}-${k.open}-${width}-pay.png` }); }
      // الحفظ الفعلي (بيانات وهمية في الذاكرة): العدد 0.45 ودفعة واحدة فقط دون السطر الفارغ
      await q.fill('45.'); await p.fill('20000');
      await page.locator(`${k.ov} ${k.desc}`).first().fill('درج');
      const saved = await page.evaluate(async f => {
        const rcp = f === 'openReceiptModal';
        document.getElementById(rcp ? 'rcpName' : 'invClientName').value = 'تجربة';
        await Promise.race([window.eval(rcp ? 'buildAndSaveReceiptFromForm' : 'buildAndSaveInvoiceFromForm')(), new Promise(r => setTimeout(r, 1500))]);
        const d = window.eval(rcp ? 'receipts' : 'invoices').find(x => (x.name || x.clientName) === 'تجربة');
        return d && { qty: d.items[0].qty, amount: d.items[0].amount, pays: d.payments.map(x => x.amount) };
      }, k.open);
      expect(saved).toEqual({ qty: 0.45, amount: 9000, pays: [5000] });
      // إعادة الفتح تعرض الدفعة وسطراً فارغاً واحداً
      await page.evaluate(([f, pmSel, body]) => {
        const r = window.eval(f === 'openReceiptModal' ? 'getReceiptPayments' : '(x=>x.payments)');
        const doc = { id: 'x1', no: 'T-1', date: '2027-01-02', name: 'تجربة', clientName: 'تجربة', docType: 'simple', items: [{ qty: 0.45, desc: 'درج', price: 1000, amount: 450 }], payments: [{ id: 'p1', date: '2027-01-02', amount: 100, method: 'نقدي' }] };
        r(doc); window.eval(f)(doc);
      }, [k.open, k.pm, k.body]);
      await expect(pm).toHaveCount(2); await expect(pm.nth(0)).toHaveValue('100'); await expect(pm.nth(1)).toHaveValue('');
      expect(await shown()).toBe('0.45');
      expect(errors).toEqual([]);
    });
  }
}
