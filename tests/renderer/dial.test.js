// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { labelPositions, nearestIndex, stepIndex, createDial } from '../../src/renderer/dial.js';

const stations = Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, name: `Radio ${i}` }));

let el;
beforeEach(() => {
  document.body.innerHTML = `<div id="dial"><svg class="dial-wave"></svg>
    <div class="dial-labels"></div><div class="dial-needle"></div></div>`;
  el = document.getElementById('dial');
});

const labels = () => [...el.querySelectorAll('.dial-labels span')];
const needle = () => el.querySelector('.dial-needle');
const key = (k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
const wheel = (deltaY, deltaX = 0) => el.dispatchEvent(new WheelEvent('wheel', { deltaY, deltaX, bubbles: true, cancelable: true }));

describe('labelPositions', () => {
  it('7 centri crescenti, equidistanti, dentro 0..700', () => {
    const p = labelPositions(7, 700);
    expect(p).toHaveLength(7);
    const gaps = p.slice(1).map((x, i) => x - p[i]);
    gaps.forEach((g) => expect(g).toBeCloseTo(gaps[0]));
    expect(gaps[0]).toBeGreaterThan(0);
    expect(p[0]).toBeGreaterThan(0);
    expect(p[6]).toBeLessThan(700);
    expect(p[0]).toBeCloseTo(700 - p[6]); // stesso margine ai due lati
  });

  it('nessuna tacca per un elenco vuoto', () => {
    expect(labelPositions(0, 700)).toEqual([]);
  });
});

describe('nearestIndex', () => {
  it('sceglie la tacca più vicina, anche oltre gli estremi', () => {
    const p = [50, 150, 250, 350];
    expect(nearestIndex(160, p)).toBe(1);
    expect(nearestIndex(240, p)).toBe(2);
    expect(nearestIndex(-30, p)).toBe(0);
    expect(nearestIndex(999, p)).toBe(3);
  });

  it('-1 senza tacche', () => {
    expect(nearestIndex(10, [])).toBe(-1);
  });
});

describe('stepIndex', () => {
  it('si ferma agli estremi', () => {
    expect(stepIndex(0, -1, 5)).toBe(0);
    expect(stepIndex(4, 1, 5)).toBe(4);
    expect(stepIndex(2, 1, 5)).toBe(3);
    expect(stepIndex(2, -1, 5)).toBe(1);
  });

  it('da nessuna stazione parte dalla prima', () => {
    expect(stepIndex(-1, 1, 5)).toBe(0);
    expect(stepIndex(-1, -1, 5)).toBe(0);
  });
});

describe('createDial', () => {
  it('mostra 7 nomi centrati sulla stazione attiva, evidenziata, con la lancetta sopra', () => {
    createDial(el, { stations, currentIndex: 5, onTune: vi.fn() });
    const visible = labels().filter((s) => !s.classList.contains('off'));
    expect(visible.map((s) => s.textContent)).toEqual(['Radio 2', 'Radio 3', 'Radio 4', 'Radio 5', 'Radio 6', 'Radio 7', 'Radio 8']);
    expect(el.querySelector('.dial-labels span.on').textContent).toBe('Radio 5');
    expect(needle().hidden).toBe(false);
    expect(parseFloat(el.style.getPropertyValue('--needle'))).toBeCloseTo(50);
  });

  it('vicino agli estremi la finestra resta piena e la lancetta si sposta', () => {
    createDial(el, { stations, currentIndex: 0, onTune: vi.fn() });
    expect(parseFloat(el.style.getPropertyValue('--needle'))).toBeCloseTo(100 / 14);
  });

  it('con meno di 7 stazioni le mostra tutte', () => {
    createDial(el, { stations: stations.slice(0, 3), currentIndex: 2, onTune: vi.fn() });
    expect(labels()).toHaveLength(3);
    expect(parseFloat(el.style.getPropertyValue('--needle'))).toBeCloseTo(250 / 3);
  });

  it('nasconde la lancetta se la stazione attiva non è nell\'elenco', () => {
    createDial(el, { stations, currentIndex: -1, onTune: vi.fn() });
    expect(needle().hidden).toBe(true);
    expect(el.querySelector('.dial-labels span.on')).toBeNull();
  });

  it('i nomi restano testo', () => {
    createDial(el, { stations: [{ id: 'x', name: '<img src=x>' }], currentIndex: 0, onTune: vi.fn() });
    expect(el.querySelector('img')).toBeNull();
    expect(labels()[0].textContent).toBe('<img src=x>');
  });

  it('frecce ←/→ chiamano onTune con la stazione vicina, ferme agli estremi', () => {
    const onTune = vi.fn();
    const dial = createDial(el, { stations, currentIndex: 5, onTune });
    key('ArrowRight');
    expect(onTune).toHaveBeenLastCalledWith(6);
    key('ArrowLeft');
    expect(onTune).toHaveBeenLastCalledWith(4);
    dial.update({ stations, currentIndex: 11 });
    onTune.mockClear();
    key('ArrowRight');
    expect(onTune).not.toHaveBeenCalled();
  });

  it('altri tasti non fanno nulla', () => {
    const onTune = vi.fn();
    createDial(el, { stations, currentIndex: 5, onTune });
    key('a');
    expect(onTune).not.toHaveBeenCalled();
  });

  it('la rotella cambia stazione di uno scatto alla volta', () => {
    const onTune = vi.fn();
    const dial = createDial(el, { stations, currentIndex: 5, onTune });
    wheel(100);
    expect(onTune).toHaveBeenLastCalledWith(6);
    dial.update({ stations, currentIndex: 6 });
    wheel(-100);
    expect(onTune).toHaveBeenLastCalledWith(5);
    expect(onTune).toHaveBeenCalledTimes(2);
  });

  it('la rotella del trackpad somma i piccoli movimenti prima di scattare', () => {
    const onTune = vi.fn();
    createDial(el, { stations, currentIndex: 5, onTune });
    wheel(10);
    wheel(10);
    expect(onTune).not.toHaveBeenCalled();
    wheel(30);
    expect(onTune).toHaveBeenCalledWith(6);
  });

  it('trascinare la lancetta sintonizza la tacca più vicina al rilascio', () => {
    const onTune = vi.fn();
    createDial(el, { stations, currentIndex: 5, onTune });
    el.getBoundingClientRect = () => ({ left: 100, width: 700, top: 0, height: 132 });
    const pointer = (type, clientX) => el.dispatchEvent(new MouseEvent(type, { clientX, button: 0, bubbles: true }));
    pointer('pointerdown', 450);
    pointer('pointermove', 600);
    expect(parseFloat(el.style.getPropertyValue('--needle'))).toBeCloseTo((500 / 700) * 100);
    expect(onTune).not.toHaveBeenCalled();
    pointer('pointermove', 740);
    pointer('pointerup', 740); // x = 640 → settima tacca della finestra (Radio 8)
    expect(onTune).toHaveBeenCalledWith(8);
    expect(parseFloat(el.style.getPropertyValue('--needle'))).toBeCloseTo(50); // resta sulla attiva finché non cambia
  });

  it('un clic sulla stazione attiva non la riavvia', () => {
    const onTune = vi.fn();
    createDial(el, { stations, currentIndex: 5, onTune });
    el.getBoundingClientRect = () => ({ left: 0, width: 700, top: 0, height: 132 });
    el.dispatchEvent(new MouseEvent('pointerdown', { clientX: 350, button: 0, bubbles: true }));
    el.dispatchEvent(new MouseEvent('pointerup', { clientX: 350, button: 0, bubbles: true }));
    expect(onTune).not.toHaveBeenCalled();
  });

  it('accessibile come cursore: focus e valore letto', () => {
    createDial(el, { stations, currentIndex: 5, onTune: vi.fn() });
    expect(el.tabIndex).toBe(0);
    expect(el.getAttribute('role')).toBe('slider');
    expect(el.getAttribute('aria-valuenow')).toBe('5');
    expect(el.getAttribute('aria-valuemax')).toBe('11');
    expect(el.getAttribute('aria-valuetext')).toBe('Radio 5');
  });

  it('update aggiorna nomi e lancetta', () => {
    const dial = createDial(el, { stations, currentIndex: 5, onTune: vi.fn() });
    dial.update({ stations: stations.slice(0, 2), currentIndex: 1 });
    expect(labels()).toHaveLength(2);
    expect(el.querySelector('.dial-labels span.on').textContent).toBe('Radio 1');
  });

  it('elenco vuoto: niente nomi, niente lancetta, i comandi non fanno nulla', () => {
    const onTune = vi.fn();
    createDial(el, { stations: [], currentIndex: -1, onTune });
    expect(labels()).toHaveLength(0);
    expect(needle().hidden).toBe(true);
    key('ArrowRight');
    wheel(100);
    expect(onTune).not.toHaveBeenCalled();
  });
});
