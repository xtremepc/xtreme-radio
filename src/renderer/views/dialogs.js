// Finestra "Informazioni e impostazioni" e avviso di nuova versione.
// Il markup sta in index.html; qui si collegano apertura, lingua e link.

const isHttps = (url) => {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
};

// getPreference() → 'it' | 'en' | null (automatica); onLanguage(pref) applica e salva.
export function createSettingsDialog({
  root = document, t, openExternal, version, licenseText, appLicenseText = '', getPreference, onLanguage,
}) {
  const dialog = root.getElementById('settings-dialog');
  const opener = root.getElementById('settings');
  let translate = t;

  function paintLanguage() {
    const value = getPreference() ?? 'auto';
    dialog.querySelectorAll('input[name="language"]').forEach((input) => { input.checked = input.value === value; });
  }

  // Testi che dipendono dalla lingua e non hanno data-i18n.
  function refresh(nextT = translate) {
    translate = nextT;
    root.getElementById('about-version').textContent = translate('about.version', { version });
    paintLanguage();
  }

  function open() {
    refresh();
    dialog.showModal();
  }

  opener.addEventListener('click', open);
  root.getElementById('settings-close').addEventListener('click', () => dialog.close());
  // Un clic sullo sfondo (fuori dal riquadro) chiude, come Esc. Il bordo interno del
  // riquadro ha come target il dialog stesso: conta solo un clic fuori dal suo rettangolo.
  dialog.addEventListener('click', (e) => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) dialog.close();
  });
  dialog.addEventListener('close', () => opener.focus());
  dialog.querySelectorAll('a[data-external]').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      if (isHttps(a.href)) openExternal(a.href).catch(() => {});
    });
  });
  dialog.querySelectorAll('input[name="language"]').forEach((input) => {
    input.addEventListener('change', () => onLanguage(input.value === 'auto' ? null : input.value));
  });
  root.getElementById('license-text').textContent = licenseText;
  const appLicense = root.getElementById('app-license-text');
  if (appLicense) appLicense.textContent = appLicenseText;
  refresh();
  return { open, refresh };
}

// Avviso discreto nella barra: compare solo se c'è una versione più nuova.
export function createUpdateNotice({ root = document, openExternal }) {
  const button = root.getElementById('update');
  let info = null;
  let translate = (k) => k;

  function render() {
    button.hidden = !info;
    if (!info) return;
    button.textContent = translate('update.available', { version: info.version });
    button.setAttribute('aria-label', translate('update.label', { version: info.version }));
  }

  button.addEventListener('click', () => {
    if (info && isHttps(info.url)) openExternal(info.url).catch(() => {});
  });
  return {
    show(next, t) {
      info = next && next.available ? next : null;
      translate = t;
      render();
    },
    refresh(t) {
      translate = t;
      render();
    },
  };
}
