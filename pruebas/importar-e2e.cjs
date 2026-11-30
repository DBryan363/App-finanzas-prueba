const { chromium } = require('playwright');
const D = require('os').tmpdir(); // capturas aquí
const DATOS = __dirname;
const URL_S = 'https://script.google.com/macros/s/FAKE/exec';
const CATS = [
  ['c1','Sueldo','ingreso'],['c4','Comida','gasto'],['c5','Transporte','gasto'],['c7','Servicios','gasto'],['c8','Salud','gasto'],['c9','Ocio','gasto'],['c10','Otros gastos','gasto'],
].map(([id,nombre,tipo]) => ({ id, nombre, tipo, icono: '•', color: '#5B6B8C', presupuesto: '' }));

async function sesion(b, { viejo = false, fallarEn = 0 } = {}) {
  const hoja = { movimientos: [{ id: 'x1', fecha: '2024-01-01', tipo: 'gasto', categoria: 'c4', monto: 999, nota: 'previo', creado: '' }], categorias: CATS.slice(), config: { nombre: '', moneda: 'PEN', metaAhorro: 1000, tema: 'claro' } };
  const log = { varios: 0, uno: 0, borrarVarios: 0 };
  const p = await b.newPage({ viewport: { width: 400, height: 860 } });
  const errores = []; p.on('pageerror', (e) => errores.push(e.message));
  await p.route(URL_S + '**', async (route) => {
    const req = route.request();
    const json = (o) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (req.method() === 'GET') return json({ ok: true, listo: true, nombreHoja: 'Prueba', urlHoja: 'https://docs.google.com/x', ...JSON.parse(JSON.stringify(hoja)) });
    const body = JSON.parse(req.postData());
    await new Promise((r) => setTimeout(r, 60));
    switch (body.accion) {
      case 'agregarVarios': {
        if (viejo) return json({ ok: false, error: 'Acción no válida: agregarVarios' });
        log.varios++;
        const ya = new Set(hoja.movimientos.map((m) => m.id));
        hoja.movimientos.push(...body.movs.filter((m) => !ya.has(m.id)));
        if (log.varios === fallarEn) return route.abort('connectionreset'); // se guardó pero la respuesta no llegó
        return json({ ok: true });
      }
      case 'agregar': log.uno++; hoja.movimientos.push(body.mov); return json({ ok: true });
      case 'borrarVarios': if (viejo) return json({ ok: false, error: 'Acción no válida: borrarVarios' }); log.borrarVarios++; { const q = new Set(body.ids); hoja.movimientos = hoja.movimientos.filter((m) => !q.has(m.id)); } return json({ ok: true });
      case 'borrar': hoja.movimientos = hoja.movimientos.filter((m) => m.id !== body.id); return json({ ok: true });
      case 'guardarCategorias': hoja.categorias = body.categorias; return json({ ok: true });
      case 'guardarConfig': hoja.config = body.config; return json({ ok: true });
      default: return json({ ok: false, error: 'Acción no válida: ' + body.accion });
    }
  });
  await p.goto('http://localhost:5199/');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.getByRole('button',{name:'Siguiente'}).click(); await p.getByRole('button',{name:'Siguiente'}).click();
  await p.getByPlaceholder('https://script.google.com/macros/s/…/exec').fill(URL_S);
  await p.getByRole('button', { name: /Conectar/ }).first().click();
  await p.getByText('Balance del mes').waitFor();
  await p.getByRole('button', { name: 'Ajustes' }).click();
  return { p, hoja, log, errores };
}

async function hastaCategorias(p, foto) {
  await p.getByRole('button', { name: 'Importar desde Excel' }).click();
  const dlg = p.getByRole('dialog');
  if (foto) await p.screenshot({ path: D + '/1-inicio.png' });
  await dlg.getByRole('button', { name: /Gastos/ }).click();
  await dlg.getByTestId('archivo').setInputFiles(DATOS + '/gastos-ejemplo.xlsx');
  await dlg.getByText('Revisar categorías').or(p.getByText('Revisar categorías')).first().waitFor();
  return dlg;
}

