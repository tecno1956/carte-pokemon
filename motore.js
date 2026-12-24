/* Motore dei prezzi: solo calcoli, niente pagina e niente rete, così si può provare con "node --test".
   Regole in breve (spiegate anche in LEGGIMI.md):
   - una vendita vale solo se carta, versione, lingua, stato e voto sono gli stessi;
   - le medie di un mercato sono UN dato solo, non tante vendite;
   - quello che manca viene detto, mai inventato. */
(function (root, make) {
  const M = make();
  if (typeof module === 'object' && module.exports) module.exports = M; else root.Motore = M;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const DAY = 864e5;
  const R = {
    minSales: 3,            // sotto questo numero le vendite non bastano da sole
    goodSales: 5,           // si usa il periodo più corto che ne ha almeno tante
    windows: [30, 90, 180, 365],
    halfLife: 30,           // ogni 30 giorni una vendita pesa la metà
    madLimit: 3.5, madFloor: 0.08, // filtro anomalie con almeno 5 vendite
    fewRatio: 3,            // con 3 o 4 vendite: fuori se 3 volte sopra o sotto la mediana
    maxRatio: 2,            // vendite e indice confrontabile: da qui in su i dati sono discordanti (si cambia in Impostazioni)
    minValue: 2,            // se entrambe le cifre sono sotto 2 euro la differenza sono centesimi: niente blocco
    rateDays: 7             // il cambio può essere al massimo di 7 giorni prima (festivi)
  };
  const isNum = n => typeof n === 'number' && isFinite(n);
  const plain = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const cent = n => Math.round(n * 100) / 100;

  /* ---------- statistica ---------- */
  function median(a) {
    a = a.filter(isNum).sort((x, y) => x - y);
    if (!a.length) return null;
    const m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }
  /* quantile con pesi: i punti stanno al centro del proprio peso, in mezzo si interpola.
     Con pesi uguali e q = 0,5 coincide con la mediana normale. */
  function wquantile(items, q) {
    const a = items.filter(x => isNum(x.v) && x.w > 0).sort((x, y) => x.v - y.v);
    if (!a.length) return null;
    const tot = a.reduce((s, x) => s + x.w, 0);
    let c = 0; const p = a.map(x => { const at = (c + x.w / 2) / tot; c += x.w; return at; });
    if (q <= p[0]) return a[0].v;
    for (let i = 1; i < a.length; i++) if (q <= p[i]) return a[i - 1].v + (a[i].v - a[i - 1].v) * (q - p[i - 1]) / (p[i] - p[i - 1]);
    return a[a.length - 1].v;
  }

  /* ---------- date e cambi ---------- */
  const time = d => { if (!d) return null; const t = new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? d + 'T12:00:00Z' : d).getTime(); return isNaN(t) ? null : t; };
  const age = (d, now) => { const t = time(d); return t == null ? null : Math.max(0, (now - t) / DAY); };
  /* rates: {USD:{'2026-12-24':0.93}}, euro per una unità. Prende il giorno giusto o l'ultimo prima. */
  function toEur(amount, cur, date, rates) {
    if (!isNum(amount)) return null;
    cur = String(cur || 'EUR').toUpperCase();
    if (cur === 'EUR') return { eur: amount, rate: 1, rateDate: null, cur };
    const t = rates && rates[cur], days = t ? Object.keys(t).sort() : [];
    if (!days.length) return null;
    const want = date ? String(date).slice(0, 10) : days[days.length - 1];
    const d = days.filter(x => x <= want).pop();
    if (!d || (time(want) - time(d)) / DAY > R.rateDays || !(t[d] > 0)) return null;
    return { eur: amount * t[d], rate: t[d], rateDate: d, cur };
  }

  /* ---------- lingua, stato, voto ---------- */
  const LANG = [['Italiano', /\b(italian[ao]?|ita)\b/], ['Giapponese', /\b(japan(ese)?|jpn|jap|giappones[ei])\b/], ['Francese', /\b(french|francais[e]?|frances[ei])\b/], ['Tedesco', /\b(german|deutsch[e]?|tedesc[ao])\b/], ['Spagnolo', /\b(spanish|espanol|spagnol[ao])\b/], ['Coreano', /\b(korean?|corean[ao])\b/], ['Cinese', /\b(chinese|cinese|s-?chinese|t-?chinese)\b/], ['Portoghese', /\b(portuguese|portoghese)\b/], ['Inglese', /\b(english|eng|ingles[ei])\b/]];
  const langOf = t => { t = plain(t); const h = LANG.filter(([, r]) => r.test(t)); return h.length === 1 ? h[0][0] : null; };
  const CONDS = ['NM', 'EX', 'GD', 'LP', 'PL', 'PO'];
  /* scala americana -> europea: Lightly Played = EX, Moderately Played = GD, Heavily Played = PL.
     Con due stati nel titolo vale il peggiore. */
  function condOf(t) {
    t = plain(t).replace(/\b\d+ ?hp\b|\bhp ?\d{2,3}\b(?! ?\/)/g, ' ');
    if (/\b(damaged|poor|creased?|dmg|rovinat[ao]|strappat[ao])\b/.test(t)) return 'PO';
    if (/\b(heavily played|heavy play|hp|molto giocat[ao])\b/.test(t)) return 'PL';
    if (/\b(moderately played|moderate play|mp)\b/.test(t)) return 'GD';
    if (/\b(lightly played|light play|lp|excellent)\b/.test(t)) return 'EX';
    if (/\b(near mint|nm|nm\/m|nm-mt|mint)\b/.test(t)) return 'NM';
    return null;
  }
  /* il voto porta con sé la sua variante: CGC Pristine 10 non è CGC Gem Mint 10 */
  function gradeOf(g, grader) {
    const t = plain(g).replace(',', '.');
    if (/black/.test(t)) return '10 BLACK LABEL';
    /* per BGS il 10 è già "Pristine": è lo stesso voto */
    if (/pristine/.test(t)) return graderOf(grader) === 'bgs' ? '10' : '10 PRISTINE';
    const n = (t.match(/\b(10|[1-9](?:\.5)?)\b/) || [])[1] || null;
    if (!n) return /auth/.test(t) ? 'AUTH' : null;
    if (n !== '10') return n;
    return /perfect|flawless/.test(t) ? '10 PERFECT' : '10';
  }
  const graderOf = g => plain(g).replace(/\b(graded|grading)\b/g, '').replace(/[^a-z0-9]/g, '');
  /* variante: solo le differenze che cambiano il prezzo */
  function variantOf(t) {
    t = plain(t);
    return { first: /\b1st[- ]?ed|\b1st\b|first edition|prima ediz|1a ediz/.test(t), reverse: /reverse|\brev holo\b/.test(t), shadowless: /shadowless|senza ombra/.test(t), promo: /\b(staff|prerelease|stamped|promo)\b/.test(t) };
  }
  const isLot = t => /\b(lot|lotto|lots|bundle|playset|choose|pick your|you pick|complete set|master set|set completo|scegli)\b|\b[2-9]\s?x\b|\bx\s?[2-9]\b/.test(plain(t));
  const isFake = t => /\b(proxy|replica|custom|fake|fan ?art|orica|sticker|adesivo|metal|metallic|jumbo|oversized|digital|code card|empty)\b/.test(plain(t));
  /* due stampe che condividono lo stesso prodotto: è quella cercata? */
  function samePrint(want, name) { const v = variantOf(name); return v.first === want.first && v.reverse === want.reverse && (want.first || v.shadowless === want.shadowless); }
  function numberOf(t) { const m = plain(t).match(/\b([a-z]{0,4}\d{1,3}[a-z]?)\s?\/\s?([a-z]{0,4}\d{1,3})\b/); return m ? m[1].replace(/^([a-z]*)0+(?=\d)/, '$1') : null; }

  /* ---------- vendite ----------
     kind: 'venduta' (conclusa), 'offerta' (ancora in vendita), 'mano' (scritta senza dettagli) */
  function record(o, rates) {
    const c = toEur(o.price, o.cur, o.date, rates), miss = [];
    const r = { id: null, url: null, date: null, ship: null, lang: null, langGuess: null, cond: null, grader: null, grade: null, variant: null, title: '', mode: 'raw', ...o, cur: String(o.cur || 'EUR').toUpperCase(), eur: c ? c.eur : null, rate: c ? c.rate : null, rateDate: c ? c.rateDate : null };
    if (!r.date) miss.push('data'); if (!r.lang) miss.push('lingua'); if (r.ship == null) miss.push('spedizione');
    if (r.mode === 'raw' && !r.cond) miss.push('stato'); if (!r.url) miss.push('link'); if (!r.variant) miss.push('versione');
    r.missing = miss; return r;
  }
  /* una vendita di PokeInvest: il catalogo inglese non dice la lingua, la si legge nel titolo */
  function fromPokeInvest(s, o, rates) {
    const t = String(s.title ?? ''), gr = s.grader && !/^(raw|ungraded|none)$/i.test(s.grader), lang = langOf(t);
    return record({ source: 'PokeInvest', platform: s.platform || '', id: s.sale_id || null, url: /^https:\/\//.test(s.url || '') ? s.url : null, date: s.date, price: s.price_usd, cur: 'USD', kind: 'venduta', title: t, lang, langGuess: lang ? null : o.catalogLang || 'Inglese', mode: gr ? 'graded' : 'raw', grader: gr ? s.grader : null, grade: gr ? s.grade : null, cond: gr ? null : condOf(t), variant: o.variant || null, outlier: s.outlier === true, held: s.status === 'held' ? s.held_reason || 'esclusa dalla fonte' : null }, rates);
  }

  function dedupe(list) {
    const seen = new Set, pair = new Map, keep = [], dup = [];
    for (const r of list) {
      /* lo stesso oggetto eBay ha lo stesso numero su ebay.it e ebay.com */
      const item = r.url && (r.url.match(/^https?:\/\/(?:www\.)?ebay\.[a-z.]+\/itm\/(?:[^/?#]*\/)?(\d+)/i) || [])[1];
      const link = item ? 'ebay ' + item : r.url && r.url.replace(/[?#].*$/, '').replace(/\/$/, ''), keys = [];
      if (r.id) keys.push('i|' + r.source + '|' + r.id);
      if (link) keys.push('u|' + link);
      /* senza codice né link: stessa piattaforma, giorno, prezzo, voto e titolo */
      if (!r.id && !link && r.date && r.kind !== 'mano') keys.push(['d', plain(r.platform || r.source), String(r.date).slice(0, 10), r.cur, r.price, r.grader, r.grade, plain(r.title)].join('|'));
      /* la stessa vendita arrivata da due fonti, una senza link: stessa piattaforma, giorno, prezzo e voto */
      const soft = r.date && r.kind === 'venduta' ? [plain(r.platform || r.source), String(r.date).slice(0, 10), r.cur, r.price, graderOf(r.grader), gradeOf(r.grade, r.grader)].join('|') : null;
      const twin = soft && (pair.get(soft) || []).some(x => x.source !== r.source && (!x.link || !link));
      if (soft) pair.set(soft, [...(pair.get(soft) || []), { source: r.source, link }]);
      if (twin || keys.some(k => seen.has(k))) dup.push({ ...r, why: 'doppione' }); else keep.push(r);
      keys.forEach(k => seen.add(k));
    }
    return { keep, dup };
  }

  /* la vendita è della stessa carta? '' = sì, altrimenti il motivo per cui è esclusa */
  function mismatch(r, t) {
    if (r.held) return 'esclusa dalla fonte: ' + r.held;
    if (!isNum(r.price) || r.price <= 0) return 'prezzo mancante o non valido';
    if (r.eur == null) return 'cambio non disponibile';
    if (r.kind === 'offerta') return 'ancora in vendita';
    if (isLot(r.title)) return 'lotto o più carte';
    if (isFake(r.title)) return 'copia, formato diverso o oggetto non originale';
    if (/\bread desc(ription)?\b/.test(plain(r.title))) return 'il titolo rimanda a un difetto nella descrizione';
    const n = numberOf(r.title), want = t.number && String(t.number).toLowerCase().split('/')[0].replace(/^([a-z]*)0+(?=\d)/, '$1');
    if (n && want && n !== want) return 'numero di carta diverso';
    if (r.mode !== t.mode) return r.mode === 'graded' ? 'gradata' : 'non gradata';
    if (t.mode === 'graded') {
      if (graderOf(r.grader) !== graderOf(t.grader)) return 'altro istituto';
      const a = gradeOf(r.grade, r.grader), b = gradeOf(t.grade, t.grader);
      if (!a || !b) return 'voto non indicato';
      if (a !== b) return 'altro voto';
    }
    const l = r.lang || r.langGuess;
    if (l && l !== t.lang) return r.lang ? 'altra lingua: ' + l.toLowerCase() : 'lingua non indicata, probabile ' + l.toLowerCase();
    if (r.source === 'PokeInvest' && !l) return 'lingua non indicata';
    if (r.title && t.variant) {
      const v = variantOf(r.title);
      if (v.first && !t.variant.first) return 'prima edizione';
      if (v.reverse && !t.variant.reverse) return 'reverse';
      if (v.shadowless && !t.variant.shadowless && !t.variant.first) return 'senza ombra';
      if (t.variant.first && !v.first && !(r.variant && r.variant.first)) return 'prima edizione non indicata';
    }
    if (t.mode === 'raw' && r.kind !== 'mano') {
      if (r.cond && r.cond !== t.cond) return 'altro stato: ' + r.cond;
      /* mai dare per perfetta una carta di cui non si conosce lo stato */
      if (!r.cond) return 'stato non indicato';
    }
    return '';
  }

  function outliers(list) {
    const keep = [], out = [], a = [];
    /* per le non gradate la fonte confronta stati diversi e segna anomale le carte perfette: decide il filtro qui sotto */
    for (const r of list) r.outlier && r.mode === 'graded' ? out.push({ ...r, why: 'prezzo anomalo segnalato dalla fonte' }) : a.push(r);
    if (a.length < 3) return { keep: a, out };
    const lg = a.map(r => Math.log(r.eur)), m = median(lg);
    const lim = a.length >= 5 ? R.madLimit * Math.max(R.madFloor, 1.4826 * median(lg.map(x => Math.abs(x - m)))) : Math.log(R.fewRatio);
    a.forEach((r, i) => Math.abs(lg[i] - m) > lim ? out.push({ ...r, why: 'prezzo troppo lontano dagli altri' }) : keep.push(r));
    return { keep, out };
  }

  function weight(r, now) {
    const d = age(r.date, now);
    let w = d == null ? 0.35 : Math.pow(0.5, d / R.halfLife);
    if (!r.lang) w *= 0.7;
    if (r.kind === 'mano') w *= 0.7;
    return Math.max(w, 1e-4);
  }

  /* 7, 30 e 90 giorni, più l'andamento: ultimi 30 giorni contro i 60 precedenti */
  /* from: prima di questa data la fonte non ha mandato tutte le vendite */
  function periods(list, now, from) {
    const cov = from ? age(from, now) : Infinity;
    const o = {}, d = list.map(r => ({ v: r.eur, a: age(r.date, now) })).filter(x => x.a != null);
    for (const n of [7, 30, 90]) { const a = d.filter(x => x.a <= n).map(x => x.v); o[n] = { n: a.length, median: median(a), partial: cov < n }; }
    const a = d.filter(x => x.a <= 30).map(x => x.v), b = d.filter(x => x.a > 30 && x.a <= 90).map(x => x.v);
    o.trend = cov >= 90 && a.length >= R.minSales && b.length >= R.minSales ? median(a) / median(b) - 1 : null;
    return o;
  }

  const label = s => s >= 65 ? 'buona' : s >= 40 ? 'media' : 'bassa';
  /* punteggio 0-100: qualità 35, quantità 30, recenza 20, coerenza 15 */
  function reliability(used, now, lo, hi, val) {
    const n = used.length, why = [], full = used.filter(r => r.kind === 'venduta' && r.lang && r.url && (r.mode === 'graded' || r.cond)).length, sold = used.filter(r => r.kind === 'venduta').length;
    const q = 35 * (full + (sold - full) * 0.65 + (n - sold) * 0.35) / n;
    why.push(sold === n ? full === n ? 'vendite concluse con lingua, stato o voto e link' : 'vendite concluse, ma con dati mancanti' : sold ? 'in parte prezzi scritti a mano senza dettagli' : 'prezzi scritti a mano senza dettagli');
    const k = Math.min(30, 30 * Math.log2(1 + n) / Math.log2(21)); why.push(n === 1 ? 'una sola vendita' : n < 5 ? `solo ${n} vendite` : `${n} vendite`);
    const ag = median(used.map(r => age(r.date, now)).filter(isNum)), e = ag == null ? 0 : ag <= 14 ? 20 : ag <= 30 ? 15 : ag <= 90 ? 8 : 2;
    why.push(ag == null ? 'date mancanti' : ag <= 30 ? 'recenti' : ag <= 90 ? 'degli ultimi 3 mesi' : 'vecchie di mesi');
    const sp = val > 0 ? (hi - lo) / val : 9, c = n < 3 ? 0 : sp <= .15 ? 15 : sp <= .3 ? 10 : sp <= .5 ? 5 : 0;
    if (n >= 3) why.push(sp <= .3 ? 'prezzi vicini tra loro' : 'prezzi molto diversi tra loro');
    let s = Math.round(q + k + e + c); if (n < R.minSales || sp > 1) s = Math.min(s, 35); if (n < R.goodSales || sp > .5) s = Math.min(s, 60); if (!sold) s = Math.min(s, 55);
    return { score: s, label: label(s), why };
  }

  /* un indice (Cardmarket, TCGplayer) è un dato solo; se mescola le lingue resta "bassa" */
  function fromIndex(ix) {
    if (!ix || !(ix.val > 0)) return null;
    const sp = ix.lo && ix.hi ? ix.hi / ix.lo : 1.3, base = ix.mixed || ix.shared || ix.ref ? 30 : ix.odd ? 30 : 55;
    const s = Math.max(10, Math.round(base - (sp > 1.8 ? 20 : sp > 1.3 ? 10 : 0))), why = ['un solo indice di mercato, non singole vendite'];
    if (ix.mixed) why.push('mescola lingue e stati'); if (ix.shared) why.push('non separa due versioni della carta'); if (ix.ref) why.push('riguarda carte in inglese, non la tua lingua'); if (ix.odd) why.push('valore instabile o poche vendite'); if (sp > 1.3) why.push('oscilla molto');
    return { kind: 'indice', val: ix.val, lo: ix.lo ?? null, hi: ix.hi ?? null, n: 0, score: s, rel: label(s), why, src: ix.src, date: ix.date ?? null, mixed: !!ix.mixed, shared: !!ix.shared, ref: !!ix.ref, odd: !!ix.odd, counted: !!ix.family };
  }

  /* si possono confrontare queste vendite con questo indice? '' = sì, altrimenti il motivo */
  function comparable(ix, used) {
    if (ix.ref) return 'riguarda carte in inglese, non la tua lingua';
    if (ix.no) return ix.no;
    if (ix.family && used.length && used.every(r => r.source === ix.family)) return 'nasce dalle stesse vendite';
    return '';
  }
  const ratio = (a, b) => Math.max(a, b) / Math.min(a, b);

  /* index: indice principale (stessa lingua, se c'è). refs: altri indici, solo come controllo.
     choice: scelta esplicita dell'utente: 'vendite', 'indice' oppure un numero.
     target: {mode, lang, cond, grader, grade, variant, number}. override: valore scelto apposta dall'utente */
  function estimate({ target, records = [], index = null, override = null, now = Date.now(), from = null, refs = [], choice = null, maxRatio = R.maxRatio }) {
    const { keep, dup } = dedupe(records), fit = [], out = [...dup];
    for (const r of keep) { const why = mismatch(r, target); why ? out.push({ ...r, why }) : fit.push(r); }
    /* oltre un anno non conta; senza data solo i prezzi scritti a mano */
    const live = fit.filter(r => { const a = age(r.date, now), ok = a == null ? r.kind === 'mano' : a <= 365; if (!ok) out.push({ ...r, why: a == null ? 'data mancante' : 'più vecchia di un anno' }); return ok; });
    const o = outliers(live); out.push(...o.out);
    /* i prezzi a mano senza dettagli non si mescolano a tre o più vendite verificate */
    const sold = o.keep.filter(r => r.kind === 'venduta'); let base = o.keep;
    if (sold.length >= R.minSales) { base = sold; out.push(...o.keep.filter(r => r.kind === 'mano').map(r => ({ ...r, why: 'prezzo senza dettagli: bastano le vendite verificate' }))); }
    let used = base, days = null;
    for (const w of R.windows) { const a = base.filter(r => { const g = age(r.date, now); return g != null && g <= w; }); if (a.length >= R.goodSales) { used = a; days = w; break; } }
    if (days) out.push(...base.filter(r => !used.includes(r)).map(r => ({ ...r, why: `più vecchia di ${days} giorni: bastano le più recenti` })));
    const per = periods(base, now, from), res = { used, excluded: out, periods: per, trend: per.trend, days, index: fromIndex(index) };
    let sales = null;
    if (used.length) {
      const it = used.map(r => ({ v: r.eur, w: weight(r, now) })), val = wquantile(it, .5), many = used.length >= 5;
      const lo = many ? wquantile(it, .2) : Math.min(...used.map(r => r.eur)), hi = many ? wquantile(it, .8) : Math.max(...used.map(r => r.eur)), rl = reliability(used, now, lo, hi, val), s = used.filter(r => r.kind === 'venduta').length, n = used.length;
      sales = { kind: 'vendite', val, lo, hi, n, score: rl.score, rel: rl.label, why: rl.why, src: s === n ? `Mediana di ${n} ${n === 1 ? 'vendita conclusa' : 'vendite concluse'}${days ? ` negli ultimi ${days} giorni` : ''}` : s ? `Mediana di ${n} prezzi, di cui ${s} ${s === 1 ? 'vendita conclusa' : 'vendite concluse'}` : `Mediana di ${n} ${n === 1 ? 'prezzo scritto' : 'prezzi scritti'} da te` };
    }
    res.sales = sales;
    /* vendite contro indice. Nessuno dei due è considerato giusto: se divergono troppo il prezzo non si dà */
    const cap = (o, s) => { o.score = Math.min(o.score, s); o.rel = label(o.score); }, lim = maxRatio > 1 ? maxRatio : R.maxRatio;
    const apart = (a, b) => Math.max(a, b) >= R.minValue && ratio(a, b) >= lim, rest = refs.filter(x => x && x.val > 0);
    let split = null;
    if (sales && res.index) {
      const no = comparable(index, used), far = ratio(sales.val, res.index.val);
      res.notCompared = no || null;
      if (!no && apart(sales.val, res.index.val)) split = { ratio: far, limit: lim, manual: used.every(r => r.kind === 'mano'), sales, index: res.index, dates: used.map(r => r.date && String(r.date).slice(0, 10)).filter(Boolean).sort() };
      if (far >= lim && (!no || no === 'nasce dalle stesse vendite') || split) { sales.clash = true; cap(sales, 35); sales.why = [...sales.why, 'molto lontane dall\'indice di mercato: controlla prima di fidarti']; }
      /* il secondo indice è meno confrontabile: abbassa la fiducia, non blocca */
      else if (rest.some(x => !comparable(x, used) && apart(sales.val, x.val))) { cap(sales, 60); sales.why = [...sales.why, 'un secondo indice, meno confrontabile, è molto lontano']; }
    } else if (res.index && !sales && rest.some(x => !comparable(x, []) && apart(res.index.val, x.val))) { cap(res.index, 35); res.index.why = [...res.index.why, 'due indici danno valori molto diversi']; }
    res.split = split;
    /* una o due vendite trovate in automatico sono un indizio: non battono un indice di mercato */
    const weak = sales && sales.n < R.minSales && used.every(r => r.source === 'PokeInvest') && res.index;
    const auto = sales && !weak ? sales : res.index;
    res.auto = auto || null;
    if (override > 0) return { ...res, kind: 'scelto', val: override, lo: null, hi: null, n: 0, score: null, rel: 'non calcolata', why: ['valore scelto da te al posto del calcolo'], src: 'Valore Pullaxy, scelto da te' };
    const picked = choice === 'vendite' ? sales : choice === 'indice' ? res.index : null;
    if (picked || (isNum(choice) && choice > 0)) return { ...res, kind: 'scelto', val: picked ? picked.val : choice, lo: picked ? picked.lo : null, hi: picked ? picked.hi : null, n: picked ? picked.n : 0, score: null, rel: 'non calcolata', why: ['scelta tua, non un prezzo verificato automaticamente'], src: picked ? `${picked.src}. Fonte scelta da te` : 'Valore scritto da te' };
    /* con una o due vendite il campione è troppo piccolo per dire chi sbaglia: resta la stima, ma senza consigli (vedi hold) */
    if (split && sales.n >= R.minSales) return { ...res, kind: 'discordante', val: null, lo: null, hi: null, n: sales.n, score: Math.min(35, sales.score), rel: 'bassa', why: sales.why, src: '' };
    if (!auto) return { ...res, kind: 'insufficiente', val: null, lo: null, hi: null, n: 0, score: 0, rel: 'bassa', why: ['dati insufficienti'], src: '' };
    return { ...res, ...auto };
  }

  /* ---------- soldi ---------- */
  /* buyFix/buyPct: protezione pagata da chi compra; sellPct/sellFix/sellMax: commissione di chi vende */
  const totalCost = (ask, f) => ask + (f.buyFix || 0) + ask * (f.buyPct || 0) / 100 + (f.ship || 0) + (f.grading || 0);
  function net(price, f) { let c = price * (f.sellPct || 0) / 100; if (f.sellMax > 0) c = Math.min(c, f.sellMax); return price - c - (f.sellFix || 0) - (f.pack || 0); }
  /* il margine è la parte dell'incasso netto che resta come guadagno */
  const maxBuy = (val, f, margin) => Math.max(0, (net(val, f) * (1 - (margin || 0) / 100) - (f.buyFix || 0) - (f.ship || 0) - (f.grading || 0)) / (1 + (f.buyPct || 0) / 100));
  function deal(ask, val, f, margin) { const cost = totalCost(ask, f), inc = net(val, f), gain = inc - cost; return { cost, net: inc, gain, margin: inc > 0 ? gain / inc * 100 : null, ok: ask <= maxBuy(val, f, margin) + 1e-9 }; }
  const nice = n => n >= 20 ? Math.round(n) : n >= 2 ? Math.round(n * 2) / 2 : Math.max(1, Math.round(n * 10) / 10);
  /* perché NON dare prezzi consigliati; '' = si possono dare. confirmed: la versione della carta è sicura */
  function hold(e, confirmed = true) {
    if (!e || e.kind === 'insufficiente') return 'dati insufficienti';
    if (e.kind === 'discordante') return 'dati discordanti';
    if (!confirmed) return 'versione non confermata';
    if (e.kind === 'scelto') return '';
    if (e.split) return 'poche vendite e molto lontane dall\'indice';
    if (e.kind === 'vendite') return e.n < R.minSales ? 'meno di 3 vendite' : e.rel === 'bassa' ? 'vendite poco affidabili' : '';
    return e.shared ? 'il prezzo non separa due versioni della carta' : e.ref ? 'prezzo di carte in inglese, non della tua lingua' : e.odd ? 'valore instabile o poche vendite' : '';
  }
  /* indice che non distingue la versione esatta della carta: si mostra, ma non è il valore della carta */
  const unattributed = e => !!e && e.kind === 'indice' && !!e.shared;
  function advice(e, f, haggle, margin) {
    if (!e || e.kind === 'discordante' || !(e.val > 0)) return null;
    const h = (haggle || 0) / 100, low = e.val * (1 - h), real = e.kind === 'vendite' && e.n >= 5 && e.lo > 0;
    /* rapida: il prezzo più basso tra "valore meno trattativa" e la parte bassa delle vendite vere, mai sotto il 60% */
    const quick = Math.max(e.val * .6, real ? Math.min(low, e.lo) : low);
    return { quick: nice(quick), quickWhy: real && e.lo < low ? 'parte bassa delle vendite vere' : `valore meno ${haggle || 0}%`, value: e.val, list: nice(e.val * (1 + h)), buy: maxBuy(e.val, f, margin), net: net(e.val, f), netList: net(nice(e.val * (1 + h)), f) };
  }

  /* ---------- collezione: cosa è mercato e cosa no ---------- */
  /* prev e cur: {id:{v:valore,k:tipo di valore}}. Mercato = stesse carte, stesso tipo di valore */
  function flow(prev, cur) {
    const o = { market: 0, added: 0, removed: 0, method: 0 };
    for (const i in cur) { const a = prev[i], b = cur[i]; if (!a) o.added += b.v; else if (a.k === b.k) o.market += b.v - a.v; else o.method += b.v - a.v; }
    for (const i in prev) if (!cur[i]) o.removed += prev[i].v;
    for (const k in o) o[k] = cent(o[k]);
    return o;
  }

  return { R, median, wquantile, toEur, age, langOf, condOf, gradeOf, graderOf, variantOf, isLot, isFake, samePrint, numberOf, record, fromPokeInvest, dedupe, mismatch, outliers, weight, periods, reliability, fromIndex, estimate, totalCost, net, maxBuy, deal, nice, hold, unattributed, advice, flow, CONDS };
});
