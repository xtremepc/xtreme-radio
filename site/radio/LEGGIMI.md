# File per il sito di Xtreme Radio

Questa cartella va nel sito come `radio/` (indirizzo `https://xtremepc.it/radio/`). Senza `www`: il certificato del sito copre solo `xtremepc.it`.

- `version.json`, `italiane.json`: letti dall'app. `italiane.json` deve restare uguale a `data/italiane.json` (il test `tests/site/segnala.test.js` lo controlla).
- `segnala.php`: riceve le segnalazioni. Serve PHP sul server.
- Segnalazioni: nel sito xtremepc.it finiscono in `storage/radio-segnalazioni/AAAA-MM.jsonl.php` (cartella chiusa al web e protetta dal deploy, creata da sola). Se `storage/` non c'è, vanno in `segnalazioni/` accanto a `segnala.php`, che deve essere scrivibile; il suo `.htaccess` blocca l'accesso dal web.
- `index.html`: rimanda alla pagina `https://xtremepc.it/download#xtreme-radio`, dove si scarica il programma.

Il programma, la descrizione e la licenza si gestiscono dal backend del sito, sezione **Download**, come gli altri programmi gratuiti.

Funziona sia con Apache sia con nginx. Anche se il server ignora `.htaccess`, i file privati (`.sale.php`, `limiti.php`, `AAAA-MM.jsonl.php`) sono PHP e iniziano con `<?php exit; ?>`: aprirli dal web non mostra nulla. Per leggere le segnalazioni scarica il file via FTP/SSH e ignora la prima riga: ogni riga successiva è un oggetto JSON (per esempio `tail -n +2 2027-01.jsonl.php`).

Il sito sta dietro nginx e Varnish: `segnala.php` conta le segnalazioni per visitatore usando l'IP vero che il proxy mette in `X-Forwarded-For`, non quello del proxy.

Quando esce una nuova versione: carica i nuovi file dal backend (sezione Download) e aggiorna il numero in `version.json`.
