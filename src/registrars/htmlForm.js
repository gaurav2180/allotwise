import { AppError } from '../lib/errors.js';

// Shared by registrars whose allotment page is a plain HTML form (Skyline,
// Purva): a session cookie and a CSRF token from one page, the PAN posted to
// the next, the answer read out of the HTML.
//
// Reading the answer is the risky part. Their "no record" pages are known
// exactly; a found record has not been seen from every registrar, so it is
// read by its labels ("Shares Applied", "Shares Allotted"), and anything that
// does not yield a clear allotted figure is refused as unreadable rather than
// guessed at. A wrong "not allotted" is worse than sending someone to the
// registrar's own page.

export const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36';

const ENTITIES = { amp: '&', nbsp: ' ', lt: '<', gt: '>', quot: '"', apos: "'", '#160': ' ' };

export function decode(s) {
  return String(s ?? '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&([a-z]+);/gi, (m, k) => ENTITIES[k.toLowerCase()] ?? m);
}

export const text = (html) =>
  decode(
    String(html ?? '')
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]*>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();

/**
 * A small cookie jar over fetch: one per lookup, never shared. Redirects are
 * followed here rather than by fetch, which would drop the cookies a redirect
 * sets -- Purva carries its result in exactly such a cookie (Django messages).
 */
export function session({ timeoutMs }) {
  const jar = new Map();
  return async function request(url, opts = {}, hops = 0) {
    const { method = 'GET', form, referer } = opts;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method,
        redirect: 'manual',
        headers: {
          'User-Agent': UA,
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'en-US,en;q=0.9',
          ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
          ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
          ...(referer ? { Referer: referer, Origin: new URL(referer).origin } : {}),
        },
        body: form ? new URLSearchParams(form).toString() : undefined,
        signal: ctrl.signal,
      });
      for (const c of res.headers.getSetCookie?.() ?? []) {
        const [pair] = c.split(';');
        const i = pair.indexOf('=');
        if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
      }
      const location = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && location && hops < 5) {
        const next = new URL(location, url);
        if (next.origin !== new URL(url).origin) throw new Error(`redirected off-site to ${next.origin}`);
        return request(next.href, { referer: url }, hops + 1);
      }
      return { status: res.status, html: await res.text() };
    } finally {
      clearTimeout(timer);
    }
  };
}

/** `<option value="id">Name</option>` pairs of one `<select name=...>`. */
export function options(html, selectName) {
  const select = String(html).match(new RegExp(`<select[^>]*name=["']${selectName}["'][^>]*>([\\s\\S]*?)</select>`, 'i'))?.[1] ?? '';
  const out = [];
  for (const m of select.matchAll(/<option[^>]*value=["']([^"']+)["'][^>]*>([\s\S]*?)<\/option>/gi)) {
    const name = text(m[2]);
    if (m[1].trim() && name) out.push({ id: m[1].trim(), name });
  }
  return out;
}

/** The value of a hidden input, e.g. a CSRF token. */
export function hidden(html, name) {
  const tag = String(html).match(new RegExp(`<input[^>]*name=["']${name}["'][^>]*>`, 'i'))?.[0] ?? '';
  return tag.match(/value=["']([^"']*)["']/i)?.[1] ?? null;
}

/**
 * Label -> value pairs from the usual result layouts: two-cell rows
 * (`<td>Label</td><td>Value</td>`, `<th>` for the label too), a header row
 * over a value row, and `<label>`/`<dt>`/`<strong>` followed by its value.
 */
