# Xtreme Radio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** App desktop Electron "Xtreme Radio" per ascoltare le radio del mondo (Radio Browser) con le principali italiane curate, grafica "Sintonia" con onda reale nella scala, pacchetti Windows portable (.zip + .exe) e Mac (.dmg).

**Architecture:** Processo principale Node (dati, rete, file, intestazioni CORS, risoluzione playlist) esposto alla pagina tramite un preload con `contextBridge` (`window.xr`). Pagina in JavaScript puro (moduli ES impacchettati con esbuild in un solo file, caricata da `file://` così gli stream `http://` non sono "contenuto misto"). Audio con `<audio crossOrigin="anonymous">` + hls.js; onda con Web Audio `AnalyserNode`.

**Tech Stack:** Electron (stabile corrente, versione fissata in package.json), electron-builder, esbuild, hls.js, Vitest (+ jsdom), Playwright (`_electron`) per il test di fumo, Node 22.

**Spec:** `docs/superpowers/specs/2026-12-27-radio-design.md`

## Global Constraints

- Nome prodotto `Xtreme Radio`; `appId` `it.xtremepc.radio`; User-Agent verso Radio Browser `XtremeRadio/<versione>`.
- Lingue italiano e inglese; ogni testo visibile passa da `t(key)`; lingua dal sistema, modificabile nelle impostazioni.
- Colori: alluminio `#D7DADD`, pannello `#E6E8EA`, inchiostro `#1C1D1F`, grigio `#55595F`, arancione `#FF5B1F`. Carattere Archivo (variabile, OFL) incluso nell'app, mai da internet.
- Sicurezza Electron: `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`; la pagina vede solo `window.xr`; `openExternal` solo per URL `https:`.
- Dati remoti sotto `https://www.xtremepc.it/radio/` (`version.json`, `italiane.json`, `segnala.php`), sempre HTTPS.
- Onda mai simulata: se l'analizzatore dà silenzio, linea piatta.
- Windows: dati in `XtremeRadio-dati` accanto all'.exe; Mac: cartella dati standard dell'app.
- Testi dell'interfaccia: frasi brevi, verbi attivi, niente maiuscolo per le etichette.
- Il repository GitHub privato `xtremepc/xtreme-radio` e qualunque push/pubblicazione si fanno solo dopo conferma esplicita dell'autore.

## Review Focus

- Uno stream che non parte o si interrompe durante l'ascolto: si prova l'indirizzo successivo, poi si mostra un errore chiaro con "Segnala" (italiane) e il lettore non resta bloccato su "caricamento". → Task 7.
- Server Radio Browser irraggiungibile: si prova il server successivo; se falliscono tutti, la ricerca mostra un messaggio d'errore con "Riprova", non una griglia vuota. → Task 3 e Task 9.
- `italiane.json` remoto malformato, con revisione più vecchia o non raggiungibile: ignorato, si usa la cache o la copia inclusa. → Task 5.
- Nomi, città o favicon di Radio Browser con HTML o URL strani (`<img onerror=…>`, `javascript:`): mostrati come testo, favicon accettate solo se `http(s):`. → Task 9.
- Versione portable in una cartella non scrivibile (chiavetta protetta, Programmi): i dati vanno nella cartella dati standard e il programma parte lo stesso. → Task 1.

---

## File Structure

```
package.json, electron-builder.yml, esbuild.config.mjs, vitest.config.mjs
build/icon.svg, build/icon.png                  icona (Task 11)
data/italiane.json                              elenco curato incluso (Task 5)
scripts/check-streams.mjs                       verifica che gli stream suonino (Task 5)
scripts/make-icon.mjs                           SVG → PNG 1024 (Task 11)
src/main/main.js          ciclo di vita, finestra, registrazione IPC
src/main/paths.js         cartella dati (portable/mac/fallback)
src/main/store.js         preferenze JSON con scrittura atomica
src/main/radiobrowser.js  client Radio Browser + normalizeRbStation
src/main/italian.js       elenco italiane: incluso / remoto / cache (Task 5)
src/main/playlist.js      risoluzione .pls/.m3u
src/main/cors.js          intestazioni CORS per media/xhr
src/main/updates.js       controllo version.json
src/main/report.js        invio segnalazioni
src/main/ipc.js           canali IPC → funzioni sopra
src/preload/preload.js    window.xr
src/renderer/index.html, styles.css, fonts/Archivo[wdth,wght].woff2, fonts/OFL.txt
src/renderer/app.js       avvio, stato, cambio scheda
src/renderer/i18n.js, locales/it.json, locales/en.json
src/renderer/player.js    audio, hls.js, riserve, errori, Media Session
src/renderer/dial.js      scala: posizioni, lancetta, rotella/trascinamento/frecce
src/renderer/waveform.js  onda dall'AnalyserNode
src/renderer/views/grid.js, views/world.js, views/genres.js, views/library.js, views/dialogs.js
src/renderer/logo.js      favicon con riserva a tessera colorata
tests/main/*.test.js, tests/renderer/*.test.js, tests/e2e/smoke.spec.js
.github/workflows/build.yml, .github/workflows/check-streams.yml
```

