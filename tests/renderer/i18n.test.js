import { describe, it, expect } from 'vitest';
import { createI18n, pickLanguage } from '../../src/renderer/i18n.js';
import itDict from '../../src/renderer/locales/it.json';
import enDict from '../../src/renderer/locales/en.json';

const dicts = { it: itDict, en: enDict };

describe('createI18n', () => {
  it('traduce in italiano e in inglese', () => {
    expect(createI18n(dicts, 'it').t('tabs.italy')).toBe('Italia');
    expect(createI18n(dicts, 'en').t('tabs.italy')).toBe('Italy');
  });

  it('espone la lingua attiva', () => {
    expect(createI18n(dicts, 'en').lang).toBe('en');
  });

  it('sostituisce le variabili', () => {
    expect(createI18n(dicts, 'it').t('now.city', { city: 'Roma' })).toBe('Roma');
    expect(createI18n(dicts, 'it').t('now.meta', { city: 'Roma', genre: 'Cultura' })).toBe('Roma · Cultura');
  });

  it('lascia intatti i segnaposto senza valore', () => {
    expect(createI18n({ it: { k: 'Ciao {name}' } }, 'it').t('k')).toBe('Ciao {name}');
  });

  it('chiave mancante in italiano → testo inglese, poi la chiave stessa', () => {
    const i18n = createI18n({ it: {}, en: { 'only.en': 'English {x}' } }, 'it');
    expect(i18n.t('only.en', { x: 1 })).toBe('English 1');
    expect(i18n.t('nowhere')).toBe('nowhere');
  });

  it('lingua sconosciuta → inglese', () => {
    expect(createI18n(dicts, 'de').t('tabs.italy')).toBe('Italy');
  });
});

describe('pickLanguage', () => {
  it('usa la preferenza se impostata', () => {
    expect(pickLanguage('en', 'it-IT')).toBe('en');
    expect(pickLanguage('it', 'en-US')).toBe('it');
  });

  it('altrimenti segue il sistema: it* → it, il resto → en', () => {
    expect(pickLanguage(null, 'it-IT')).toBe('it');
    expect(pickLanguage(null, 'IT')).toBe('it');
    expect(pickLanguage(null, 'fr-FR')).toBe('en');
    expect(pickLanguage(undefined, undefined)).toBe('en');
  });
});

describe('dizionari', () => {
  it('it.json e en.json hanno esattamente le stesse chiavi', () => {
    expect(Object.keys(itDict).sort()).toEqual(Object.keys(enDict).sort());
  });

  it('nessun testo vuoto', () => {
    for (const d of [itDict, enDict]) {
      for (const v of Object.values(d)) expect(typeof v === 'string' && v.trim()).toBeTruthy();
    }
  });
});

describe('translateDom', () => {
  it('applica testo e attributi', async () => {
    const { JSDOM } = await import('jsdom');
    const { translateDom } = await import('../../src/renderer/i18n.js');
    const { document } = new JSDOM('<p data-i18n="tabs.italy"></p><input data-i18n-placeholder="search.placeholder" data-i18n-label="search.label"><button data-i18n-title="toolbar.settings"></button>').window;
    translateDom(document, createI18n(dicts, 'en').t);
    expect(document.querySelector('p').textContent).toBe('Italy');
    expect(document.querySelector('input').placeholder).toBe('Search for a station');
    expect(document.querySelector('input').getAttribute('aria-label')).toBe('Search for a station');
    expect(document.querySelector('button').title).toBe('About and settings');
  });
});
