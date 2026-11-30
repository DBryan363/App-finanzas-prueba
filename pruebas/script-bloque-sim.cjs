const fs = require('fs');
const code = fs.readFileSync(require('path').join(__dirname, '../apps-script/Code.gs'), 'utf8');
function hojaFalsa(filas, maxRows) {
  const sh = { d: filas, max: maxRows,
    getLastRow() { return this.d.length; }, getMaxRows() { return this.max; },
    insertRowAfter() { this.max++; },
    getRange(r, c, n, m) { const s = this; return {
      getValues() { return s.d.slice(r - 1, r - 1 + n).map((x) => x.slice(c - 1, c - 1 + m)); },
      setValues(v) { v.forEach((row, i) => { s.d[r - 1 + i] = row; }); s.max = Math.max(s.max, s.d.length); } }; },
    deleteRows(r, n) { if (this.max - n < 2) throw new Error('no se pueden borrar todas'); this.d.splice(r - 1, n); this.max -= n; },
  };
  return sh;
}
const sh = hojaFalsa([['id','fecha','tipo','categoria','monto','nota','creado'], ['a','2024-01-01','gasto','c4',1,'',''], ['b','2024-01-02','gasto','c4',2,'','']], 3);
const ctx = { SpreadsheetApp: { getActive: () => ({ getSheetByName: () => sh }) } };
const f = new Function(...Object.keys(ctx), code + '; return { agregarVarios, borrarVarios };')(...Object.values(ctx));
const mov = (id) => ({ id, fecha: '2024-02-01', tipo: 'gasto', categoria: 'c4', monto: 5, nota: '', creado: 'x' });
console.log(f.agregarVarios([mov('i1'), mov('i2'), mov('a'), mov('i1')]), sh.d.map((r) => r[0]).join(','));
console.log(f.agregarVarios([mov('i1'), mov('i2'), mov('i3')]), sh.d.map((r) => r[0]).join(','));
console.log(f.borrarVarios(['i1', 'i3', 'a']), sh.d.map((r) => r[0]).join(','));
console.log(f.borrarVarios(['b', 'i2']), sh.d.map((r) => r[0]).join(','), 'max', sh.max);
