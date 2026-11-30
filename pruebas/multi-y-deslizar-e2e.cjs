const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  const errs=[]; p.on('pageerror', e=>errs.push(e.message));
  await p.goto('http://localhost:5199/');
  await p.getByText('Probar primero en modo demo').tap();
  await p.getByText('Balance del mes').waitFor();
  const n = () => p.evaluate(() => JSON.parse(localStorage.getItem('finanzas.demo')).movimientos.length);
  const n0 = await n();
  await p.getByRole('button', { name: 'Agregar movimiento' }).tap();
  const d = p.getByRole('dialog');
  await d.getByLabel('Monto').fill('12');
  await d.getByRole('button',{name:/Comida/}).tap();
  await d.getByRole('button',{name:'Añadir otro movimiento'}).tap();
  await d.getByLabel('Monto').fill('8');
  await d.getByRole('button',{name:/Transporte/}).tap();
  await p.screenshot({ path: D() + '/m1.png' });
  await d.getByRole('button',{name:'Guardar 2 movimientos'}).tap();
  await p.waitForTimeout(300);
  console.log('multi', n0, await n());
  // ingreso: tipo cambia categorías
  await p.getByRole('button', { name: 'Agregar movimiento' }).tap();
  await d.getByRole('button',{name:'Ingreso', exact:true}).tap();
  await d.getByLabel('Monto').fill('100');
  console.log('boton', await d.locator('button.btn').last().innerText());
  await p.keyboard.press('Escape');
  // swipe
  await p.getByRole('button',{name:'Movimientos'}).tap();
  const fila = p.locator('section.card button.relative').first();
  const bb = await fila.boundingBox();
  const cdp = await ctx.newCDPSession(p);
  const y = bb.y + bb.height/2;
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:bb.x+300,y}]});
  for (let i=1;i<=10;i++) await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:bb.x+300-i*20,y}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await p.waitForTimeout(300);
  console.log('tras deslizar', await n(), await p.getByRole('status').innerText());
  await p.getByRole('button',{name:'Deshacer'}).tap(); await p.waitForTimeout(300);
  console.log('tras deshacer', await n(), 'errs', errs);
  await b.close();
  function D(){return process.argv[2]}
})();
