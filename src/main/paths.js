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

// Windows: cartella dati accanto all'exe (portable singolo: accanto all'exe originale).
// Se non scrivibile, o su Mac: cartella dati standard dell'app.
function resolveDataDir({ platform, env, execPath, defaultUserData, isWritable: canWrite = isWritable }) {
  if (platform !== 'win32') return defaultUserData;
  const p = path.win32;
  const base = env.PORTABLE_EXECUTABLE_DIR || p.dirname(execPath);
  const dir = p.join(base, DATA_DIR_NAME);
  return canWrite(dir) ? dir : defaultUserData;
}

module.exports = { resolveDataDir, isWritable, DATA_DIR_NAME };