export function labelledValues(html) {
  const pairs = [];
  const h = String(html).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ');

  for (const table of h.match(/<table[\s\S]*?<\/table>/gi) ?? []) {
    const rows = (table.match(/<tr[\s\S]*?<\/tr>/gi) ?? []).map((r) =>
      [...r.matchAll(/<t([hd])[^>]*>([\s\S]*?)<\/t\1>/gi)].map((c) => ({ th: c[1].toLowerCase() === 'h', v: text(c[2]) }))
    );
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (row.length === 2) pairs.push([row[0].v, row[1].v]);
      // A header row over value rows: pair each header with the next row's cell.
      const next = rows[i + 1];
      if (row.length > 2 && row.every((c) => c.th) && next && next.length === row.length) {
        row.forEach((c, j) => pairs.push([c.v, next[j].v]));
      }
    }
  }
  for (const m of h.matchAll(/<(label|dt|strong|b)[^>]*>([\s\S]*?)<\/\1>\s*(?:<\/[a-z]+>\s*)*<(p|dd|span|div|td)[^>]*>([\s\S]*?)<\/\3>/gi)) {
    pairs.push([text(m[2]), text(m[4])]);
  }
  // "Label : Value" left as plain text inside one element.
  for (const m of text(h).matchAll(/((?:No\.?\s*of\s*)?(?:Shares|Securities|Qty|Quantity)?\s*(?:Applied|Allotted|Alloted)[A-Za-z .()]*?)\s*[:\-]\s*([0-9][0-9,]*|Not\s+Allot+ed|Nil)/gi)) {
    pairs.push([m[1].trim(), m[2].trim()]);
  }
  return pairs.filter(([k, v]) => k && v).map(([k, v]) => [k.replace(/\s*:\s*$/, '').trim(), v]);
}

const count = (v) => {
  if (/not\s*allot+ed|^nil$|^-$/i.test(String(v).trim())) return 0;
  const m = String(v).replace(/,/g, '').match(/^\s*(\d+)\s*$/);
  return m ? Number(m[1]) : null;
};

/**
 * One result page -> { found, records } in the shape normalizeRecords takes.
 * `noRecord` is the registrar's exact "nothing for this PAN" wording.
 */
export function interpretResult(html, { noRecord, registrar }) {
  const t = text(html);
  if (noRecord.test(t)) return { found: false, records: [] };

  const pairs = labelledValues(html);
  const find = (re, not) => pairs.find(([k]) => re.test(k) && !(not && not.test(k)));
  const allottedPair = find(/allot+ed|allotment\s*(qty|quantity|shares)/i, /date|status|basis/i);
  const appliedPair = find(/appl(ied|y)/i, /allot|date|no\b|number|status/i);
  const allotted = allottedPair ? count(allottedPair[1]) : null;
  const applied = appliedPair ? count(appliedPair[1]) : null;

  if (allotted === null) {
    throw new AppError(
      502,
      'UPSTREAM_UNREADABLE',
      `${registrar} returned a result Allotwise could not read. Check it on ${registrar}'s own site.`
    );
  }
  const name = find(/name/i, /company|issue/i)?.[1] ?? null;
  const application = find(/application\s*(no|number)/i)?.[1] ?? null;
  const dp = find(/dp\s*id|client\s*id|demat/i)?.[1] ?? null;
  return {
    found: true,
    records: [{ name, application_no: application, dpid_client_id: dp, shares_applied: applied ?? 0, shares_allotted: allotted }],
  };
}

export const toInt = (v) => {
  const n = Number.parseInt(String(v ?? '').replace(/,/g, '').trim(), 10);
  return Number.isFinite(n) ? n : 0;
};

/** Shared by both modules: the same record shape as Maashitla's. */
export function normalizeRecords(records) {
  return records.map((r) => {
    const applied = toInt(r.shares_applied);
    const allotted = toInt(r.shares_allotted);
    return {
      applicationNumber: r.application_no ?? null,
      applicantName: r.name ?? null,
      dpClientId: r.dpid_client_id ?? null,
      sharesApplied: applied,
      sharesAllotted: allotted,
      status: allotted > 0 ? (applied && allotted < applied ? 'partially_allotted' : 'allotted') : 'not_allotted',
    };
  });
}

/** One lookup at a time per registrar beyond `max`: shared politeness. */
export function limiter(max) {
  let active = 0;
  const waiters = [];
  return async (fn) => {
    if (active >= max) await new Promise((r) => waiters.push(r));
    active++;
    try {
      return await fn();
    } finally {
      active--;
      waiters.shift()?.();
    }
  };
}
