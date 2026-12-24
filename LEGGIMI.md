# Le carte di Simone: prezzi, fonti e prove

App in una pagina, senza server. Le carte restano nel telefono di chi la usa.

| File | A cosa serve |
|---|---|
| `index.html` | Schermate e collegamento alle fonti |
| `motore.js` | Tutti i calcoli dei prezzi, senza pagina e senza rete |
| `sw.js` | Apertura senza rete e aggiornamento dell'app |
| `test/motore.test.js` | Prove automatiche del motore |

## Fonti (controllate il 24/12/2026)

| Fonte | Stato | Cosa dà | Limiti |
|---|---|---|---|
| Cardmarket, tramite [TCGdex](https://tcgdex.dev) | Funziona, gratis, senza chiave | Un indice: tendenza, medie, offerta più bassa | Mescola lingue occidentali e stati. Non sono singole vendite |
| TCGplayer, tramite TCGdex | Funziona, gratis, senza chiave | Un indice americano per carte in inglese | Mai usato per carte italiane |
| Cambi della Banca centrale europea, tramite [Frankfurter](https://frankfurter.dev) | Funziona, gratis, senza chiave | Dollaro e sterlina, un cambio per ogni giorno | Nei festivi vale il giorno prima, al massimo 7 giorni indietro |
| [PokeInvest](https://www.pokeinvest.io/data-api) | Pronta, serve una chiave gratuita: 1.000 richieste al mese | Singole vendite concluse con data, prezzo e link; mediane per voto | Quasi tutte americane, al massimo 500 per carta. Dati veri controllati il 24/12/2026 su 7 carte attraverso il [canale ufficiale per assistenti](https://www.pokeinvest.io/pokemon-card-mcp-server); manca ancora la prova dell'app con una chiave vera |
| [Cardmarket API](https://help.cardmarket.com/en/cardmarket-api) | Chiusa a nuove richieste | | Resta il link |
| eBay, oggetti venduti | Manuale | | L'accesso ai venduti (Marketplace Insights) risulta riservato; lo dicono [fonti esterne](https://www.soldcomps.io/blog/ebay-marketplace-insights-api-access), la pagina di eBay chiede l'accesso |
| eBay, oggetti in vendita | Possibile solo con un piccolo server | Offerte attive, non vendite | Serve una chiave segreta, che non può stare in una pagina pubblica |
| [PriceCharting](https://www.pricecharting.com/price-guide) | A pagamento, non attivata | | Chiave privata; i dati vanno cancellati a fine abbonamento |
| [Vinted](https://pro-docs.svc.vinted.com/) | Manuale | | L'API ufficiale riguarda i propri articoli di aziende ammesse, non i prezzi degli altri |
| Pullaxy | Manuale | | Non ho trovato un'API o un'esportazione |

## Regole di calcolo

1. **Stessa carta.** Una vendita conta solo se numero, versione, lingua, stato oppure istituto e voto coincidono. CGC Pristine 10 e CGC 10 sono voti diversi. Per BGS il 10 è già Pristine; il Black Label è separato.
2. **Lingua.** Nel catalogo inglese di PokeInvest, se il titolo non indica la lingua la vendita è trattata come "probabile inglese" e non entra nel prezzo italiano.
3. **Stato.** Scala americana riportata a quella europea: Lightly Played = EX, Moderately Played = GD, Heavily Played = PL. Se lo stato non è scritto la vendita non conta, nemmeno per una carta perfetta.
4. **Escluse, sempre con il motivo:** doppioni (stesso codice, link o oggetto eBay; stessa vendita da due fonti), lotti, copie, offerte ancora attive, vendite senza cambio, più vecchie di un anno.
5. **Prezzi anomali.** Con almeno 5 vendite si esclude chi supera 3,5 volte la distanza tipica dalla mediana (MAD sui logaritmi, minimo 8%). Con 3 o 4, chi è oltre 3 volte sopra o sotto la mediana.
6. **Periodo.** Il più corto tra 30, 90, 180 e 365 giorni con almeno 5 vendite. Se nessuno basta, tutte quelle dell'ultimo anno.
7. **Mediana con pesi.** Ogni 30 giorni una vendita pesa la metà. Lingua mancante, oppure un prezzo scritto senza dettagli: peso per 0,7.
8. **Intervallo.** Tra il 20% più basso e il 20% più alto; con meno di 5 vendite, minimo e massimo.
9. **Andamento.** Ultimi 30 giorni contro i 60 precedenti, solo con almeno 3 vendite in ognuno.
10. **Indici.** Tendenza e medie Cardmarket sono un dato solo e contano zero vendite. Si usano se mancano le vendite. Una o due vendite trovate in automatico non bastano a sostituirli.
11. **Pullaxy.** È un riferimento. Sostituisce il calcolo solo con la spunta "Usalo al posto del calcolo". I valori Pullaxy già salvati prima di questa versione restano in uso.
12. **Affidabilità, 0-100.** Qualità 35, quantità 30, recenza 20, coerenza 15. Buona da 65, media da 40. Con meno di 3 vendite non supera 35, con meno di 5 non supera 60; se un secondo indice, meno confrontabile, è lontano non supera 60; un indice non supera 55. I pesi sono una scelta ragionata, non misurata su dati storici.
13. **Spedizione.** Il prezzo è senza spedizione; se è nota viene mostrata accanto.

14. **Dati discordanti.** Se le vendite (almeno 3) e l'indice principale distano 2 volte o più, l'app non dà un valore né prezzi consigliati: mostra le due cifre e chiede una verifica. Nessuna delle due è considerata giusta. La soglia si cambia in Impostazioni ("Fonti discordanti da", tra 1,2 e 10; valore di partenza `maxRatio` in `motore.js`). Se entrambe le cifre sono sotto 2 € non c'è blocco.
    - *Confrontabili:* indice nella stessa lingua; oppure Cardmarket misto per italiano, inglese, francese, tedesco e spagnolo, con il limite scritto accanto.
    - *Non confrontabili:* prezzi di carte inglesi per un'altra lingua, "Altra lingua", indici nati dalle stesse vendite, stati il cui valore è una riduzione sotto l'80%.
15. **Quando mancano i consigli.** Dati insufficienti o discordanti, meno di 3 vendite, vendite poco affidabili, versione non confermata, indice che non separa due versioni, prezzo di un'altra lingua, valore instabile. Con il solo indice misto di Cardmarket i prezzi restano, con la scritta "solo indicativi".
16. **Scelta dell'utente.** Si può usare una fonte, dopo aver spuntato "Ho controllato le singole vendite", o scrivere un valore. È indicato come scelta personale e non cambia con gli aggiornamenti.
17. **Collezione.** Una valutazione bloccata non tocca il valore salvato: la carta è segnata "Da rivalutare". Se non aveva un valore resta fuori dal totale.
18. **Indice non attribuibile alla versione.** Se l'indice è lo stesso per due versioni della carta (es. Charizard Base Set prima edizione) la cifra è solo un riferimento: non entra nel totale, non sostituisce un valore affidabile e la carta resta "Da rivalutare" finché l'utente non conferma un valore. Un valore salvato che veniva proprio da quell'indice viene tolto.

**Consigli.** Per vendere in fretta: valore meno lo spazio per trattare, o la parte bassa delle vendite vere se è minore. Prezzo da mettere: valore più lo spazio per trattare. Massimo per comprarla: incasso netto della piattaforma, meno il guadagno voluto, la spedizione, la protezione acquisti e l'eventuale gradazione.

Commissioni di partenza per un privato, modificabili: Vinted 0%, [eBay.it 0%](https://www.ebay.it/help/selling/fees-credits-invoices/tariffe-per-venditori-privati?id=4822), [Vinted: la protezione la paga chi compra](https://www.vinted.it/pricelist). Cardmarket: nessuna pagina ufficiale leggibile, quindi il campo parte vuoto, non viene tolto nulla e l'app lo segnala.

## Riservatezza

Le carte e le vendite scritte a mano non lasciano il telefono. La chiave PokeInvest si scrive in Impostazioni, non è nel codice e non entra nella copia. La copia contiene invece le altre impostazioni.

**Sincronizzare più telefoni.** Oggi si usa "Salva copia" e "Ripristina copia". Una sincronizzazione automatica richiede un servizio esterno e il consenso di chi la usa. La soluzione consigliata è un file cifrato nel Google Drive della persona. Non è attiva.

**Server per eBay.** Se servisse, basterebbe una piccola funzione gratuita (per esempio Cloudflare Workers) che custodisce la chiave e risponde solo a questo sito. Da decidere: darebbe offerte attive, non vendite.

## Prove

```
node --test
```

## Pubblicare

1. Lanciare le prove.
2. Caricare `index.html`, `motore.js`, `sw.js`, `LEGGIMI.md` e la cartella `test` nel repository. `index.html` e `motore.js` vanno caricati insieme.
3. Se cambia `motore.js`, aumentare il numero in `motore.js?v=4` in `index.html` e `sw.js`, e `carte-v5` in `sw.js`.
4. Aprire l'app due volte sul telefono: la seconda usa la versione nuova.

**Tornare indietro.** Ricaricare i file della versione precedente dalla storia del repository, con un numero nuovo in `?v=` e in `carte-v…`. Le carte salvate restano leggibili: provato il 24/12/2026 verso le due versioni precedenti.

Mai caricare copie `.json` o elenchi di carte.
