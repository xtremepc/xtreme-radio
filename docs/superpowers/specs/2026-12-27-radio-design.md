# Xtreme Radio: progetto (design)

Data: 27/12/2026. Cartella del progetto: `~/Documents/PROGETTI-VibeCoding/tools/Radio`.

## Intento

Un programma desktop per ascoltare le radio di tutto il mondo, con le principali radio italiane
sempre in primo piano e sempre funzionanti. L'autore (Xtreme PC) lo **distribuisce
pubblicamente dal proprio sito**: è un prodotto, non uno strumento personale. Per questo
contano più del solito tre cose: che le radio partano davvero, che la grafica sia bella e
curata su Windows e su Mac, e che chi lo scarica riesca ad aprirlo e a tenerlo aggiornato.

## Obiettivi

- Ascoltare qualunque radio del mondo cercandola per nome, paese, genere o lingua.
- Le principali radio italiane in evidenza, con stream verificati e correggibili senza
  rilasciare una nuova versione.
- Gira su **Windows** (versione **portable**: un .exe da lanciare senza installazione) e su
  **Mac** (.dmg).
- Grafica "Sintonia" (sotto), identica e curata su entrambi i sistemi.
- Le **onde del suono** visibili mentre la radio suona.
- Preferiti, ascoltate di recente, ripresa dell'ultima radio e del volume all'avvio.
- Avviso quando esce una versione nuova, con link al sito per scaricarla.

## Fuori dallo scopo (per la prima versione)

- Firma del codice (Apple Developer, certificato Windows): decisione dell'autore, si parte
  **non firmato**; sul sito vanno le istruzioni per aprirlo. Si potrà firmare dopo senza
  cambiare il programma.
- Aggiornamento automatico (scarica e installa da solo): basta l'avviso con il link.
- Registrazione, podcast, sveglia, timer di spegnimento, account utente, pubblicità, Linux,
  telefoni.
- Installer Windows: solo portable.

## Cose da evitare a ogni costo (anti-obiettivi)

- Radio italiane che non partono: è la promessa principale del prodotto. (Lezione da
  xdccMule: gli elenchi di indirizzi muoiono nel tempo; serve un modo di correggerli da
  remoto e un controllo periodico.)
- Onde finte: se il suono reale non è leggibile, la scala resta ferma/piatta, non si simula.
- Interfaccia affollata o "da template": la personalità sta nella scala delle frequenze.

## Vincoli

- Distribuito non firmato: su Mac l'utente deve sbloccarlo da Impostazioni → Privacy e
  sicurezza; su Windows compare SmartScreen ("Ulteriori informazioni → Esegui comunque").
- La build Windows non si fa da questo Mac: si costruisce con **GitHub Actions** (runner
  Windows) a ogni nuova versione. Il .dmg si costruisce sul Mac (Apple Silicon) o su Actions.
- Molte radio trasmettono in `http://` semplice; alcune (RAI in particolare) in **HLS**
  (`.m3u8`); altre danno una playlist `.pls`/`.m3u` che contiene l'indirizzo vero.
- Il database delle radio del mondo è **Radio Browser** (radio-browser.info): gratuito,
  senza chiave, gestito dalla comunità. Le sue regole chiedono un User-Agent che identifichi
  l'app e la scelta dinamica del server (i server sono elencati via DNS); è buona educazione
  segnalare il "click" quando si avvia una stazione e citarli nell'app.

## Approcci considerati

1. **Electron** (interfaccia web dentro un'app, motore Chromium incluso). Grafica identica sui
   due sistemi, audio di Chromium che gestisce tutti i formati (HLS con hls.js), pacchetto
   portable per Windows e .dmg per Mac già previsti dagli strumenti. Contro: circa 90–100 MB
   e più memoria. **Scelto dall'autore.**
2. **Tauri** (interfaccia web sul motore del sistema). Leggerissimo (~10 MB), ma motore diverso
   su Windows e Mac e, su Windows, gli stream `http://` tendono a essere bloccati come
   contenuto misto: rischio proprio sulla funzione principale.
3. **Python + Qt** (come xdccMule). Strumento noto, ma una grafica moderna e curata è più
   faticosa e l'audio di Qt è meno affidabile con gli stream su Windows.

## Decisioni prese con l'autore

- Prodotto pubblico e **gratuito**, sul sito dell'autore. Non firmato per ora.
- Nome: **Xtreme Radio**. App ID suggerito `it.xtremepc.radio` (da non cambiare dopo la prima
  versione pubblica: su Mac la cartella dati dipende da nome/ID). Lo stesso nome va nel
  User-Agent verso Radio Browser (`XtremeRadio/<versione>`).
- Lingue: **italiano e inglese** fin dall'inizio (tutti i testi passano da un livello di
  traduzione; lingua presa dal sistema, modificabile nelle impostazioni).
