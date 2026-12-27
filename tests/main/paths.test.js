import { test, expect } from 'vitest';
import { resolveDataDir } from '../../src/main/paths.js';

const W = { platform: 'win32', isPackaged: true, execPath: 'D:\\XR\\Xtreme Radio.exe', defaultUserData: 'C:\\U\\AppData\\Roaming\\Xtreme Radio' };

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
  expect(resolveDataDir({ platform: 'darwin', isPackaged: true, env: {}, execPath: '/Applications/Xtreme Radio.app/Contents/MacOS/Xtreme Radio',
    defaultUserData: '/Users/u/Library/Application Support/Xtreme Radio', isWritable: () => true }))
    .toBe('/Users/u/Library/Application Support/Xtreme Radio');
});
test('windows non impacchettato (sviluppo): cartella dati standard, non dentro electron', () => {
  expect(resolveDataDir({ ...W, isPackaged: false, env: {}, isWritable: () => true })).toBe(W.defaultUserData);
});
test('XR_USER_DATA (test): vince su tutto', () => {
  expect(resolveDataDir({ ...W, env: { XR_USER_DATA: 'C:\\Temp\\xr' }, isWritable: () => true })).toBe('C:\\Temp\\xr');
  expect(resolveDataDir({ platform: 'darwin', isPackaged: false, env: { XR_USER_DATA: '/tmp/xr' }, execPath: '/x',
    defaultUserData: '/d', isWritable: () => true })).toBe('/tmp/xr');
});
