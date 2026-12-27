# File per il sito di Xtreme Radio

Copia il contenuto di questa cartella in `https://www.xtremepc.it/radio/` (cartella `radio/` del sito).

- `index.html`, `assets/`: la pagina di download.
- `version.json`, `italiane.json`: letti dall'app. `italiane.json` deve restare uguale a `data/italiane.json` (il test `tests/site/segnala.test.js` lo controlla).
- `segnala.php`: riceve le segnalazioni. Serve PHP sul server.
- `segnalazioni/`: deve essere scrivibile dal server. Il suo `.htaccess` blocca l'accesso dal web. Le segnalazioni finiscono in `segnalazioni/AAAA-MM.jsonl.php`.

Funziona sia con Apache sia con nginx. Anche se il server ignora `.htaccess`, i file privati (`.sale.php`, `limiti.php`, `AAAA-MM.jsonl.php`) sono PHP e iniziano con `<?php exit; ?>`: aprirli dal web non mostra nulla. Per leggere le segnalazioni scarica il file via FTP/SSH e ignora la prima riga: ogni riga successiva è un oggetto JSON (per esempio `tail -n +2 2027-01.jsonl.php`).

I file da scaricare vanno nella stessa cartella di `index.html`, con questi nomi:

- `Xtreme-Radio-0.1.0-win-x64.zip`
- `Xtreme-Radio-0.1.0-win-x64-portable.exe`
- `Xtreme-Radio-0.1.0-mac-arm64.dmg`
- `Xtreme-Radio-0.1.0-mac-x64.dmg`

Se cambi versione, aggiorna `version.json` e i nomi nei link di `index.html`.

`LICENZA.txt` è la licenza d'uso del programma: caricala insieme a `index.html` (la pagina la collega in fondo). Se modifichi la licenza, aggiorna anche la copia nella radice del repository dell'app.
