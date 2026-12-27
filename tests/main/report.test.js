import { describe, it, expect, vi } from 'vitest';
import { sendReport, REPORT_URL } from '../../src/main/report.js';

const station = { id: 'it:rai1', name: 'Rai Radio 1', extra: 'no' };
const base = (fetch) => ({
  fetch, station, streamUrl: 'https://a.example/live', error: 'no-working-stream',
  appVersion: '0.1.0', os: 'darwin 25.0.0',
});

describe('sendReport', () => {
  it('invia in POST JSON solo i campi previsti', async () => {
    const fetch = vi.fn(async () => ({ ok: true }));
    await sendReport({ ...base(fetch), password: 'x' });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(REPORT_URL);
    expect(REPORT_URL).toBe('https://www.xtremepc.it/radio/segnala.php');
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual({
      stationId: 'it:rai1', stationName: 'Rai Radio 1', streamUrl: 'https://a.example/live',
      error: 'no-working-stream', appVersion: '0.1.0', os: 'darwin 25.0.0',
    });
  });
  it('accorcia i testi lunghi', async () => {
    const fetch = vi.fn(async () => ({ ok: true }));
    await sendReport({ ...base(fetch), error: 'e'.repeat(1000) });
    expect(JSON.parse(fetch.mock.calls[0][1].body).error.length).toBe(200);
  });
  it('errore HTTP → eccezione', async () => {
    await expect(sendReport(base(vi.fn(async () => ({ ok: false, status: 404 }))))).rejects.toThrow('REPORT_FAILED');
  });
  it('errore di rete → eccezione', async () => {
    await expect(sendReport(base(vi.fn(async () => { throw new Error('offline'); })))).rejects.toThrow('REPORT_FAILED');
  });
  it('senza stazione valida non invia nulla', async () => {
    const fetch = vi.fn();
    await expect(sendReport({ ...base(fetch), station: null })).rejects.toThrow('REPORT_FAILED');
    expect(fetch).not.toHaveBeenCalled();
  });
});
