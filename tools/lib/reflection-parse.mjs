// Guide HTML → reflection JSON (PLAN.md §9.4). Pure, no I/O, so it can be unit-tested on a synthetic guide.
// Expected structure: <h1>title</h1>, <div class="date"> or <p class="meta"> overall range, and one <div class="week">
// per week holding <h3>Week N · theme</h3> and <p class="practice">…</p>. Undated weeks are 7-day blocks;
// dated `Week N · Mon D–D · theme` headings provide non-last week ends, and the last week ends on guide.end.
import { validateGuide } from '../../shared/reflection.js';
import { addDays } from '../../shared/time.js';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…' };

export function decode(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

export function text(html) {
  return decode(html.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();
}

function firstMatch(html, re) {
  const m = re.exec(html);
  return m ? m[1] : null;
}

const pad = (n) => String(n).padStart(2, '0');

/** "Oct 21 – Nov 25, 2026", "October 21, 2026 to November 25, 2026", … → {start, end} as YYYY-MM-DD. */
export function parseRange(s) {
  const singleMonth = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\s*[–—-]\s*(\d{1,2})(?:st|nd|rd|th)?\s*,?\s*(20\d{2})\b/i.exec(s);
  if (singleMonth) {
    const mon = MONTHS.indexOf(singleMonth[1].toLowerCase().slice(0, 3)) + 1;
    return { start: singleMonth[4] + '-' + pad(mon) + '-' + pad(singleMonth[2]), end: singleMonth[4] + '-' + pad(mon) + '-' + pad(singleMonth[3]) };
  }
  const re = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?/gi;
  const found = [...s.matchAll(re)].map((m) => ({ mon: MONTHS.indexOf(m[1].toLowerCase().slice(0, 3)) + 1, day: Number(m[2]), year: m[3] ? Number(m[3]) : null }));
  if (found.length < 2) return null;
  const a = found[0];
  const b = found[found.length - 1];
  const anyYear = (s.match(/\b(20\d{2})\b/) || [])[1];
  b.year = b.year ?? (anyYear ? Number(anyYear) : null);
  if (!b.year) return null;
  a.year = a.year ?? (a.mon > b.mon ? b.year - 1 : b.year);
  return { start: a.year + '-' + pad(a.mon) + '-' + pad(a.day), end: b.year + '-' + pad(b.mon) + '-' + pad(b.day) };
}

function dateFromHeading(rest, guideStart) {
  const m = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\s*[–—-]\s*(?:(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+)?(\d{1,2})(?:st|nd|rd|th)?(?:\s*,\s*(20\d{2}))?\s*[·:\-–—]\s*(.+)$/i.exec(rest);
  if (!m) return null;
  const startMon = MONTHS.indexOf(m[1].toLowerCase().slice(0, 3)) + 1;
  const endMon = m[3] ? MONTHS.indexOf(m[3].toLowerCase().slice(0, 3)) + 1 : startMon;
  let year = m[5] ? Number(m[5]) : Number(guideStart.slice(0, 4));
  let start = year + '-' + pad(startMon) + '-' + pad(m[2]);
  if (!m[5] && start < guideStart) {
    year += 1;
    start = year + '-' + pad(startMon) + '-' + pad(m[2]);
  }
  return { start, end: (year + (endMon < startMon ? 1 : 0)) + '-' + pad(endMon) + '-' + pad(m[4]), theme: m[6] };
}

/**
 * The guide's overall date line. Sage's draft has `<div class="date">… · October 21 – November 25, 2026 · …</div>`;
 * the copy published to the private hub has `<p class="meta"><span>…</span><span>October 21 – November 25,
 * 2026</span><span>…</span></p>`. Tags become " · " so adjacent spans don't run together ("guideOctober").
 * Only these two elements are read, so other dates in the body (e.g. a "Praxis day" heading) are ignored.
 */
export function dateLineText(html) {
  const inner =
    firstMatch(html, /<div[^>]*class="[^"]*\bdate\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i) ??
    firstMatch(html, /<(?:p|div)[^>]*class="[^"]*\bmeta\b[^"]*"[^>]*>([\s\S]*?)<\/(?:p|div)>/i) ??
    '';
  return text(inner.replace(/<[^>]*>/g, ' · '))
    .replace(/(?:\s*·\s*)+/g, ' · ')
    .replace(/^ · | · $/g, '');
}

/**
 * Returns { guide, problems }. `overrides` may supply {start, end} when the date line can't be parsed.
 * Never includes the input in errors.
 */
export function extractGuide(html, overrides = {}) {
  const problems = [];
  const title = text(firstMatch(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i) || '');
  const range = parseRange(dateLineText(html)) || {};
  const start = overrides.start || range.start;
  const end = overrides.end || range.end;
  if (!start || !end) problems.push('date_range_unparsed');

  // Split on each week block's opening tag; each chunk runs to the next block.
  const chunks = html.split(/<div[^>]*class="[^"]*\bweek\b[^"]*"[^>]*>/i).slice(1);
  const weeks = [];
  chunks.forEach((chunk, i) => {
    const h3 = text(firstMatch(chunk, /<h3[^>]*>([\s\S]*?)<\/h3>/i) || '');
    const m = /^week\s+(\d+)\s*[·:\-–—]\s*(.+)$/i.exec(h3);
    if (!m) {
      problems.push('week_' + (i + 1) + '_heading');
      return;
    }
    const dated = start && dateFromHeading(m[2], start);
    const theme = (dated ? dated.theme : m[2]).replace(/\s*\((?:to|through|until|thru)\b[^)]*\)\s*$/i, '').trim();
    const practice = text(firstMatch(chunk, /<p[^>]*class="[^"]*\bpractice\b[^"]*"[^>]*>([\s\S]*?)<\/p>/i) || '');
    weeks.push({ n: Number(m[1]), ...(dated ? dated : {}), theme, practice });
  });
  if (!weeks.length) problems.push('no_weeks');
  if (problems.length) return { guide: null, problems };

  const datedCount = weeks.filter((w) => w.start).length;
  if (datedCount && datedCount !== weeks.length) return { guide: null, problems: ['week_dates_mixed'] };

  const out = {
    guide: { title, start, end },
    weeks: weeks.map((w, i) => ({
      n: w.n,
      start: datedCount ? (i === 0 ? start : addDays(weeks[i - 1].end, 1)) : addDays(start, 7 * i),
      end: i === weeks.length - 1 ? end : (datedCount ? w.end : addDays(start, 7 * i + 6)),
      theme: w.theme,
      practice: w.practice,
    })),
  };
  if (datedCount) {
    for (let i = 0; i < weeks.length; i += 1) {
      if (weeks[i].start !== out.weeks[i].start) return { guide: null, problems: ['week_' + (i + 1) + '_dates'] };
    }
  }
  const invalid = validateGuide(out);
  return invalid.length ? { guide: null, problems: invalid } : { guide: out, problems: [] };
}

/** Structure-only summary, safe to print: week numbers, dates and text lengths. */
export function summary(g) {
  return [
    'guide ' + g.guide.start + ' → ' + g.guide.end + ', ' + g.weeks.length + ' weeks',
    ...g.weeks.map((w) => '  week ' + w.n + ': ' + w.start + ' → ' + w.end + '  (theme ' + w.theme.length + ' chars, practice ' + w.practice.length + ' chars)'),
  ].join('\n');
}
