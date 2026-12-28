# Xtreme Radio

Radio in streaming per Windows e Mac. Le principali radio italiane sono già pronte; le altre arrivano da [Radio Browser](https://www.radio-browser.info/), con ricerca, generi e preferiti. Interfaccia in italiano e in inglese.

Download e novità: <https://xtremepc.it/download#xtreme-radio>

## Primo avvio

- **Mac**: l'app non è firmata da uno sviluppatore Apple. La prima volta fai clic destro sull'app → **Apri** → **Apri**. Sulle versioni recenti di macOS, se non basta: Impostazioni di Sistema → Privacy e sicurezza → **Apri comunque**.
- **Windows**: SmartScreen può mostrare un avviso. Fai clic su **Ulteriori informazioni** → **Esegui comunque**.
- **Windows portable**: preferiti e impostazioni stanno nella cartella `XtremeRadio-dati`, accanto all'`.exe`. Copia entrambi per portarti dietro tutto. Se la cartella non è scrivibile, l'app usa la cartella dati standard di Windows.

## Avvio dai sorgenti

Serve Node.js 22.

```sh
npm ci
npm start
```

Test:

```sh
npm test          # test unitari (vitest)
npm run test:e2e  # test di fumo dell'app vera, senza rete (Playwright)
```

## Pacchetti

```sh
npm run dist:mac  # release/Xtreme-Radio-<versione>-mac-arm64.dmg e -mac-x64.dmg
npm run dist:win  # release/Xtreme-Radio-<versione>-win-x64.zip e -win-x64-portable.exe
```

L'icona nasce da `build/icon.svg`: dopo una modifica esegui `npm run icon`.

Su GitHub il workflow **Pacchetti** costruisce Windows e Mac a ogni tag `v*` (o a mano) e li allega come artifact. Il workflow **Verifica stream italiani** controlla ogni giorno alle 06:00 UTC gli stream delle radio italiane e, se qualcuna non suona, apre o aggiorna la issue "Radio italiane: stream da sistemare".

## Aggiornare le radio italiane

L'app legge `https://xtremepc.it/radio/italiane.json` e lo usa se la sua `revision` è più alta di quella inclusa nell'app. Senza rete usa l'ultima copia scaricata o quella inclusa.

1. Modifica `data/italiane.json` e aumenta `revision` di 1.
2. Verifica gli stream: `npm run check-streams` (oppure solo alcune radio: `npm run check-streams -- rai-radio1 rtl-1025`).
3. Carica il file sul sito come `radio/italiane.json`.
4. Fai il commit: la prossima versione dell'app lo includerà.

## Licenza

© 2026 Xtreme Pc s.a.s. di Ferrero Carlo & C. Uso gratuito, modifiche non consentite.
Le condizioni sono in [LICENZA.txt](LICENZA.txt), incluso nei pacchetti e nella finestra Informazioni.
I componenti di terzi (Electron, hls.js, il carattere Archivo) restano sotto le loro licenze.