Modello di stazione condiviso (prodotto da Task 3 e Task 5, usato ovunque):
`Station = { id: string, name: string, city: string, country: string, countryCode: string, genre: string, color: string, streams: string[], favicon: string, rbUuid: string|null, source: 'it'|'rb' }`

---

### Task 1: Scheletro dell'app e cartella dati

**Files:**
- Create: `package.json`, `esbuild.config.mjs`, `vitest.config.mjs`, `src/main/main.js`, `src/main/paths.js`, `src/preload/preload.js`, `src/renderer/index.html`, `src/renderer/app.js`
- Test: `tests/main/paths.test.js`

**Interfaces:**
- Produces: `resolveDataDir({ platform, env, execPath, defaultUserData, isWritable }) -> string` in `src/main/paths.js`; script npm `build:renderer`, `start`, `test`.

- [ ] **Step 1: Inizializza** `npm init`, installa `electron electron-builder esbuild vitest jsdom @playwright/test` (dev) e `hls.js`. `main` = `src/main/main.js`, `"name": "xtreme-radio"`, `"productName": "Xtreme Radio"`, versione `0.1.0`.
- [ ] **Step 2: Test che falliscono** in `tests/main/paths.test.js`:

```js
const W = { platform: 'win32', execPath: 'D:\\XR\\Xtreme Radio.exe', defaultUserData: 'C:\\U\\AppData\\Roaming\\Xtreme Radio' };
test('portable singolo: accanto all\'exe originale', () => {
  expect(resolveDataDir({ ...W, env: { PORTABLE_EXECUTABLE_DIR: 'E:\\Chiavetta' }, isWritable: () => true }))
    .toBe('E:\\Chiavetta\\XtremeRadio-dati');
});
test('zip su Windows: accanto all\'exe', () => {
  expect(resolveDataDir({ ...W, env: {}, isWritable: () => true })).toBe('D:\\XR\\XtremeRadio-dati');
});
test('cartella non scrivibile: cartella dati standard', () => {
  expect(resolveDataDir({ ...W, env: {}, isWritable: () => false })).toBe(W.defaultUserData);
});
test('mac: cartella dati standard', () => {
  expect(resolveDataDir({ platform: 'darwin', env: {}, execPath: '/Applications/Xtreme Radio.app/Contents/MacOS/Xtreme Radio',
    defaultUserData: '/Users/u/Library/Application Support/Xtreme Radio', isWritable: () => true }))
    .toBe('/Users/u/Library/Application Support/Xtreme Radio');
});
```

- [ ] **Step 3:** `npx vitest run tests/main/paths.test.js` → FAIL (modulo mancante).
- [ ] **Step 4: Implementa** `resolveDataDir` (usa `path.win32` quando `platform === 'win32'`); `isWritable(dir)` reale = crea la cartella e prova a scrivere/cancellare un file. In `main.js`, prima di `app.whenReady()`: `app.setPath('userData', resolveDataDir(...))`. Finestra 1100×720, minimo 900×620, `backgroundColor '#D7DADD'`, `title 'Xtreme Radio'`, `webPreferences` come da Global Constraints, carica `dist/renderer/index.html`. esbuild impacchetta `src/renderer/app.js` → `dist/renderer/app.js` (formato `iife`) e copia html/css/font/locales; preload impacchettato in `dist/preload.js`.
- [ ] **Step 5:** `npx vitest run` → PASS; `npm start` apre la finestra con il titolo "Xtreme Radio".
- [ ] **Step 6: Commit** `feat: scheletro dell'app e cartella dati portable`.

