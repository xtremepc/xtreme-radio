// Lettore: prova gli indirizzi della stazione uno dopo l'altro e riprende
// da solo quando l'ascolto si interrompe.

const isHlsUrl = (url) => /\.m3u8($|[?#])/i.test(url);

export function createPlayer({
  audio,
  Hls,
  resolve,
  onState,
  click,
  byUuid,
  AudioContext = globalThis.AudioContext,
  startTimeout = 15_000, // attesa massima del primo suono
  stallTimeout = 10_000, // blocco tollerato durante l'ascolto
}) {
  let station = null;
  let status = 'idle';
  let session = null;
  let hls = null;
  let fatalHandler = null;
  let source = null;
  let context = null;
  let gain = null;
  let volume = 1;
  let lastUrl = '';

  audio.crossOrigin = 'anonymous';

  function emit(state, error) {
    status = state;
    onState?.(error ? { state, station, error } : { state, station });
  }

  function detachHls() {
    if (!hls) return;
    hls.destroy();
    hls = null;
  }

  function clearAudio() {
    detachHls();
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }

  // Un solo grafo audio per tutta la vita della pagina: sorgente → volume → uscita.
  // L'onda si aggancia alla sorgente, prima del volume, così non ne dipende.
  function ensureAudioGraph() {
    if (!source && AudioContext) {
      try {
        context = new AudioContext();
        // Prima il guadagno: se fallisse dopo la sorgente, l'audio resterebbe muto.
        const volumeNode = context.createGain();
        const node = context.createMediaElementSource(audio);
        volumeNode.gain.value = volume;
        node.connect(volumeNode);
        volumeNode.connect(context.destination);
        source = node;
        gain = volumeNode;
        audio.volume = 1;
      } catch {
        source = null;
        gain = null;
      }
    }
    if (context?.state === 'suspended') context.resume().catch(() => {});
  }

  function load(url) {
    lastUrl = url;
    detachHls();
    if (isHlsUrl(url) && Hls?.isSupported()) {
      // Solo audio: niente sottotitoli né tracce di metadati, che la CSP bloccherebbe.
      // Niente worker: la CSP non permette worker da blob:, e per l'audio non serve.
      hls = new Hls({
        enableWorker: false,
        enableWebVTT: false,
        enableCEA708Captions: false,
        enableID3MetadataCues: false,
        enableEmsgMetadataCues: false,
        enableDateRangeMetadataCues: false,
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data?.fatal) fatalHandler?.();
      });
      hls.loadSource(url);
      hls.attachMedia(audio);
    } else {
      audio.src = url;
    }
    // L'esito arriva dagli eventi (playing / error) o dal tempo scaduto.
    audio.play()?.catch?.(() => {});
  }

  // Attende un esito sull'elemento audio; 'cancelled' se la sessione viene chiusa.
  function waitFor(sess, setup) {
    return new Promise((done) => {
      const offs = [];
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        offs.forEach((off) => off());
        sess.aborts.delete(abort);
        done(value);
      };
      const abort = () => finish('cancelled');
      sess.aborts.add(abort);
      const on = (name, fn) => {
        audio.addEventListener(name, fn);
        offs.push(() => audio.removeEventListener(name, fn));
      };
      const onFatal = (fn) => {
        fatalHandler = fn;
        offs.push(() => { if (fatalHandler === fn) fatalHandler = null; });
      };
      const after = (ms, fn) => {
        const id = setTimeout(fn, ms);
        offs.push(() => clearTimeout(id));
        return () => clearTimeout(id);
      };
      setup({ on, onFatal, after, finish });
    });
  }

  // Il conteggio di Radio Browser parte solo quando la stazione suona davvero, una volta per ascolto.
  function countClick(sess) {
    const st = sess.station;
    if (sess.counted || st.source !== 'rb' || !st.rbUuid || !click) return;
    sess.counted = true;
    // Facoltativo: un errore non ferma l'ascolto.
    try { Promise.resolve(click(st.rbUuid)).catch(() => {}); } catch { /* facoltativo */ }
  }

  function start(sess, url) {
    load(url);
    return waitFor(sess, ({ on, onFatal, after, finish }) => {
      on('playing', () => {
        countClick(sess);
        emit('playing');
        finish('playing');
      });
      on('error', () => finish('failed'));
      onFatal(() => finish('failed'));
      after(startTimeout, () => finish('failed'));
    });
  }

  // Durante l'ascolto: errore o fine → interruzione subito; blocco → dopo stallTimeout.
  function watchPlayback(sess) {
    return waitFor(sess, ({ on, onFatal, after, finish }) => {
      let cancelStall = null;
      const interrupted = () => finish('interrupted');
      const arm = () => { cancelStall ??= after(stallTimeout, interrupted); };
      const disarm = () => { cancelStall?.(); cancelStall = null; };
      on('error', interrupted);
      on('ended', interrupted);
      onFatal(interrupted);
      on('stalled', arm);
      on('waiting', arm);
      on('playing', disarm);
      on('timeupdate', disarm);
    });
  }

  // Suona un indirizzo; dopo ogni interruzione concede un nuovo tentativo sullo stesso.
  async function playUrl(sess, url) {
    let outcome = await start(sess, url);
    while (outcome === 'playing') {
      if ((await watchPlayback(sess)) === 'cancelled') return 'cancelled';
      emit('loading');
      outcome = await start(sess, url);
    }
    return outcome;
  }

  async function run(sess, st) {
    const queue = [...(st.streams ?? [])];
    const tried = new Set();
    let refreshed = false;
    for (;;) {
      if (!queue.length) {
        // Ultima risorsa per ogni stazione con rbUuid (anche le italiane):
        // l'indirizzo salvato può essere vecchio, se ne chiede uno aggiornato a Radio Browser.
        if (refreshed || !st.rbUuid || !byUuid) break;
        refreshed = true;
        let fresh = null;
        try { fresh = await byUuid(st.rbUuid); } catch { /* resta null */ }
        if (sess.cancelled) return;
        queue.push(...(fresh?.streams ?? []).filter((url) => !tried.has(url)));
        continue;
      }
      const stream = queue.shift();
      if (tried.has(stream)) continue;
      tried.add(stream);
      let urls = [];
      try { urls = await resolve(stream); } catch { /* indirizzo non raggiungibile */ }
      if (sess.cancelled) return;
      for (const url of urls) {
        if ((await playUrl(sess, url)) === 'cancelled') return;
      }
    }
    if (session !== sess) return;
    clearAudio();
    session = null;
    emit('error', new Error(`Nessun indirizzo funzionante per ${st.name}`));
  }

  function cancel() {
    if (!session) return;
    session.cancelled = true;
    [...session.aborts].forEach((abort) => abort());
    session = null;
  }

  function play(st) {
    cancel();
    station = st;
    const sess = { cancelled: false, aborts: new Set(), station: st, counted: false };
    session = sess;
    audio.crossOrigin = 'anonymous';
    ensureAudioGraph();
    emit('loading');
    // Un errore imprevisto non deve lasciare il lettore fermo in caricamento.
    run(sess, st).catch(() => {
      if (session !== sess) return;
      clearAudio();
      session = null;
      emit('error', new Error('player'));
    });
  }

  function stop() {
    cancel();
    clearAudio();
    if (station) emit('idle');
  }

  function toggle() {
    if (status === 'loading' || status === 'playing') stop();
    else if (station) play(station);
  }

  function setVolume(v) {
    volume = Math.min(1, Math.max(0, Number(v) || 0));
    if (gain) gain.gain.value = volume;
    else audio.volume = volume;
  }

  return {
    play,
    stop,
    toggle,
    setVolume,
    get analyserSource() { return source; },
    // L'ultimo indirizzo provato: serve alla segnalazione.
    get lastUrl() { return lastUrl; },
  };
}
