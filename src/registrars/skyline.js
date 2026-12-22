import { config } from '../config.js';
import { logger } from '../lib/logger.js';
import { AppError } from '../lib/errors.js';
import { session, options, hidden, interpretResult, limiter } from './htmlForm.js';

// Skyline Financial Services (skylinerta.com), registrar to many SME issues.
// Plain HTML, no captcha:
//
//   GET  /ipo.php                                   company list (<select name="company">)
//   POST /display_application.php company=ID        the search form, with a csrf_token
//   POST /display_application.php company, pan,     the result
//        csrf_token, action=search
//
// "No record found. We could not find any application matching the details
// entered." is its answer for a PAN with no application (seen for ZZZZZ9999Z).

export { normalizeRecords } from './htmlForm.js';

const NO_RECORD = /No record found|could not find any application/i;
const run = limiter(config.skyline.maxConcurrency);

export async function fetchCompanies() {
  const request = session(config.skyline);
  const { status, html } = await request(`${config.skyline.base}/ipo.php`);
  if (status !== 200) throw new Error(`company list fetch failed: HTTP ${status}`);
  return parseCompanies(html);
}

/** Exported for tests. */
export const parseCompanies = (html) => options(html, 'company');

/** Exported for tests. */
export const interpret = (html) => interpretResult(html, { noRecord: NO_RECORD, registrar: 'Skyline' });

export async function queryByPan({ clientId, pan }) {
  return run(async () => {
    const request = session(config.skyline);
    const url = `${config.skyline.base}/display_application.php`;
    let res;
    try {
      const form = await request(url, { method: 'POST', form: { company: clientId }, referer: `${config.skyline.base}/ipo.php` });
      const token = hidden(form.html, 'csrf_token');
      if (form.status !== 200 || !token) {
        throw new AppError(502, 'UPSTREAM_ERROR', 'Skyline returned an unexpected response.', { upstreamStatus: form.status });
      }
      res = await request(url, {
        method: 'POST',
        form: { client_id: '', application_no: '', pan, csrf_token: token, company: clientId, action: 'search' },
        referer: url,
      });
    } catch (err) {
      if (err instanceof AppError) throw err;
      logger.warn('skyline request failed', { company: clientId, reason: err.name === 'AbortError' ? 'timeout' : 'network' });
      throw new AppError(504, 'UPSTREAM_TIMEOUT', 'Skyline did not respond in time.');
    }
    if (res.status === 429) throw new AppError(429, 'UPSTREAM_RATE_LIMITED', 'Skyline is rate limiting. Try again shortly.');
    if (res.status !== 200) {
      throw new AppError(502, 'UPSTREAM_ERROR', 'Skyline returned an unexpected response.', { upstreamStatus: res.status });
    }
    return interpret(res.html);
  });
}