### Task 2: Preferenze e ponte IPC

**Files:**
- Create: `src/main/store.js`, `src/main/ipc.js`; Modify: `src/preload/preload.js`, `src/main/main.js`
- Test: `tests/main/store.test.js`

**Interfaces:**
- Consumes: `resolveDataDir` (Task 1).
- Produces: `createStore(filePath) -> { get(): Prefs, set(patch: Partial<Prefs>): Prefs }`; `Prefs = { volume: number(0..1, default 0.7), lastStation: Station|null, favorites: Station[], recents: Station[] (max 30, più recente prima, senza doppioni per id), language: 'it'|'en'|null, lastUpdateCheck: number|0 }`; `registerIpc(handlers)` che lega canali `xr:<nome>` a funzioni; in preload `window.xr.store.get()`, `window.xr.store.set(patch)`, `window.xr.app.info() -> { version, locale }`, `window.xr.openExternal(url)`.

- [ ] **Step 1: Test che falliscono:** `default quando il file manca` (volume 0.7, liste vuote); `set unisce e salva su disco` (rileggendo con un nuovo store il volume è 0.3); `file corrotto: riparte dai default e conserva una copia .bak`; `recents: aggiunta di una stazione già presente la porta in cima senza doppioni, massimo 30` (helper `pushRecent(recents, station)` esportato).
- [ ] **Step 2:** `npx vitest run tests/main/store.test.js` → FAIL.
- [ ] **Step 3: Implementa** con scrittura atomica (file temporaneo + `rename`) e volume limitato a 0..1. `openExternal` rifiuta ciò che non inizia con `https:`.
- [ ] **Step 4:** test → PASS.
- [ ] **Step 5: Commit** `feat: preferenze e ponte verso la pagina`.

### Task 3: Client Radio Browser

**Files:**
- Create: `src/main/radiobrowser.js`; Modify: `src/main/ipc.js`, `src/preload/preload.js`
- Test: `tests/main/radiobrowser.test.js`

**Interfaces:**
- Produces: `createRadioBrowser({ fetch, userAgent, fallbackServers }) -> { search(q): Promise<Station[]>, tags(limit): Promise<{name, count}[]>, countries(): Promise<{code, name, count}[]>, byUuid(uuid): Promise<Station|null>, click(uuid): Promise<void> }` con `q = { name?, countryCode?, tag?, language?, offset=0, limit=60 }`; `normalizeRbStation(raw) -> Station`; errore `RadioBrowserUnavailable` quando falliscono tutti i server. In preload: `window.xr.rb.search/tags/countries/byUuid/click`.

- [ ] **Step 1: Test che falliscono** (fetch finta):
  - `search` chiama `/json/stations/search` con `hidebroken=true&order=clickcount&reverse=true`, `countrycode`, `tag`, `language`, `offset`, `limit`, e header `User-Agent: XtremeRadio/0.1.0`.
  - Elenco server da `https://all.api.radio-browser.info/json/servers` (nomi senza doppioni, ordine casuale); se manca, `fallbackServers = ['de1.api.radio-browser.info','fi1.api.radio-browser.info']`.
  - `primo server in errore → riprova sul successivo e restituisce i risultati`; `tutti in errore → RadioBrowserUnavailable`.
  - `normalizeRbStation`: `{stationuuid:'b16a…', name:' RTL 102.5 ', url:'u', url_resolved:'r', favicon:'f', state:'Bologna', country:'Italy', countrycode:'IT', tags:'pop,hits'}` → `{ id:'rb:b16a…', name:'RTL 102.5', city:'Bologna', streams:['r','u'] (senza doppioni, vuoti esclusi), genre:'pop', rbUuid:'b16a…', source:'rb', color:<colore stabile da nome> }`.
- [ ] **Step 2:** → FAIL. **Step 3: Implementa** (timeout 8 s per richiesta; `click` = GET `/json/url/<uuid>`, errori ignorati; colore = `colorFor(name)` da una tavolozza di 8 colori scuri saturi, scelto con hash stabile).
- [ ] **Step 4:** → PASS. **Step 5: Commit** `feat: client Radio Browser`.

