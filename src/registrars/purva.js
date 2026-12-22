import { config } from '../config.js';
import { logger } from '../lib/logger.js';
import { AppError } from '../lib/errors.js';
import { session, options, hidden, interpretResult, limiter } from './htmlForm.js';

// Purva Sharegistry (purvashare.com). A Django form, no captcha:
//
//   GET  /investor-service/ipo-query     company list (<select name="company_id">)
//                                        and a csrfmiddlewaretoken + csrftoken cookie
//   POST /investor-service/ipo-query     company_id, panNumber, the token -> result
//
// "No record found. Please re-check your Application Number or PAN Number."
// is its answer for a PAN with no application (seen for ZZZZZ9999Z).

export { normalizeRecords } from './htmlForm.js';

const NO_RECORD = /No record found|re-check your Application Number/i;
const run = limiter(config.purva.maxConcurrency);
const page = () => `${config.purva.base}/investor-service/ipo-query`;

export async function fetchCompanies() {
  const request = session(config.purva);
  const { status, html } = await request(page());
  if (status !== 200) throw new Error(`company list fetch failed: HTTP ${status}`);
  return parseCompanies(html);
}

/** Exported for tests. */
export const parseCompanies = (html) => options(html, 'company_id');

/** Exported for tests. */
export const interpret = (html) => interpretResult(html, { noRecord: NO_RECORD, registrar: 'Purva' });

export async function queryByPan({ clientId, pan }) {
  return run(async () => {
    const request = session(config.purva);
    let res;
    try {
      const form = await request(page());
      const token = hidden(form.html, 'csrfmiddlewaretoken');
      if (form.status !== 200 || !token) {
        throw new AppError(502, 'UPSTREAM_ERROR', 'Purva returned an unexpected response.', { upstreamStatus: form.status });
      }
      res = await request(page(), {
        method: 'POST',
        form: { csrfmiddlewaretoken: token, company_id: clientId, applicationNumber: '', panNumber: pan },
        referer: page(),
      });
    } catch (err) {
      if (err instanceof AppError) throw err;
      logger.warn('purva request failed', { company: clientId, reason: err.name === 'AbortError' ? 'timeout' : 'network' });
      throw new AppError(504, 'UPSTREAM_TIMEOUT', 'Purva did not respond in time.');
    }
    if (res.status === 429) throw new AppError(429, 'UPSTREAM_RATE_LIMITED', 'Purva is rate limiting. Try again shortly.');
    if (res.status !== 200) {
      throw new AppError(502, 'UPSTREAM_ERROR', 'Purva returned an unexpected response.', { upstreamStatus: res.status });
    }
    return interpret(res.html);
  });
}
