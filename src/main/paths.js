const fs = require('node:fs');
const path = require('node:path');

const DATA_DIR_NAME = 'XtremeRadio-dati';

// Prova davvero a scrivere: crea la cartella, scrive e cancella un file.
function isWritable(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, `.scrittura-${process.pid}`);
    fs.writeFileSync(probe, '');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

// XR_USER_DATA (solo per i test) vince su tutto.
// Windows impacchettato: cartella dati accanto all'exe (portable singolo: accanto all'exe originale).
// Se non scrivibile, in sviluppo o su Mac: cartella dati standard dell'app.
function resolveDataDir({
  platform, isPackaged, env, execPath, defaultUserData, isWritable: canWrite = isWritable,
}) {
  if (env.XR_USER_DATA) return env.XR_USER_DATA;
  if (platform !== 'win32' || !isPackaged) return defaultUserData;
  const p = path.win32;
  const base = env.PORTABLE_EXECUTABLE_DIR || p.dirname(execPath);
  const dir = p.join(base, DATA_DIR_NAME);
  return canWrite(dir) ? dir : defaultUserData;
}

module.exports = { resolveDataDir, isWritable, DATA_DIR_NAME };