### Task 4: Playlist e intestazioni per l'onda

**Files:**
- Create: `src/main/playlist.js`, `src/main/cors.js`; Modify: `src/main/main.js`, `src/main/ipc.js`, `src/preload/preload.js`
- Test: `tests/main/playlist.test.js`, `tests/main/cors.test.js`

**Interfaces:**
- Produces: `parsePlaylist(text, baseUrl) -> string[]` (PLS `FileN=`, M3U righe non commento, URL relativi risolti); `resolveStream(url, { fetch }) -> Promise<string[]>` (se l'URL finisce in `.pls`/`.m3u` o il `Content-Type` è `audio/x-scpls`/`audio/x-mpegurl`/`audio/mpegurl` restituisce gli URL contenuti, altrimenti `[url]`; `.m3u8` non si tocca); `withCors(headers) -> headers` (rimuove ogni variante di `access-control-allow-origin` e mette `*`); in preload `window.xr.resolve(url)`.

- [ ] **Step 1: Test che falliscono:** PLS con due voci → due URL in ordine; M3U con commenti e URL relativo → URL assoluto; `.m3u8` restituito così com'è senza scaricarlo; `withCors({ 'Access-Control-Allow-Origin': ['https://x'], 'content-type': ['audio/mpeg'] })` → `{ 'content-type': ['audio/mpeg'], 'Access-Control-Allow-Origin': ['*'] }`.
- [ ] **Step 2:** → FAIL. **Step 3: Implementa**; in `main.js` registra `session.defaultSession.webRequest.onHeadersReceived` che applica `withCors` solo per `resourceType` `media` e `xhr`.
- [ ] **Step 4:** → PASS. **Step 5: Commit** `feat: risoluzione playlist e intestazioni per leggere il suono`.

### Task 5: Radio italiane (dati, aggiornamento remoto, verifica)

**Files:**
- Create: `data/italiane.json`, `src/main/italian.js`, `scripts/check-streams.mjs`; Modify: `src/main/ipc.js`, `src/preload/preload.js`
- Test: `tests/main/italian.test.js`

**Interfaces:**
- Consumes: `colorFor` (Task 3) per il colore di riserva; `resolveStream` (Task 4) nello script di verifica.
- Produces: formato file `{ revision: number, updated: 'YYYY-MM-DD', stations: [{ id, name, city, genre: {it, en}, color, streams: string[], rbUuid }] }`; `validateItalian(json) -> boolean`; `loadItalian({ bundledPath, cachePath, remoteUrl, fetch, locale }) -> Promise<{ revision, stations: Station[] }>`; in preload `window.xr.italian.list()`; script `npm run check-streams` (exit 1 se qualcosa non suona).

- [ ] **Step 1: Test che falliscono:** `remota con revisione più alta → usata e salvata in cache`; `remota con revisione più bassa o uguale → ignorata`; `remota malformata (manca streams, revision non numerica, URL non http/https) → ignorata`; `remota irraggiungibile → cache se valida, altrimenti inclusa`; `genre risolto nella lingua (it/en)`; `source 'it', id prefissato 'it:'`.
- [ ] **Step 2:** → FAIL. **Step 3: Implementa** `loadItalian` (timeout remoto 5 s, `remoteUrl = 'https://www.xtremepc.it/radio/italiane.json'`).
- [ ] **Step 4:** → PASS.
- [ ] **Step 5: Script `scripts/check-streams.mjs`**: per ogni stazione e ogni stream, risolve le playlist con `resolveStream` (Task 4) e considera "suona" uno stream che in 10 s restituisce almeno 32 KB di dati audio (`Content-Type` `audio/*`/`application/ogg`), oppure, se `.m3u8`, una playlist che porta a un segmento scaricabile. Stampa una tabella e esce con 1 se una stazione non ha nessuno stream che suona.
- [ ] **Step 6: Compila `data/italiane.json`** (revision 1) con: Rai Radio 1, Rai Radio 2, Rai Radio 3, Rai Isoradio, Rai Radio Classica, RTL 102.5, Radio Deejay, Radio 105, RDS, Radio Italia, Virgin Radio, Radio Kiss Kiss, m2o, Radio Capital, R101, Radio 24, Radio Monte Carlo, Radiofreccia, Radio Zeta, Radio Radicale, Radio Maria. Per ognuna cerca su Radio Browser (`countrycode=IT`, nome, ordine per click) l'`rbUuid` e gli stream; preferisci gli stream ufficiali dell'emittente; almeno uno stream, meglio due. Colore tessera = colore del marchio.
- [ ] **Step 7:** `npm run check-streams` → tutte le 21 stazioni "suona". Se una non ha stream funzionanti, cercane un altro; non lasciare stazioni rotte nel file.
- [ ] **Step 8: Commit** `feat: radio italiane curate, aggiornabili da remoto, con verifica degli stream`.

### Task 6: Interfaccia "Sintonia" e traduzioni

**Files:**
- Create: `src/renderer/styles.css`, `src/renderer/fonts/Archivo[wdth,wght].woff2` + `OFL.txt` (dal repository ufficiale Google Fonts, licenza OFL), `src/renderer/i18n.js`, `src/renderer/locales/it.json`, `src/renderer/locales/en.json`, `src/renderer/views/grid.js`; Modify: `src/renderer/index.html`, `src/renderer/app.js`
- Test: `tests/renderer/i18n.test.js`, `tests/renderer/grid.test.js`

**Interfaces:**
- Consumes: `window.xr.italian.list()`, `window.xr.store`, `window.xr.app.info()`.
- Produces: `createI18n(dicts, lang) -> { t(key, vars?), lang }` (chiave mancante → chiave in inglese, poi la chiave stessa); `renderGrid(container, stations, { onPlay, onToggleFavorite, isFavorite, currentId })`; struttura DOM con id `#tabs`, `#search`, `#now-name`, `#now-meta`, `#onair`, `#dial`, `#grid`, `#play`, `#volume`.

- [ ] **Step 1: Test che falliscono:** `t('tabs.italy')` → 'Italia' / 'Italy'; variabili `t('now.city', {city:'Roma'})`; chiave mancante in it → testo inglese; `it.json` e `en.json` hanno esattamente le stesse chiavi; `renderGrid` crea una tessera per stazione con nome e città, la tessera della stazione corrente ha `aria-current="true"`, Invio/Spazio sulla tessera chiama `onPlay`.
- [ ] **Step 2:** → FAIL. **Step 3: Implementa** il layout dalla bozza approvata (`.superpowers/brainstorm/*/content/sintonia-onde.html`, opzione 1): barra con marchio "XTREME RADIO" in Archivo larga, schede Italia / Mondo / Preferiti / Generi (più un pulsante Informazioni/Impostazioni), ricerca; nome grande in Archivo stretta nero; scala nera; griglia; manopola play/pausa e volume. Colori e font dalle Global Constraints. Focus visibile arancione. All'avvio mostra la scheda Italia con le 21 stazioni.
- [ ] **Step 4:** test → PASS; `npm start` mostra la schermata come la bozza. Fai uno screenshot e confrontalo con la bozza; correggi spaziature e proporzioni finché la somiglianza è evidente.
- [ ] **Step 5: Commit** `feat: interfaccia Sintonia e traduzioni`.

### Task 7: Lettore

**Files:**
- Create: `src/renderer/player.js`; Modify: `src/renderer/app.js`
- Test: `tests/renderer/player.test.js`

**Interfaces:**
- Consumes: `window.xr.resolve`, `window.xr.rb.click`, `window.xr.rb.byUuid`, `window.xr.store`.
- Produces: `createPlayer({ audio, Hls, resolve, onState }) -> { play(station), stop(), toggle(), setVolume(v), get analyserSource(): MediaElementAudioSourceNode|null }`; stati `onState({ state: 'idle'|'loading'|'playing'|'error', station, error? })`.

- [ ] **Step 1: Test che falliscono** (elemento audio finto che emette `playing`/`error`/`stalled`):
  - `play` imposta `audio.crossOrigin = 'anonymous'`, risolve il primo stream e passa a `playing` all'evento `playing`.
  - `errore sul primo stream → prova il secondo`; `tutti falliscono → stato error`; per ogni stazione con `rbUuid` (italiane comprese, come da spec) senza stream funzionanti prova `byUuid` per un URL aggiornato come ultima risorsa, prima di arrendersi.
  - `nessun evento playing entro 15 s → considerato errore e si passa al successivo`.
  - `interruzione durante l'ascolto (evento error o stalled per 10 s) → un nuovo tentativo sullo stesso stream, poi il successivo`.
  - `.m3u8` con `Hls.isSupported()` → usa hls.js; altrimenti `audio.src`.
  - stazione `rb`: `click(rbUuid)` una volta sola, quando la stazione arriva a `playing` (non al semplice `play`).
- [ ] **Step 2:** → FAIL. **Step 3: Implementa**; collega in `app.js`: tessera → `play`, manopola → `toggle`, volume salvato nelle preferenze, stazione aggiunta ai recenti e salvata come `lastStation`; all'avvio mostra `lastStation` senza farla partire; Media Session con titolo = nome stazione e azioni play/pause; in errore mostra il messaggio e, se `source 'it'`, il pulsante "Segnala" (Task 10).
- [ ] **Step 4:** → PASS; prova a mano RTL 102.5 (HLS), Rai Radio 1 e una radio `http://` del mondo.
- [ ] **Step 5: Commit** `feat: lettore con indirizzi di riserva e ripresa`.

### Task 8: Scala e onda

**Files:**
- Create: `src/renderer/dial.js`, `src/renderer/waveform.js`; Modify: `src/renderer/app.js`, `src/renderer/styles.css`
- Test: `tests/renderer/dial.test.js`, `tests/renderer/waveform.test.js`

**Interfaces:**
- Consumes: `player.analyserSource` (Task 7), elenco corrente di stazioni.
- Produces: `labelPositions(count, width) -> number[]` (centri equidistanti con margine); `nearestIndex(x, positions) -> number`; `stepIndex(index, delta, count) -> number` (limitato agli estremi); `createDial(el, { stations, currentIndex, onTune })`; `waveformPath(samples: Uint8Array, width, height) -> string` (path SVG); `isSilent(samples, threshold=2) -> boolean`; `createWaveform(svgEl, { getSource, reducedMotion })` con `start()`/`stop()`.

- [ ] **Step 1: Test che falliscono:** `labelPositions(7, 700)` → 7 valori crescenti equidistanti dentro 0..700; `nearestIndex` sceglie la tacca più vicina; `stepIndex(0,-1,5)` → 0 e `stepIndex(4,1,5)` → 4; `waveformPath` di campioni tutti a 128 → linea orizzontale a metà altezza; `isSilent` vero per campioni 127–129, falso per un'onda ampia.
- [ ] **Step 2:** → FAIL. **Step 3: Implementa**: la scala mostra fino a 7 nomi dell'elenco corrente centrati sulla stazione attiva, lancetta arancione; rotella, trascinamento della lancetta e frecce ←/→ (quando la scala ha il focus) chiamano `onTune` con l'indice vicino, che fa partire la stazione. Onda: `AudioContext` + `AnalyserNode` (`fftSize 2048`, `getByteTimeDomainData`) dietro la lancetta, tratto `#FF5B1F` 2 px più alone; se `isSilent` per più di 2 s o in pausa → linea piatta; con "riduci movimento" aggiorna al massimo 4 volte al secondo.
- [ ] **Step 4:** → PASS; a mano l'onda si muove su una radio che suona e resta piatta in pausa.
- [ ] **Step 5: Commit** `feat: scala sintonizzabile e onda del suono`.

### Task 9: Mondo, generi, preferiti, recenti, loghi

**Files:**
- Create: `src/renderer/views/world.js`, `src/renderer/views/genres.js`, `src/renderer/views/library.js`, `src/renderer/logo.js`; Modify: `src/renderer/app.js`, `src/renderer/views/grid.js`
- Test: `tests/renderer/logo.test.js`, `tests/renderer/world.test.js`

**Interfaces:**
- Consumes: `window.xr.rb.*` (Task 3), `window.xr.store` (Task 2), `renderGrid` (Task 6).
- Produces: `safeImageUrl(url) -> string|null` (solo `http:`/`https:`); `initials(name) -> string` (max 3 caratteri); `renderLogo(el, station)` (favicon con riserva a tessera colorata con iniziali, anche su errore di caricamento); `createWorldView(container, { rb, onPlay })`.

- [ ] **Step 1: Test che falliscono:** `safeImageUrl('javascript:alert(1)')` → null, `'data:…'` → null, `'https://x/f.png'` invariato; `initials('Rai Radio 1')` → 'RR1', `initials('RTL 102.5')` → 'RTL'; stazione con nome `<img src=x onerror=alert(1)>` mostrata come testo (nessun elemento `img` creato dal nome); vista Mondo: ricerca con `RadioBrowserUnavailable` mostra il messaggio `t('world.unavailable')` e il pulsante "Riprova"; nessun risultato → `t('world.empty')`; scorrendo in fondo carica la pagina successiva (`offset` += 60).
- [ ] **Step 2:** → FAIL. **Step 3: Implementa**: Mondo = campo di ricerca + filtri paese (da `countries()`), genere (da `tags(40)`), lingua; risultati nella griglia, stella per i preferiti. Generi = i 40 generi più diffusi come pulsanti che aprono Mondo filtrato. Preferiti e Recenti nella stessa scheda "Preferiti" (due sezioni). La ricerca nella barra in alto cerca nella scheda corrente (Italia: filtro locale; altre: Radio Browser). Tutto il testo inserito con `textContent`.
- [ ] **Step 4:** → PASS. **Step 5: Commit** `feat: radio del mondo, generi, preferiti e loghi`.

### Task 10: Nuove versioni, segnalazioni, informazioni e impostazioni

**Files:**
- Create: `src/main/updates.js`, `src/main/report.js`, `src/renderer/views/dialogs.js`; Modify: `src/main/ipc.js`, `src/preload/preload.js`, `src/renderer/app.js`
- Test: `tests/main/updates.test.js`, `tests/main/report.test.js`

**Interfaces:**
- Produces: `isNewer(remote, local) -> boolean` (semver x.y.z); `checkUpdate({ fetch, currentVersion, lastCheck, now }) -> Promise<{ available, version, url } | null>` (null se controllato meno di 24 h fa; `version.json` = `{ "version": "x.y.z", "url": "https://www.xtremepc.it/radio/" }`, `url` accettato solo se inizia con `https://www.xtremepc.it/`); `sendReport({ fetch, station, streamUrl, error, appVersion, os })` → POST JSON a `https://www.xtremepc.it/radio/segnala.php`; in preload `window.xr.update.check()`, `window.xr.report(payload)`.

- [ ] **Step 1: Test che falliscono:** `isNewer('0.2.0','0.1.9')` vero, `('0.1.0','0.1.0')` falso, `('0.10.0','0.9.0')` vero; `checkUpdate` salta se `now - lastCheck < 86400000`; `url` esterno al dominio → ignorato; risposta malformata → null; `sendReport` invia solo `{ stationId, stationName, streamUrl, error, appVersion, os }`.
- [ ] **Step 2:** → FAIL. **Step 3: Implementa**; avviso discreto nella barra in alto "Disponibile la versione x.y.z" con link (via `openExternal`); finestra Informazioni (versione, link `https://www.xtremepc.it/radio/`, "Stazioni del mondo da Radio Browser (radio-browser.info)", licenza del carattere) e Impostazioni (lingua: Automatica / Italiano / English, applicata subito); pulsante "Segnala" → conferma "Segnalazione inviata".
- [ ] **Step 4:** → PASS. **Step 5: Commit** `feat: avviso nuove versioni, segnalazioni, informazioni e impostazioni`.

### Task 11: Icona, pacchetti, automazioni e test di fumo

**Files:**
- Create: `build/icon.svg`, `scripts/make-icon.mjs`, `build/icon.png`, `electron-builder.yml`, `.github/workflows/build.yml`, `.github/workflows/check-streams.yml`, `tests/e2e/smoke.spec.js`, `README.md`
- Test: `tests/e2e/smoke.spec.js`

**Interfaces:**
- Consumes: tutto quanto sopra.
- Produces: `npm run dist:mac` → `dist/Xtreme Radio-<v>-arm64.dmg` e `-x64.dmg`; su Windows `npm run dist:win` → `.zip` e `.exe` portable x64; variabile `XR_OFFLINE=1` che fa usare all'app solo i dati inclusi (per il test di fumo).

- [ ] **Step 1: Test di fumo che fallisce** (Playwright `_electron`, `XR_OFFLINE=1`): la finestra ha titolo "Xtreme Radio", la scheda Italia mostra 21 tessere, la scala ha l'elemento della lancetta, passando a "English" nelle impostazioni la scheda diventa "Italy".
- [ ] **Step 2:** `npx playwright test` → FAIL dove manca `XR_OFFLINE`; implementalo in `italian.js`/`updates.js` (nessuna richiesta remota) → PASS.
- [ ] **Step 3: Icona**: SVG 1024 nello stile Sintonia (quadrato arrotondato alluminio `#D7DADD`, finestra della scala `#1C1D1F` con tacche e lancetta `#FF5B1F`, un accenno d'onda), PNG con `@resvg/resvg-js`.
- [ ] **Step 4: `electron-builder.yml`**: `appId it.xtremepc.radio`, `productName Xtreme Radio`, `files` solo `dist/**` e `package.json`, `win.target` `zip` e `portable` (arch x64), `artifactName` `Xtreme-Radio-${version}-win-x64.${ext}` (portable: `Xtreme-Radio-${version}-win-x64-portable.exe`), `mac.target` `dmg` con arch `arm64` e `x64`, `mac.category public.app-category.music`, nessuna firma (`mac.identity: null`).
- [ ] **Step 5:** `npm run dist:mac` → i due .dmg si creano; aprendo quello arm64 l'app parte e suona una radio.
- [ ] **Step 6: Workflow `build.yml`** (su tag `v*` e manuale): job `windows-latest` (`npm ci`, test, `dist:win`) e `macos-latest` (`dist:mac`), carica i pacchetti come artifact. **`check-streams.yml`**: ogni giorno alle 06:00 UTC su `ubuntu-latest` esegue `npm run check-streams`; se fallisce apre (o aggiorna) una issue "Radio italiane: stream da sistemare" con la tabella, usando `GITHUB_TOKEN` e `permissions: issues: write`.
- [ ] **Step 7: README** (italiano): cosa fa, come si avvia dai sorgenti, come si costruiscono i pacchetti, come si aggiorna `italiane.json` sul sito.
- [ ] **Step 8: Commit** `build: icona, pacchetti Windows e Mac, automazioni GitHub, test di fumo`.
- [ ] **Step 9 (solo dopo conferma dell'autore):** crea il repository privato `xtremepc/xtreme-radio`, fai il push e lancia il workflow di build per ottenere i pacchetti Windows.

### Task 12: File per il sito

**Files (nel repository del sito `~/Documents/PROGETTI-VibeCoding/xtremepc.it`):**
- Create: `radio/version.json`, `radio/italiane.json`, `radio/segnala.php`, `radio/index.html`, `radio/segnalazioni/.htaccess`
- Test: `tests/site/segnala.test.js` nel repository dell'app (richiede `php` in locale; se manca, salta con un messaggio)

**Interfaces:**
- Consumes: formato `italiane.json` (Task 5), formato `version.json` e payload di `sendReport` (Task 10).

- [ ] **Step 1: Test che fallisce** (avvia `php -S` sulla cartella `radio/` del sito): POST valido → 200 `{"ok":true}` e una riga JSON aggiunta a `segnalazioni/AAAA-MM.jsonl`; metodo GET → 405; corpo oltre 8 KB o JSON non valido → 400; più di 20 segnalazioni in un'ora dallo stesso IP → 429.
- [ ] **Step 2:** → FAIL. **Step 3: Implementa `segnala.php`** (salva solo i campi del payload più data; IP usato solo come hash per il limite, non salvato in chiaro). `segnalazioni/.htaccess` con `Require all denied`.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** `version.json` = `{ "version": "0.1.0", "url": "https://www.xtremepc.it/radio/" }`; `italiane.json` = copia di `data/italiane.json`. `index.html`: pagina di download nello stile Sintonia (stessi colori e carattere), italiano e inglese, pulsanti per Windows (.zip consigliato, .exe portable) e Mac (Apple Silicon / Intel), istruzioni per aprire un programma non firmato (Mac: Impostazioni → Privacy e sicurezza → "Apri comunque"; Windows: "Ulteriori informazioni" → "Esegui comunque"), citazione di Radio Browser.
- [ ] **Step 6: Commit nel repository del sito** `radio: pagina e file di Xtreme Radio` (nessun push: la pubblicazione la fa l'autore dalla dashboard).
