/* Телефон ↔ екран през истинския код на сървъра, пуснат локално:
     npx wrangler dev -c relay/wrangler.jsonc --port 8787 --var ALLOW_LOCAL:1
     node tests/telefon.test.js */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), RELAY = 'ws://localhost:8787', SHOTS = process.env.SHOTS;
const server = http.createServer((q, s) => {
  let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'application/javascript', '.png': 'image/png' }[path.extname(f)] || 'text/plain' }); s.end(fs.readFileSync(f));
});
let fails = 0, n = 0; const ok = (c, m, x) => { n++; if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined ? '  [' + x + ']' : '')); };
(async () => {
  await new Promise(r => server.listen(0, r));
  const BASE = 'http://localhost:' + server.address().port + '/kabinet/', b = await chromium.launch(), errs = [];
  const page = async (opts) => { const c = await b.newContext(opts), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message));
    await c.addInitScript(r => { window.KABINET_RELAY = r; }, RELAY);
    await c.route(/gstatic|googleapis/, r => r.abort()); return p; };
  const tv = await page({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
  const start = async () => { await tv.goto(BASE); await tv.waitForTimeout(200); await tv.evaluate(() => { document.getElementById('auth').hidden = true; Kabinet.start('Демо'); }); };
  const info = () => tv.evaluate(() => document.getElementById('k-info').innerText.split('\n')[0]);
  const fits = () => tv.evaluate(() => document.documentElement.scrollHeight <= innerHeight);
  const w = ms => tv.waitForTimeout(ms || 250), shot = (p, f) => SHOTS && p.screenshot({ path: SHOTS + '/' + f + '.png' });
  await start(); ok(await fits(), 'менюто с 12 теста се събира на 960×540'); await shot(tv, 'home');
  await tv.click('[data-go=link]'); await w(600);
  ok(/Чака телефон/.test(await tv.innerText('#k-linkst')), 'екранът чака телефон'); ok(await fits(), 'екранът с кода се събира'); await shot(tv, 'qr');
  const room = await tv.evaluate(() => localStorage.getItem('kabinet.room.v1')); ok(/^[\w-]{22}$/.test(room), 'код от 22 знака');
  const ph = await page({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true });
  await ph.goto(BASE + 'telefon.html#r=' + room); await w(600);
  ok(/Свързан с екрана/.test(await ph.innerText('#st')), 'телефонът се свърза'); ok(/телефони: 1/.test(await tv.innerText('#k-linkst')), 'екранът го вижда');
  ok(await ph.locator('#tests button').count() === 12, 'телефонът показва 12 теста');
  await ph.click('[data-open=pics]'); await w(); ok(/Детски картинки/.test(await info()) && /ориентировъчно/.test(await info()), 'картинките се отварят от телефона', await info()); await shot(tv, 'pics');
  const v0 = await info(); await ph.click('[data-k=down]'); await w(); ok(await info() !== v0, 'По-дребно', await info());
  ok((await ph.innerText('#val')).slice(0, 5) === (await tv.evaluate(() => document.getElementById('k-info').innerText.split(' · ')[1])).slice(0, 5), 'телефонът показва същата стойност', await ph.innerText('#val'));
  for (let i = 0; i < 25; i++) await ph.click('[data-k=up]'); await w();
  await ph.click('[data-mode="2"]'); await w(); const box = await tv.evaluate(() => { const r = document.querySelector('#k-stage > div').getBoundingClientRect(), s = document.querySelector('#k-stage svg').getBoundingClientRect(); return { r: r.height / s.height, top: r.top, bot: r.bottom }; });
  ok(Math.abs(box.r - 1.8) < 0.01 && box.top >= 0 && box.bot <= 488, 'рамката е 1,8× и се събира при най-едрия размер', JSON.stringify(box)); await shot(tv, 'pic1'); await shot(ph, 'phone');
  await ph.click('[data-mode="3"]'); await w(); ok(/червено-зелено/.test(await info()), 'режим от телефона'); await ph.click('[data-mode="0"]');
  const h0 = await tv.innerHTML('#k-stage'); await ph.click('[data-k=ok]'); await w(); ok(await tv.innerHTML('#k-stage') !== h0, 'Разбъркай');
  await tv.keyboard.press('ArrowDown'); await w(); ok((await info()).includes((await ph.innerText('#val')).split(' · ')[0]), 'дистанционното на телевизора обновява и телефона');
  await ph.click('[data-k=back]'); await w(400); ok(await tv.isVisible('#k-home') && await ph.isVisible('#home'), 'Смени теста връща менюто'); await shot(ph, 'phone-home');
  for (const t of ['sloan','digits','e','c','duo','astig','jcc','balance','contrast','worth','maddox']) { await ph.click(`[data-open=${t}]`); await w(120); for (const k of ['up','down','right','left','ok']) { const l = ph.locator(`[data-k=${k}]`); if (await l.isVisible()) await l.click(); } await w(120);
    ok(await tv.evaluate(() => !/NaN|undefined/.test(document.getElementById('k-stage').innerHTML)) && await ph.isVisible('#test'), 'от телефона: ' + t); await ph.click('[data-k=back]'); await w(300); }
  await start(); await w(700); ok(/Свързан/.test(await ph.innerText('#st')), 'след рестарт на екрана телефонът се връща сам');
  await ph.goto(BASE + 'telefon.html'); await w(600); ok(/Свързан/.test(await ph.innerText('#st')), 'запазената страница работи без ново сканиране');
  await tv.click('[data-go=link]'); await w(300); await tv.click('[data-go=linknew]'); await w(700); ok(/не е свързан/.test(await ph.innerText('#st')), '„Нов код“ изключва стария телефон');
  const bad = await ph.evaluate(async R => { const s = await fetch(R.replace('ws', 'http') + '/r/short?role=tv').then(r => r.status).catch(() => 0); return s; }, RELAY); ok(bad === 404 || bad === 0, 'грешен код се отказва', bad);
  ok(!errs.length, 'без грешки в скрипта', errs.join('|'));
  await b.close(); server.close(); console.log(fails ? fails + ' НЕУСПЕШНИ' : 'ВСИЧКИ МИНАВАТ (' + n + ')'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('ГРЕШКА', e); process.exit(1); });
