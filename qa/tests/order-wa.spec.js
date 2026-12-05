const { test, expect } = require('@playwright/test');
const { openOffline } = require('./helpers');
test('صفحة الطلبية فيها زر واتساب جنب الطباعة والصورة بتتجهز', async ({ page, context }) => {
  await openOffline(page, '/');
  await page.evaluate(()=>{window.html2canvas=async()=>{const c=document.createElement('canvas');c.width=c.height=10;return c};});
  await page.evaluate(()=>{document.getElementById('loginScreen').style.display='none';window.__fjobsTest([{id:'j1',no:45,status:'بدون تنفيذ',at:Date.now(),cust:{name:'el wafa'},items:[{qty:'5.4',desc:'متر مربع: 1×1.8 بيج مصري'}]}]);window.__fjobsShow&&window.__fjobsShow();});
  const [pop] = await Promise.all([context.waitForEvent('page'), page.evaluate(()=>{const b=document.querySelector('[data-vw="j1"]');b.click()})]);
  await pop.route(()=>true, r=>r.abort());
  const btn = pop.locator('#pbWa');
  await expect(btn).toBeVisible();
  await expect(btn).toHaveText('📤 واتساب', {timeout: 20000});
  const bar = await pop.evaluate(()=>[...document.querySelectorAll('.pop-bar button')].map(b=>b.textContent));
  expect(bar).toEqual(['→ رجوع','📤 واتساب','🖨 طباعة']);
});
