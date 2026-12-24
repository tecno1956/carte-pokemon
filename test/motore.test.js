// Prove del motore dei prezzi. Si lanciano con: node --test
// Tutte le vendite qui sotto sono INVENTATE e servono solo a controllare i calcoli.
const test = require('node:test'), assert = require('node:assert/strict'), M = require('../motore.js');
const NOW = Date.UTC(2026, 11, 24, 12), ago = d => new Date(NOW - d * 864e5).toISOString().slice(0, 10);
const RATES = { USD: { '2026-12-18': .92, '2026-12-24': .9 } };
let id = 0;
const sale = (eur, days, o = {}) => M.record({ source: 'Prova', id: 'x' + ++id, url: 'https://esempio.it/' + id, date: ago(days), price: eur, cur: 'EUR', kind: 'venduta', lang: 'Italiano', cond: 'NM', title: 'Charizard ex 199/165', ...o }, RATES);
const T = (o = {}) => ({ mode: 'raw', lang: 'Italiano', cond: 'NM', number: '199', variant: M.variantOf(''), ...o });
const est = (records, o = {}) => M.estimate({ target: T(o.target), records, index: o.index, override: o.override, now: NOW });
const near = (a, b, e = .005) => assert.ok(Math.abs(a - b) <= e, `${a} invece di ${b}`);
const why = (r, t) => M.mismatch(r, T(t));

