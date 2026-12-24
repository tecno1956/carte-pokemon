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
  assert.equal(M.condOf('Charizard NM'), 'NM'); assert.equal(M.condOf('Lightly Played'), 'EX'); assert.equal(M.condOf('Moderately Played'), 'GD'); assert.equal(M.condOf('Heavily Played'), 'PL'); assert.equal(M.condOf('LP/MP'), 'GD'); assert.equal(M.condOf('MP-HP 4/102'), 'PL'); assert.equal(M.condOf('damaged card'), 'PO'); assert.equal(M.condOf('Charizard 330 HP holo'), null); assert.equal(M.condOf('Charizard'), null);
});
test('filtro vendite: ogni differenza esclude la vendita e dice perché', () => {
  assert.equal(why(sale(100, 1)), '');
  assert.match(why(sale(100, 1, { lang: 'Inglese' })), /altra lingua/); assert.match(why(sale(100, 1, { lang: null, langGuess: 'Inglese' })), /probabile inglese/);
  assert.match(why(sale(100, 1, { cond: 'PL' })), /altro stato/); assert.equal(why(sale(100, 1, { cond: null }), { cond: 'LP' }), 'stato non indicato'); assert.equal(why(sale(100, 1, { cond: null })), 'stato non indicato');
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
  assert.equal(why(M.fromPokeInvest({ ...s, title: 'Charizard ex 199/165 NM ITALIAN' }, {}, RATES)), '');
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

/* ---------- aggiunte del collaudo del 24/12/2026 ---------- */
const PI = (o = {}) => M.fromPokeInvest({ sale_id: 'ps_' + ++id, date: ago(2), price_usd: 100, platform: 'TCGplayer', title: 'Charizard ex - 199/165 · Near Mint · Holofoil · English', url: null, status: 'counted', outlier: false, ...o }, { variant: M.variantOf('') }, RATES);
const EN = { lang: 'Inglese' };
test('dati mancanti o rotti: esclusi con motivo, mai un errore', () => {
  assert.equal(why(PI(), EN), '');
  for (const p of [null, undefined, NaN, 0, -5, '100']) assert.equal(why(PI({ price_usd: p }), EN), 'prezzo mancante o non valido');
  assert.equal(why(PI({ title: null }), EN), 'stato non indicato'); assert.doesNotThrow(() => M.fromPokeInvest({}, {}, null)); assert.equal(PI({ title: 7 }).title, '7');
  assert.equal(why(PI({ grader: 'GRADED', grade: null }), { ...EN, mode: 'graded', grader: 'PSA', grade: '10' }), 'altro istituto');
  assert.equal(why(PI({ grader: 'PSA', grade: null }), { ...EN, mode: 'graded', grader: 'PSA', grade: '10' }), 'voto non indicato');
  const r = est([PI({ date: null }), PI({ date: ago(400) })], { target: EN }); assert.equal(r.kind, 'insufficiente');
});
test('titoli TCGplayer: stato, lingua e reverse letti dal titolo', () => {
  assert.match(why(PI({ title: 'Lechonk · Lightly Played · Normal · English' }), EN), /altro stato: EX/);
  assert.equal(why(PI({ title: 'Lechonk · Near Mint · Reverse Holofoil · English' }), EN), 'reverse');
  assert.equal(why(PI({ title: 'Lechonk · Near Mint · Reverse Holofoil · English' }), { ...EN, variant: M.variantOf('Reverse') }), '');
  assert.match(why(PI({ title: 'Charizard ex · Near Mint · Holofoil · Japanese' }), EN), /altra lingua: giapponese/);
});
test('stampe che condividono il prodotto: solo quella giusta', () => {
  const n = M.variantOf('Normale'), rv = M.variantOf('Reverse'), f = M.variantOf('1a Edizione'), u = M.variantOf('illimitato');
  assert.ok(M.samePrint(n, 'Lechonk #181') && !M.samePrint(n, 'Lechonk [Reverse Holo] #181')); assert.ok(M.samePrint(rv, 'Lechonk [Reverse Holo] #181') && !M.samePrint(rv, 'Lechonk #181'));
  assert.ok(M.samePrint(f, 'Charizard [1st Edition] #4') && !M.samePrint(f, 'Charizard #4')); assert.ok(!M.samePrint(u, 'Charizard [Shadowless] #4'));
});
test('voti: PSA 9, PSA 10, CGC 10 e CGC Pristine 10 non si mescolano mai', () => {
  const all = [['PSA', '9'], ['PSA', '10'], ['CGC', '10'], ['CGC', 'Pristine 10'], ['BGS', '9.5'], ['BGS', 'Black Label 10']];
  for (const [g, v] of all) for (const [tg, tv] of all) assert.equal(why(PI({ grader: g, grade: v, title: 'Charizard 199/165 English' }), { ...EN, mode: 'graded', grader: tg, grade: tv }) === '', g === tg && v === tv, `${g} ${v} / ${tg} ${tv}`);
});
test('vendite non confrontabili: il prezzo non cambia di un centesimo', () => {
  const good = [100, 102, 98, 101, 99].map(p => sale(p, 5)), base = est(good).val;
  const bad = [{ lang: 'Inglese' }, { lang: 'Giapponese' }, { cond: 'PL' }, { cond: null }, { kind: 'offerta' }, { mode: 'graded', grader: 'PSA', grade: '10' }, { title: 'Charizard reverse' }, { title: 'Lotto Charizard' }, { title: 'Charizard 12/165' }, { title: 'Charizard read description' }, { price: null }, { date: ago(800) }].map(o => sale(5000, 1, o));
  const r = est([...good, ...bad]); assert.equal(r.val, base); assert.equal(r.n, 5); assert.equal(r.excluded.length, bad.length); assert.ok(r.excluded.every(x => x.why));
});
test('doppioni tra fonti: stesso oggetto eBay o stessa vendita senza link', () => {
  const a = sale(100, 1, { source: 'PokeInvest', url: 'https://www.ebay.com/itm/123456?x=1' }), b = sale(100, 1, { source: 'Scritta da te', url: 'https://www.ebay.it/itm/charizard-ex/123456' });
  assert.equal(M.dedupe([a, b]).dup.length, 1);
  const c = sale(77, 1, { platform: 'eBay', source: 'PokeInvest' }), d = sale(77, 1, { platform: 'eBay', source: 'Scritta da te', url: null }); assert.equal(M.dedupe([c, d]).dup.length, 1);
  /* due copie uguali vendute lo stesso giorno dalla stessa fonte restano due vendite */
  assert.equal(M.dedupe([PI(), PI()]).keep.length, 2); assert.equal(M.dedupe([a, { ...b, url: 'https://www.ebay.it/itm/999' }]).keep.length, 2);
});
test('periodi 7, 30 e 90 giorni ai bordi, elenco non completo segnalato', () => {
  const l = [1, 6, 8, 29, 31, 89, 91].map(d => sale(100, d)), p = M.periods(l, NOW); assert.deepEqual([p[7].n, p[30].n, p[90].n], [2, 4, 6]); assert.equal(p[90].partial, false);
  const q = M.periods([...l, sale(100, 2), sale(100, 40), sale(100, 50)], NOW, ago(20)); assert.equal(q[7].partial, false); assert.equal(q[30].partial, true); assert.equal(q.trend, null);
});
test('valute: ogni vendita con il cambio del suo giorno, senza cambio è esclusa', () => {
  near(PI({ date: '2026-12-24' }).eur, 90); near(PI({ date: '2026-12-19' }).eur, 92); assert.equal(why(PI({ date: '2026-11-01' }), EN), 'cambio non disponibile');
});
test('affidabilità: prezzi sparsi o lontani dall\'indice non sono mai "buona"', () => {
  const wide = est([10, 25, 40, 80, 160].map(p => sale(p, 3))); assert.notEqual(wide.rel, 'buona');
  const c = est([100, 101, 99, 100, 102].map(p => sale(p, 3)), { index: { val: 700, lo: 650, hi: 750, src: 'x' } }); assert.equal(c.rel, 'bassa'); assert.match(c.why.join(), /lontane dall'indice/);
  assert.equal(est([100, 101, 99, 100, 102].map(p => sale(p, 3)), { index: { val: 110, lo: 100, hi: 120, src: 'x' } }).rel, 'buona');
});
test('un indice non finge mai un numero di vendite', () => { const r = est([], { index: { val: 50, lo: 45, hi: 55, src: 'Cardmarket' } }); assert.equal(r.kind, 'indice'); assert.equal(r.n, 0); assert.doesNotMatch(r.src, /\d+ vendit/); });
test('segnale "anomalo" della fonte: vale per le gradate, le non gradate le giudica il motore', () => {
  assert.equal(M.outliers([PI({ outlier: true })]).keep.length, 1); assert.equal(M.outliers([PI({ outlier: true, grader: 'PSA', grade: '10' })]).keep.length, 0);
});
test('commissione non inserita: nessuna trattenuta inventata', () => { assert.equal(M.net(100, {}), 100); assert.equal(M.net(100, { sellPct: 5, pack: 1 }), 94); });

/* ---------- dati discordanti ---------- */
const run = (prices, index, o = {}) => M.estimate({ target: T(EN), records: prices.map((p, i) => sale(p, 2 + i, { lang: 'Inglese' })), index: index && { src: 'Indice', ...index }, now: NOW, ...o });
const around = v => [v * .97, v * .99, v, v * 1.01, v * 1.03];
test('341 contro 2.455: discordanti, nessun prezzo e nessun consiglio', () => {
  for (const [a, b] of [[341, 2455], [2455, 341]]) {
    const r = run(around(a), { val: b, mixed: true, shared: true }); assert.equal(r.kind, 'discordante'); assert.equal(r.val, null); assert.equal(M.advice(r, {}, 10, 25), null); assert.equal(M.hold(r), 'dati discordanti');
    near(r.split.sales.val, a, a * .005); assert.equal(r.split.sales.n, 5); assert.equal(r.split.index.val, b); assert.equal(r.split.index.n, 0); assert.equal(r.split.dates.length, 5); assert.ok(r.split.sales.why.length && r.split.index.why.length);
  }
});
test('886 contro 743: nessun blocco, contano gli altri fattori', () => {
  const r = run([747, 860, 912, 1100], { val: 743 }); assert.equal(r.kind, 'vendite'); assert.equal(r.split, null); assert.notEqual(r.rel, 'buona'); assert.equal(M.hold(r), ''); assert.ok(M.advice(r, {}, 10, 25));
  assert.equal(M.hold(run([886], { val: 743 })), 'meno di 3 vendite');
});
test('fonti coerenti e campione sufficiente: tutto come prima', () => { const r = run(around(280), { val: 283 }); assert.equal(r.kind, 'vendite'); assert.equal(r.rel, 'buona'); assert.equal(M.hold(r), ''); assert.equal(M.advice(r, {}, 10, 25).list, 308); });
test('soglia: 2 a 1 compreso, modificabile, centesimi esclusi', () => {
  const s = [100, 100, 100, 100, 100]; assert.equal(run(s, { val: 199 }).kind, 'vendite'); assert.equal(run(s, { val: 200 }).kind, 'discordante'); assert.equal(run(s, { val: 50 }).kind, 'discordante');
  assert.equal(run(s, { val: 250 }, { maxRatio: 3 }).kind, 'vendite'); assert.equal(run(s, { val: 160 }, { maxRatio: 1.5 }).kind, 'discordante'); assert.equal(run([.5, .5, .5], { val: .09 }).kind, 'vendite'); assert.equal(run(s, { val: 200 }, { maxRatio: 0 }).kind, 'discordante');
});
test('fonti non confrontabili: niente blocco, motivo indicato', () => {
  const r = run(around(100), { val: 900, ref: true }); assert.equal(r.kind, 'vendite'); assert.match(r.notCompared, /inglese/); assert.equal(run(around(100), { val: 900, no: 'x' }).notCompared, 'x');
  const pi = [100, 101, 99].map(p => PI({ price_usd: p })); assert.equal(M.estimate({ target: T(EN), records: pi, index: { val: 900, family: 'PokeInvest', src: 'i' }, now: NOW }).kind, 'vendite');
  /* vendite in un'altra lingua non creano un contrasto */
  assert.equal(M.estimate({ target: T(), records: pi, index: { val: 900, mixed: true, src: 'i' }, now: NOW }).kind, 'indice');
});
test('fonte assente: senza indice o senza vendite', () => {
  assert.equal(run(around(100), null).kind, 'vendite'); assert.equal(M.hold(run([], null)), 'dati insufficienti'); assert.equal(M.hold(run([], { val: 100 })), ''); assert.equal(M.hold(run([100, 101], null)), 'meno di 3 vendite');
  assert.match(M.hold(run([], { val: 100, shared: true })), /due versioni/); assert.match(M.hold(run([], { val: 100, ref: true })), /inglese/); assert.match(M.hold(run([], { val: 100, odd: true })), /instabile/);
});
test('secondo indice lontano: meno fiducia, ma non blocca', () => { const r = run(around(886), { val: 743 }, { refs: [{ val: 361, mixed: true }] }); assert.equal(r.kind, 'vendite'); assert.ok(r.score <= 60); assert.match(r.why.join(), /secondo indice/); assert.equal(run([], { val: 743 }, { refs: [{ val: 100 }] }).rel, 'bassa'); });
test('versione non confermata: nessun consiglio, nemmeno su un valore scelto', () => { assert.equal(M.hold(run(around(280), { val: 283 }), false), 'versione non confermata'); assert.equal(M.hold(run([], { val: 1 }, { choice: 50 }), false), 'versione non confermata'); });
test('una o due vendite lontane: stima come prima, ma senza consigli', () => { const r = run([300], { val: 100 }); assert.equal(r.kind, 'vendite'); assert.ok(r.split); assert.match(M.hold(r), /poche vendite/); });
test('scelta dell\'utente: fonte o valore, mai presentata come verificata', () => {
  const o = c => run(around(341), { val: 2455 }, { choice: c }); for (const [c, v] of [['vendite', 341], ['indice', 2455], [900, 900]]) { const r = o(c); assert.equal(r.kind, 'scelto'); near(r.val, v, 1); assert.equal(r.score, null); assert.equal(r.rel, 'non calcolata'); assert.match(r.why[0], /non un prezzo verificato/); assert.match(r.src, /da te/); assert.ok(r.split); assert.equal(M.hold(r), ''); assert.ok(M.advice(r, {}, 10, 25)); }
  for (const c of [0, -5, NaN, 'x', null]) assert.equal(o(c).kind, 'discordante'); assert.equal(run([], null, { choice: 'indice' }).kind, 'insufficiente');
});
test('prezzi scritti a mano lontani dall\'indice: bloccati finché non scegli', () => { const m = [100, 101, 99].map(p => M.record({ price: p, kind: 'mano', source: 'Tu', lang: 'Italiano' })), ix = { val: 900, mixed: true, src: 'i' }; assert.equal(est(m, { index: ix }).kind, 'discordante'); assert.equal(est(m, { index: ix, override: 500 }).val, 500); });
test('soglia alzata: valgono solo gli altri fattori di affidabilità', () => { const r = run(around(100), { val: 300 }, { maxRatio: 4 }); assert.equal(r.kind, 'vendite'); assert.equal(r.rel, 'buona'); assert.equal(M.hold(r), ''); });
test('Charizard prima edizione, solo indice 2.455 non attribuibile alla versione: riferimento, non valore', () => {
  const ix = { val: 2455, mixed: true, shared: true }, r = run([], ix);
  assert.equal(r.kind, 'indice'); assert.equal(r.val, 2455); assert.ok(M.unattributed(r)); assert.notEqual(M.hold(r), '');
  /* indice della versione esatta, vendite vere, scelta dell'utente: come prima */
  assert.equal(M.unattributed(run([], { val: 2455, mixed: true })), false); assert.equal(M.unattributed(run(around(2400), ix)), false);
  for (const c of ['indice', 3000]) assert.equal(M.unattributed(run([], ix, { choice: c })), false);
});