- Tecnologia: Electron.
- Codice su **GitHub, repository privato** (account xtremepc, come xdccMule). Le build (Windows
  su runner Windows, Mac su runner macOS o sul Mac dell'autore) partono da GitHub Actions; poiché
  il repository è privato i file delle release GitHub non sono scaricabili dal pubblico, quindi
  **i pacchetti si pubblicano sul sito** (`xtremepc.it/radio/`). I minuti gratuiti di Actions dei
  repository privati sono limitati (i runner Windows e macOS consumano di più): build solo
  sui rilasci, controllo degli stream su runner Linux.
- **Loghi**: non inclusi nell'app (sono marchi). Si caricano mentre l'app funziona dal campo
  favicon di Radio Browser (per le italiane tramite il loro identificativo Radio Browser); se
  manca o non si carica, tessera colorata con il nome.
- Direzione grafica: **Sintonia**, con l'**onda nella scala** (vedi sotto). Le bozze approvate
  sono in `.superpowers/brainstorm/*/content/sintonia-onde.html` (opzione 1).

## Grafica: "Sintonia"

Omaggio alle radio di design italiane: alluminio chiaro, manopola nera, una scala delle
frequenze nera con lancetta arancione su cui scorrono le stazioni.

- Colori: alluminio `#D7DADD` (fondo), pannello `#E6E8EA`, inchiostro `#1C1D1F` (testo, scala,
  manopola), grigio `#55595F` (testo secondario), segnale arancione `#FF5B1F` (lancetta, onda,
  stato "in onda").
- Carattere: **Archivo** (variabile in larghezza, licenza OFL, incluso nell'app, non caricato
  da internet): larghezza stretta e nero per il nome grande della radio in onda, larga per il
  marchio, normale per il resto.
- Struttura della finestra (dall'alto):
  - barra con marchio, schede **Italia / Mondo / Preferiti / Generi** e ricerca;
  - nome della radio in onda, grande, con città e genere e l'indicatore "In onda";
  - **la scala**: finestra nera con tacche, nomi delle stazioni dell'elenco corrente e la
    lancetta arancione. Mentre la radio suona, dentro la scala, dietro la lancetta, scorre
    **l'onda arancione** del suono reale (oscilloscopio). Ferma la radio, l'onda si spegne;
  - griglia delle stazioni (logo o tessera colorata, nome, città);
  - comandi in basso: manopola play/pausa e volume.
- La scala si può "girare": rotella del mouse, trascinamento della lancetta o frecce
  sinistra/destra spostano la sintonia sulla stazione vicina dell'elenco corrente.
- Rispetta "riduci movimento" del sistema (onda statica o semplificata), focus visibile da
  tastiera, finestra ridimensionabile con una dimensione minima sensata.

## Contenuti e funzioni

- **Italia**: elenco curato delle principali radio italiane, incluso nell'app (vedi sotto).
- **Mondo**: ricerca su Radio Browser per nome, paese, genere (tag) e lingua; risultati
  ordinati per popolarità; solo stazioni segnate come funzionanti da Radio Browser.
- **Generi**: i generi più diffusi come punto di partenza per esplorare.
- **Preferiti** e **ascoltate di recente**, salvati in locale.
- All'avvio riprende l'ultima radio (senza farla partire da sola) e il volume.
- Tasti multimediali della tastiera (play/pausa) e controlli del sistema (Media Session).
- Schermata **Informazioni**: versione, link al sito dell'autore, citazione di Radio Browser.
- **Impostazioni**: lingua (italiano/inglese).
- Errori chiari: se una radio non parte lo dice, prova gli indirizzi di riserva e, per le
  italiane, propone di segnalarlo.

## Radio italiane: elenco curato

- File JSON incluso nell'app con le principali emittenti nazionali, almeno: Rai Radio 1, 2, 3,
  Isoradio, Rai Radio Classica; RTL 102.5; Radio Deejay; Radio 105; RDS; Radio Italia;
  Virgin Radio; Radio Kiss Kiss; m2o; Radio Capital; R101; Radio 24; Radio Monte Carlo;
  Radiofreccia; Radio Zeta; Radio Radicale; Radio Maria. Per ognuna: nome, città, genere,
  colore della tessera, uno o più indirizzi di stream in ordine di preferenza e l'identificativo
  Radio Browser (se esiste) come ultima riserva.
- **Aggiornabile da remoto**: all'avvio l'app scarica una copia aggiornata dello stesso file dal
  sito dell'autore (se più recente la usa e la tiene in cache; se il sito non risponde usa
  quella in cache o quella inclusa). Così uno stream cambiato si corregge in pochi minuti.
- **Controllo automatico**: uno script verifica che ogni stream dell'elenco risponda e
  suoni (non solo che il server risponda), da lanciare a mano e periodicamente su GitHub
  Actions, con un avviso all'autore quando qualcosa si rompe.

## Aspetti tecnici da rispettare

- **Riproduzione**: elemento audio HTML; hls.js per gli `.m3u8` dove il motore non li gestisce;
  le playlist `.pls`/`.m3u` vengono risolte prima di riprodurre.
- **Onde**: Web Audio (AnalyserNode) sul flusso in riproduzione. Il browser non permette di
  leggere il suono di uno stream di un altro sito senza intestazioni CORS, e molte radio non
  le mandano: l'app le aggiunge alle risposte degli stream (Electron permette di modificare le
  intestazioni delle risposte) o usa un'altra tecnica equivalente. Se comunque il suono non è
  leggibile, l'onda resta piatta (mai simulata) e la radio suona lo stesso.