test('mediana: pari, dispari, vuota, non numeri', () => {
  assert.equal(M.median([3, 1, 2]), 2); assert.equal(M.median([4, 1, 3, 2]), 2.5); assert.equal(M.median([]), null); assert.equal(M.median([NaN, 5]), 5);
});
test('mediana con pesi: uguale a quella normale se i pesi sono uguali, segue i pesi se diversi', () => {
  for (const a of [[1, 2, 3], [1, 2, 3, 4], [5], [10, 40]]) near(M.wquantile(a.map(v => ({ v, w: 1 })), .5), M.median(a), 1e-9);
  assert.ok(M.wquantile([{ v: 10, w: 1 }, { v: 20, w: 9 }], .5) > 15); assert.equal(M.wquantile([], .5), null);
});
test('cambio: giorno esatto, festivo, troppo vecchio, valuta sconosciuta', () => {
  near(M.toEur(100, 'USD', '2026-12-24', RATES).eur, 90); const f = M.toEur(100, 'USD', '2026-12-20', RATES); near(f.eur, 92); assert.equal(f.rateDate, '2026-12-18');
  assert.equal(M.toEur(100, 'USD', '2026-12-01', RATES), null); assert.equal(M.toEur(100, 'YEN', '2026-12-24', RATES), null); assert.equal(M.toEur(100, 'EUR', null, null).eur, 100);
});
test('lingua letta dal titolo, senza indovinare', () => {
  assert.equal(M.langOf('Charizard ITA 199/165'), 'Italiano'); assert.equal(M.langOf('Pokemon Japanese 151'), 'Giapponese'); assert.equal(M.langOf('Charizard 199/165 look at it'), null); assert.equal(M.langOf('Japanese or English'), null);
});
test('voto: la variante del 10 resta separata', () => {
  assert.equal(M.gradeOf('Pristine 10'), '10 PRISTINE'); assert.equal(M.gradeOf('Gem Mint 10'), '10'); assert.equal(M.gradeOf('10'), '10'); assert.equal(M.gradeOf('9.5'), '9.5'); assert.equal(M.gradeOf('9,5'), '9.5'); assert.equal(M.gradeOf('Black Label'), '10 BLACK LABEL'); assert.equal(M.gradeOf('Pristine 10', 'BGS'), '10');
  const p = sale(500, 1, { mode: 'graded', grader: 'CGC', grade: 'Pristine 10' }), g = { mode: 'graded', grader: 'CGC', grade: '10' };
  assert.equal(why(p, g), 'altro voto'); assert.equal(why(p, { ...g, grade: 'Pristine 10' }), '');
  assert.equal(why(p, { ...g, grader: 'PSA', grade: 'Pristine 10' }), 'altro istituto'); assert.equal(why(p, {}), 'gradata');
});
test('stato della carta letto dal titolo', () => {
  assert.equal(M.condOf('Charizard NM'), 'NM'); assert.equal(M.condOf('Lightly Played'), 'LP'); assert.equal(M.condOf('damaged card'), 'PO'); assert.equal(M.condOf('Charizard 330 HP holo'), null); assert.equal(M.condOf('Charizard'), null);
});
test('filtro vendite: ogni differenza esclude la vendita e dice perché', () => {
  assert.equal(why(sale(100, 1)), '');
  assert.match(why(sale(100, 1, { lang: 'Inglese' })), /altra lingua/); assert.match(why(sale(100, 1, { lang: null, langGuess: 'Inglese' })), /probabile inglese/);
  assert.match(why(sale(100, 1, { cond: 'PL' })), /altro stato/); assert.equal(why(sale(100, 1, { cond: null }), { cond: 'LP' }), 'stato non indicato');
  assert.equal(why(sale(100, 1, { title: 'Charizard 6/165' })), 'numero di carta diverso'); assert.equal(why(sale(100, 1, { title: 'Lot of 5 Charizard' })), 'lotto o più carte');
  assert.match(why(sale(100, 1, { title: 'Charizard proxy' })), /non originale/); assert.equal(why(sale(100, 1, { kind: 'offerta' })), 'ancora in vendita');
  assert.equal(why(sale(100, 1, { title: 'Charizard reverse holo' })), 'reverse'); assert.equal(why(sale(100, 1, { title: 'Charizard 1st Edition' })), 'prima edizione');
  assert.equal(why(sale(100, 1), { variant: M.variantOf('1st edition') }), 'prima edizione non indicata');
  assert.equal(why(sale(100, 1, { cur: 'USD', date: '2020-01-01' })), 'cambio non disponibile');
});
test('PokeInvest: lingua non scritta = inglese probabile, mai prezzo italiano', () => {
  const s = { sale_id: 'ps_1', date: ago(0), price_usd: 100, platform: 'eBay', title: 'Charizard ex 199/165 NM', url: 'https://www.ebay.com/itm/1', status: 'counted' }, r = M.fromPokeInvest(s, {}, RATES);
  near(r.eur, 90); assert.equal(r.lang, null); assert.equal(r.langGuess, 'Inglese'); assert.ok(r.missing.includes('lingua') && r.missing.includes('spedizione'));
  assert.match(why(r), /probabile inglese/); assert.equal(why(r, { lang: 'Inglese' }), '');
  assert.equal(why(M.fromPokeInvest({ ...s, title: 'Charizard ex 199/165 ITALIAN' }, {}, RATES)), '');
  assert.match(why(M.fromPokeInvest({ ...s, status: 'held', held_reason: 'lot' }, {}, RATES), { lang: 'Inglese' }), /esclusa dalla fonte/);
  assert.equal(M.fromPokeInvest({ ...s, url: 'javascript:alert(1)' }, {}, RATES).url, null);
});
test('doppioni: stesso codice, stesso link, stessi dati', () => {
  const a = sale(100, 1), b = { ...a, url: null }, c = { ...sale(100, 1), url: a.url + '?utm=1' }, d = sale(100, 2, { id: null, url: null }), e = { ...d }, f = sale(100, 3, { id: null, url: null });
  const r = M.dedupe([a, b, c, d, e, f]); assert.equal(r.keep.length, 3); assert.equal(r.dup.length, 3);
  assert.equal(M.dedupe([M.record({ price: 5, kind: 'mano' }), M.record({ price: 5, kind: 'mano' })]).keep.length, 2);
});
test('anomalie: esclude il prezzo assurdo, tiene quelli normali', () => {
  const r = est([100, 102, 98, 101, 99, 900].map(p => sale(p, 5))); near(r.val, 100); assert.equal(r.n, 5); assert.match(r.excluded[0].why, /lontano/);
  assert.equal(M.outliers([100, 110, 90, 105, 95].map(p => sale(p, 5))).out.length, 0);
  assert.equal(est([sale(100, 1), sale(105, 1), sale(500, 1)]).n, 2);
});
test('stima: le vendite recenti pesano di più', () => {
  const r = est([sale(100, 80), sale(100, 85), sale(100, 88), sale(120, 1), sale(120, 2)]); assert.ok(r.val > 110, String(r.val)); assert.equal(r.days, 90);
});
test('periodi e andamento', () => {
  const r = est([sale(110, 2), sale(110, 10), sale(110, 20), sale(100, 40), sale(100, 50), sale(100, 60)]).periods;
  assert.deepEqual([r[7].n, r[30].n, r[90].n], [1, 3, 6]); near(r.trend, .1); assert.equal(est([sale(100, 1)]).trend, null);
});
test('le medie Cardmarket sono un dato solo e se miste restano poco affidabili', () => {
  const r = est([], { index: { val: 100, lo: 98, hi: 102, mixed: true, src: 'Cardmarket' } }); assert.equal(r.kind, 'indice'); assert.equal(r.n, 0); assert.equal(r.rel, 'bassa');
  assert.equal(est([], { index: { val: 100, lo: 98, hi: 102, src: 'Cardmarket' } }).rel, 'media');
});
test('nessun dato: dati insufficienti, nessun numero', () => { const r = est([]); assert.equal(r.kind, 'insufficiente'); assert.equal(r.val, null); assert.equal(M.advice(r, {}, 10, 25), null); });
test('Pullaxy: vale solo se scelto, e il calcolo resta visibile', () => {
  const v = [100, 101, 99].map(p => sale(p, 3)); near(est(v).val, 100); const r = est(v, { override: 150 }); assert.equal(r.val, 150); assert.equal(r.kind, 'scelto'); near(r.auto.val, 100);
});
test('prezzi scritti a mano: usati se soli, messi da parte con 3 vendite vere', () => {
  const m = p => M.record({ price: p, kind: 'mano', lang: 'Italiano', source: 'Tu' }); const r = est([m(40), m(50), m(60)]); near(r.val, 50); assert.notEqual(r.rel, 'buona');
  near(est([m(500), sale(100, 1), sale(100, 2), sale(100, 3)]).val, 100);
});
test('una vendita sola automatica non batte un indice, una scritta da te sì', () => {
  const s = sale(300, 1, { source: 'PokeInvest' }); assert.equal(est([s], { index: { val: 100, src: 'i' } }).kind, 'indice'); assert.equal(est([s], { index: { val: 100, mixed: true, src: 'i' } }).kind, 'indice'); assert.equal(est([sale(300, 1)], { index: { val: 100, mixed: true, src: 'i' } }).kind, 'vendite');
});
test('affidabilità: cresce con vendite vere, recenti e vicine', () => {
  const many = est(Array.from({ length: 20 }, (_, i) => sale(100 + i % 3, i))), few = est([sale(100, 200)]); assert.equal(many.rel, 'buona'); assert.equal(few.rel, 'bassa'); assert.ok(many.score > few.score && many.score <= 100 && many.why.length >= 4);
});
test('costi, commissioni e margini', () => {
  const vinted = { buyFix: .7, buyPct: 5, ship: 3 }; near(M.totalCost(100, vinted), 108.7); near(M.net(100, vinted), 100);
  near(M.maxBuy(100, vinted, 25), (75 - 3.7) / 1.05); const cm = { sellPct: 5, sellMax: 100, ship: 3 }; near(M.net(100, cm), 95); near(M.net(5000, cm), 4900);
  for (const f of [vinted, cm, { ...vinted, grading: 25, pack: 1.5 }]) { const a = M.maxBuy(200, f, 25), d = M.deal(a, 200, f, 25); near(d.margin, 25, 1e-6); assert.ok(d.ok); assert.equal(M.deal(a + 1, 200, f, 25).ok, false); }
  assert.equal(M.maxBuy(1, vinted, 25), 0);
});
test('consigli: rapida < valore < annuncio, spiegati', () => {
  const a = M.advice(est([sale(100, 1), sale(100, 1), sale(100, 1)]), {}, 10, 25); assert.deepEqual([a.quick, a.list], [90, 110]); near(a.buy, 75);
  const b = M.advice(est([70, 75, 100, 105, 110, 100].map(p => sale(p, 2))), {}, 10, 25); assert.ok(b.quick < 90 && b.quick >= 60); assert.match(b.quickWhy, /vendite vere/);
});
test('collezione: mercato separato da carte aggiunte, tolte e metodo cambiato', () => {
  assert.deepEqual(M.flow({ a: { v: 10, k: 1 }, b: { v: 5, k: 1 }, c: { v: 7, k: 1 } }, { a: { v: 12, k: 1 }, c: { v: 9, k: 2 }, d: { v: 20, k: 1 } }), { market: 2, added: 20, removed: 5, method: 2 });
});
