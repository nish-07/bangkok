// Headless smoke test of the app UI with a fake Android bridge.
const path = require('path');
const { chromium } = require(process.env.PW || 'playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell' });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(() => {
    let store = '';
    window.__shared = [];
    window.AndroidBridge = {
      load: () => store, save: s => { store = s; },
      shareFile: (n, j) => window.__shared.push({ n, j }), shareText: t => window.__shared.push({ t }),
      pickFile: () => {}, hasSms: () => true, requestSms: () => {},
      readSms: () => JSON.stringify([
        { id: 1, address: 'NIYO', date: Date.now() - 3600e3, body: 'THB 1,240.00 spent on your Niyo Global card ending 4321 at 7-ELEVEN PATTAYA on 06-Dec-26.' },
        { id: 2, address: 'HDFCBK', date: Date.now() - 7200e3, body: '123456 is your OTP for txn of INR 2000' }
      ])
    };
  });
  await page.goto('file://' + path.resolve(__dirname, '../app/src/main/assets/index.html'));
  const names = ['Tharun', 'Arjun', 'Karthik', 'Vignesh', 'Surya'];
  const inputs = await page.$$('.s-name');
  for (let i = 0; i < 5; i++) await inputs[i].fill(names[i]);
  await page.click('#s-go');
  await page.click('text=Tharun');
  // hotel 10,000 split among everyone, paid by Tharun
  await page.click('#fab');
  await page.fill('#e-amt', '10000');
  await page.fill('#e-title', 'Pattaya hotel, 2 nights');
  await page.click('[data-cat="Hotel"]');
  await page.click('#e-save');
  // dinner paid by Arjun, 3 people
  await page.click('#fab');
  await page.fill('#e-amt', '1500');
  await page.fill('#e-title', 'Walking Street dinner');
  await page.selectOption('#e-paid', { label: 'Arjun' });
  await page.click('[data-who]:has-text("Vignesh")');
  await page.click('[data-who]:has-text("Surya")');
  await page.click('#e-save');
  const settle = await page.$$eval('[data-settle]', b => b.length);
  // tracker: wallet + top-up
  await page.click('nav [data-tab="me"]');
  await page.click('#add-wallet');
  await page.fill('#w-name', 'Niyo forex card');
  await page.click('#w-save');
  await page.fill('#t-inr', '28500');
  await page.click('#t-save');
  const walletText = await page.textContent('main');
  // SMS
  await page.click('nav [data-tab="sms"]');
  await page.click('#sms-scan');
  const smsCount = await page.$$eval('[data-sms-add]', b => b.length);
  await page.click('[data-sms-add]');
  const prefill = await page.inputValue('#e-amt');
  await page.click('#q-me');
  await page.click('#e-save');
  // sync export
  await page.click('nav [data-tab="more"]');
  await page.click('#sync-send');
  const shared = await page.evaluate(() => window.__shared[0]);
  await page.click('nav [data-tab="home"]');
  await page.screenshot({ path: path.resolve(__dirname, 'home.png') });
  await page.click('nav [data-tab="me"]');
  await page.screenshot({ path: path.resolve(__dirname, 'tracker.png') });
  console.log(JSON.stringify({
    errors, settle, walletHasBalance: walletText.includes('฿10,000'), smsCount, prefill,
    sharedName: shared && shared.n, sharedHasMe: shared && JSON.parse(shared.j).data.me !== undefined
  }, null, 1));
  await browser.close();
})();
