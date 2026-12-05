const { test, expect } = require('@playwright/test');
const { openOffline } = require('./helpers');
const PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
test('الصور بتنتقل بالتحويل من نافذة التعديل', async ({ page }) => {
  await openOffline(page, '/');
  await page.evaluate(()=>{ invoices.push({id:'i1',docType:'simple',no:'5',date:'2026-12-01',delay:'15',clientName:'زبون',items:[{qty:2,desc:'حجر',unit:'',price:100,amount:200}],note:'ملاحظة مهمة',payments:[],productPhotos:[{id:'mirsam_drw_x',caption:'صورة قديمة'}]}); openInvoiceModal(invoices[0]); document.getElementById('invoiceOverlay').classList.add('show'); });
  await page.locator('#invoiceOverlay [data-ph-file]').setInputFiles({name:'a.png',mimeType:'image/png',buffer:Buffer.from(PNG,'base64')});
  await page.waitForTimeout(800);
  expect(await page.evaluate(()=>window.__phSnap('inv').length)).toBe(2);
  const menu = await page.evaluate(()=>{document.getElementById('btnConvInvoiceEdit').click();const m=document.getElementById('btnConvInvoiceEdit').parentNode.querySelector('.conv-menu');const b=m.querySelector('[data-target="receipt"]');const h=m.innerHTML;if(b)b.click();return h});
  await page.waitForTimeout(500);
  const r = await page.evaluate(()=>({n:window.__phSnap('rcp').length, newOne:window.__phSnap('rcp').filter(p=>!p.id&&p.img).length, cap:window.__phSnap('rcp')[0].caption, note:document.getElementById('rcpNote').value}));
  expect(r.n).toBe(2); expect(r.newOne).toBe(1); expect(r.cap).toBe('صورة قديمة'); expect(r.note).toContain('ملاحظة مهمة');
  // الزر القديم ➜🧾 بيحافظ عالملاحظة والمدة
  page.on('dialog', d=>d.accept());
  await page.evaluate(()=>{document.getElementById('receiptOverlay').classList.remove('show'); convertInvoiceToReceipt('i1');});
  const o = await page.evaluate(()=>({note:document.getElementById('rcpNote').value,dur:document.getElementById('rcpDuration').value,n:window.__phSnap('rcp').length}));
  expect(o.note).toContain('ملاحظة مهمة'); expect(o.dur).toBe('15'); expect(o.n).toBe(1);
});