(async () => {
  const b = await chromium.launch();

  // 1) Flujo completo con un corte a mitad y reintento
  {
    const { p, hoja, log, errores } = await sesion(b, { fallarEn: 2 });
    const dlg = await hastaCategorias(p, true);
    await p.screenshot({ path: D + '/2-categorias.png' });
    const grupos = await dlg.locator('select').evaluateAll((s) => s.map((x) => x.getAttribute('aria-label') + ' = ' + x.selectedOptions[0].text));
    console.log('selects:', grupos);
    await dlg.getByRole('button', { name: 'Continuar' }).click();
    await p.screenshot({ path: D + '/3-revision.png' });
    const boton = await dlg.getByRole('button', { name: /^Importar \d+/ }).innerText();
    console.log('revisión:', boton, '| avisos:', (await dlg.locator('div.rounded-xl.px-3').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ')));
    await dlg.getByRole('button', { name: /^Importar \d+/ }).click();
    await dlg.getByText('Se cortó la carga').waitFor({ timeout: 10000 });
    await p.screenshot({ path: D + '/4-corte.png' });
    console.log('corte:', (await dlg.getByText(/Se guardaron/).innerText()), '| en hoja:', hoja.movimientos.length - 1);
    await dlg.getByRole('button', { name: 'Reintentar' }).click();
    await dlg.getByText(/importados/).waitFor({ timeout: 10000 });
    await p.screenshot({ path: D + '/5-listo.png' });
    const ids = hoja.movimientos.map((m) => m.id);
    console.log('listo:', await dlg.getByText(/importados/).innerText(), '| en hoja:', ids.length - 1, '| duplicados:', ids.length - new Set(ids).size, '| envíos en bloque:', log.varios);
    console.log('categoría Pendiente creada:', hoja.categorias.filter((c) => c.nombre === 'Pendiente').map((c) => c.id));
    console.log('palabras aprendidas:', hoja.config.palabras);
    const muestra = hoja.movimientos.find((m) => m.categoria === 'pend-gasto');
    console.log('ejemplo pendiente:', muestra);
    await dlg.getByRole('button', { name: /Ver los \d+ pendientes/ }).click();
    await p.waitForTimeout(300);
    await p.screenshot({ path: D + '/6-pendientes.png' });
    console.log('lista pendientes:', (await p.getByText(/todos los meses/).innerText()).replace(/\s+/g, ' '));
    // Historial y deshacer
    await p.getByRole('button', { name: 'Ajustes' }).click();
    await p.getByText('Importaciones anteriores').click();
    await p.screenshot({ path: D + '/7-historial.png' });
    p.once('dialog', (d) => d.accept());
    await p.getByRole('button', { name: 'Deshacer', exact: true }).click();
    await p.waitForTimeout(800);
    console.log('tras deshacer, en hoja:', hoja.movimientos.length, '(debe quedar 1, el previo) | borrarVarios:', log.borrarVarios, '| filas de historial:', await p.getByRole('button', { name: 'Deshacer', exact: true }).count());
    console.log('errores JS:', errores);
    await p.close();
  }

  // 2) Script antiguo: se guarda de uno en uno
  {
    const { p, hoja, log, errores } = await sesion(b, { viejo: true });
    const dlg = await hastaCategorias(p);
    await dlg.getByRole('button', { name: 'Continuar' }).click();
    await dlg.getByRole('button', { name: /^Importar \d+/ }).click();
    await p.waitForTimeout(1500);
    await p.screenshot({ path: D + '/8-lento.png' });
    console.log('antiguo, aviso lento:', await dlg.getByText(/versión antigua/).count(), '| guardados uno a uno hasta ahora:', log.uno);
    // Cierra la ventana: la carga sigue
    await dlg.getByRole('button', { name: 'Cerrar' }).click();
    await p.getByText(/Importando…/).waitFor();
    await p.waitForFunction(() => !document.body.innerText.includes('Importando…'), null, { timeout: 120000 });
    const ids = hoja.movimientos.map((m) => m.id);
    console.log('antiguo terminado: en hoja', ids.length - 1, '| duplicados', ids.length - new Set(ids).size, '| errores JS:', errores);
    await p.close();
  }

  // 3) App cerrada a mitad: al volver se ofrece continuar
  {
    const { p, hoja, errores } = await sesion(b, { fallarEn: 1 });
    const dlg = await hastaCategorias(p);
    await dlg.getByRole('button', { name: 'Continuar' }).click();
    await dlg.getByRole('button', { name: /^Importar \d+/ }).click();
    await dlg.getByText('Se cortó la carga').waitFor({ timeout: 10000 });
    await p.reload();
    await p.getByText('Balance del mes').waitFor();
    await p.getByRole('button', { name: 'Ajustes' }).click();
    console.log('tras reabrir:', (await p.getByText('Importación sin terminar').count()) ? 'se ofrece continuar' : 'NO aparece');
    await p.getByText('Importación sin terminar').click();
    await p.getByRole('dialog').getByRole('button', { name: 'Reintentar' }).click();
    await p.getByRole('dialog').getByText(/importados/).waitFor({ timeout: 10000 });
    const ids = hoja.movimientos.map((m) => m.id);
    console.log('reanudado: en hoja', ids.length - 1, '| duplicados', ids.length - new Set(ids).size, '| errores JS:', errores);
    await p.close();
  }
  await b.close();
})();