- **Dati utente**: preferiti, recenti, volume, ultima radio e cache vanno nella cartella dati
  dell'app su Mac; nella versione portable di Windows in una cartella accanto all'.exe, così
  il programma resta davvero "portabile" (si sposta su una chiavetta con i suoi dati).
- **Avviso di nuova versione**: un piccolo file JSON sul sito dell'autore con l'ultima versione
  e il link alla pagina di download; controllato all'avvio, al massimo una volta al giorno.
- **Pacchetti**: Windows x64 in .zip e .exe portable (vedi "Pacchetti" sotto); Mac .dmg per Apple Silicon e Intel (o
  universale). Icona da disegnare nello stile Sintonia (scala con lancetta arancione).
- **Sicurezza di base di Electron**: niente integrazione Node nella pagina, ponte tra pagina e
  processo principale limitato a ciò che serve, nessun contenuto remoto eseguito come codice.

## Lasciato a chi costruisce

- Struttura del codice, librerie di supporto, framework per l'interfaccia (o nessuno).
- Universale o due .dmg separati per Mac.
- Numero esatto di stazioni nella griglia, paginazione dei risultati, dettagli della cache.
- Dove esattamente risolvere playlist e redirect (processo principale o pagina).
- Forma e frequenza dello script di controllo degli stream.

## Sito dell'autore (scelte del costruttore, approvabili dall'autore)

Il sito xtremepc.it è un hosting Apache con PHP, pubblicato dall'autore tramite la sua
dashboard (commit "Deploy da dashboard" nel repository del sito); ha già un precedente simile
in `airscout/check_update.php`. Tutto ciò che serve all'app sta sotto `https://www.xtremepc.it/radio/`
(sempre HTTPS: l'app si fida degli indirizzi di stream presi da lì):

- `version.json`: ultima versione e link alla pagina di download.
- `italiane.json`: l'elenco aggiornato delle radio italiane (stesso formato di quello incluso,
  con un numero di revisione). Correggere uno stream = modificare il file e pubblicarlo dalla
  dashboard.
- `segnala.php`: riceve le segnalazioni "questa radio non va" dall'app (radio, indirizzo
  provato, errore, versione dell'app; nessun dato personale), le salva e le limita per evitare
  abusi.
- Una pagina di download con i pacchetti e le istruzioni per aprire un programma non firmato
  su Mac e Windows.

I file vanno aggiunti al repository del sito (`~/Documents/PROGETTI-VibeCoding/xtremepc.it`) e
pubblicati dall'autore.

## Pacchetti (scelta del costruttore)

- **Windows**: due download, entrambi senza installazione: uno **.zip** con la cartella del
  programma (consigliato: parte subito) e il **.exe portable singolo** (si scompatta a ogni avvio,
  più lento). In entrambi i dati stanno in una cartella accanto all'.exe.
- **Mac**: .dmg (Apple Silicon e Intel).
- **Avviso all'autore** dal controllo automatico degli stream: una segnalazione (issue) nel
  repository GitHub privato, creata dall'Action stessa (nessun token nell'app).
