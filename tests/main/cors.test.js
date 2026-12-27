import { describe, it, expect } from 'vitest';
import { withCors } from '../../src/main/cors.js';

describe('withCors', () => {
  it('sostituisce ogni variante di access-control-allow-origin con *', () => {
    expect(withCors({
      'Access-Control-Allow-Origin': ['https://x'],
      'content-type': ['audio/mpeg'],
    })).toEqual({ 'content-type': ['audio/mpeg'], 'Access-Control-Allow-Origin': ['*'] });
  });
  it('rimuove varianti in minuscolo e duplicate', () => {
    const out = withCors({ 'access-control-allow-origin': ['a'], 'ACCESS-CONTROL-ALLOW-ORIGIN': ['b'] });
    expect(out).toEqual({ 'Access-Control-Allow-Origin': ['*'] });
  });
  it('aggiunge l intestazione se manca e non modifica l originale', () => {
    const src = { 'content-type': ['audio/mpeg'] };
    expect(withCors(src)['Access-Control-Allow-Origin']).toEqual(['*']);
    expect(src).toEqual({ 'content-type': ['audio/mpeg'] });
  });
});
