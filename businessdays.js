// Pure business-day maths, shared by the browser and the tests.
// Written as a plain script that attaches to globalThis (no import/export) so it
// loads via a classic <script> tag on file:// and can still be imported by Node.
//
// Every date is handled as a whole-day number (days since 1970-01-01, built with
// Date.UTC), never as a local Date, so time zones and daylight saving cannot
// shift a date by one.
(function (root) {
  'use strict';

  const DAY_MS = 86400000;
  const MAX_SPAN = 366 * 200; // 200 years is far more than any deadline needs
  const MAX_N = 50000;

  const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // Weekday numbers follow Date#getUTCDay: 0 = Sunday ... 6 = Saturday.
  const WEEKENDS = {
    'sat-sun': { label: 'Saturday and Sunday', days: [6, 0] },
    'fri-sat': { label: 'Friday and Saturday', days: [5, 6] },
    fri: { label: 'Friday only', days: [5] },
    sun: { label: 'Sunday only', days: [0] },
  };

  const pad = (n, w = 2) => String(n).padStart(w, '0');

  // 'YYYY-MM-DD' -> day number. Rejects impossible dates such as 2026-02-30.
  function parseDate(value, label = 'Date') {
    const text = String(value == null ? '' : value).trim();
    if (!text) throw new RangeError(`${label} is missing`);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    if (!m) throw new RangeError(`${label} must look like 2026-03-15 (YYYY-MM-DD)`);
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (year < 1000) throw new RangeError(`${label}: year must be 1000 or later`);
    const ms = Date.UTC(year, month - 1, day);
    const d = new Date(ms);
    if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
      throw new RangeError(`${label}: ${m[0]} is not a real calendar date`);
    }
    return Math.round(ms / DAY_MS);
  }

  function formatDate(dayNumber) {
    const d = new Date(dayNumber * DAY_MS);
    return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }

  // 'Tue 1 Dec 2026'
  function formatLong(value) {
    const n = typeof value === 'number' ? value : parseDate(value);
    const d = new Date(n * DAY_MS);
    return `${DAY_SHORT[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH_SHORT[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  }

  // 1970-01-01 was a Thursday (4).
  function weekdayOf(dayNumber) {
    return (((dayNumber + 4) % 7) + 7) % 7;
  }

  function weekday(value) {
    return DAY_NAMES[weekdayOf(typeof value === 'number' ? value : parseDate(value))];
  }

  // Accepts a preset key ('sat-sun', 'fri-sat', 'fri', 'sun') or an array of
  // weekday numbers. Returns a Set of weekday numbers.
  function resolveWeekend(weekend = 'sat-sun') {
    let days;
    if (Array.isArray(weekend)) {
      days = weekend;
    } else if (Object.prototype.hasOwnProperty.call(WEEKENDS, weekend)) {
      days = WEEKENDS[weekend].days;
    } else {
      throw new RangeError(`Unknown weekend "${weekend}". Use ${Object.keys(WEEKENDS).join(', ')} or an array of weekday numbers`);
    }
    days.forEach((d) => {
      if (!Number.isInteger(d) || d < 0 || d > 6) throw new RangeError('Weekend days must be whole numbers from 0 (Sunday) to 6 (Saturday)');
    });
    const set = new Set(days);
    if (set.size === 7) throw new RangeError('The weekend cannot cover every day of the week');
    return set;
  }

  // Reads one holiday per line: "2026-12-25 Christmas Day", "2026-12-25, Christmas Day"
  // or just "2026-12-25". Blank lines and lines starting with # are ignored.
  // Never throws: bad lines come back in `errors` so a UI can show them.
  function parseHolidays(text) {
    const holidays = [];
    const errors = [];
    const seen = new Set();
    String(text == null ? '' : text).split(/\r?\n/).forEach((raw, i) => {
      const line = raw.trim();
      if (!line || line.startsWith('#')) return;
      const m = /^(\S+?)(?:\s*[,;\t]\s*|\s+[-–]\s+|\s+|$)(.*)$/.exec(line);
      try {
        const n = parseDate(m[1], `Line ${i + 1}`);
        const date = formatDate(n);
        if (seen.has(date)) return;
        seen.add(date);
        holidays.push({ date, name: m[2].trim() });
      } catch (err) {
        errors.push({ line: i + 1, text: line, message: err.message });
      }
    });
    holidays.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return { holidays, errors };
  }

  // Holidays may be given as text, as 'YYYY-MM-DD' strings or as { date, name }.
  // Returns a Map of day number -> name.
  function resolveHolidays(holidays) {
    const map = new Map();
    if (holidays == null) return map;
    if (typeof holidays === 'string') {
      const parsed = parseHolidays(holidays);
      if (parsed.errors.length) throw new RangeError(parsed.errors[0].message);
      holidays = parsed.holidays;
    }
    if (!Array.isArray(holidays)) throw new RangeError('Holidays must be a list of dates');
    holidays.forEach((h, i) => {
      const date = typeof h === 'string' ? h : h && h.date;
      const n = parseDate(date, `Holiday ${i + 1}`);
      if (!map.has(n)) map.set(n, typeof h === 'object' && h.name ? String(h.name) : '');
    });
    return map;
  }

  // Sorts one day into business day, weekend day or holiday. A holiday that falls
  // on a weekend is counted once, as a weekend day, and flagged `holiday`.
  function classify(n, weekendSet, holidayMap) {
    if (weekendSet.has(weekdayOf(n))) return { kind: 'weekend', holiday: holidayMap.has(n) };
    if (holidayMap.has(n)) return { kind: 'holiday', holiday: true };
    return { kind: 'business', holiday: false };
  }

  function isBusinessDay(date, options = {}) {
    const n = parseDate(date);
    return classify(n, resolveWeekend(options.weekend), resolveHolidays(options.holidays)).kind === 'business';
  }

  // Walks the days in [from, to] and gathers what was skipped.
  function tally(from, to, weekendSet, holidayMap) {
    const out = { business: 0, weekendDays: [], holidays: [], holidaysOnWeekends: [] };
    for (let n = from; n <= to; n++) {
      const c = classify(n, weekendSet, holidayMap);
      if (c.kind === 'business') out.business++;
      else if (c.kind === 'holiday') out.holidays.push({ date: formatDate(n), name: holidayMap.get(n) });
      else {
        out.weekendDays.push(formatDate(n));
        if (c.holiday) out.holidaysOnWeekends.push({ date: formatDate(n), name: holidayMap.get(n) });
      }
    }
    return out;
  }

  // Mode 1: how many working days lie between two dates?
  //   includeStart / includeEnd decide whether the two end dates themselves count.
  //   If end is before start the dates are swapped and the count comes back
  //   negative, the same convention spreadsheets use.
  function countBusinessDays({ start, end, weekend = 'sat-sun', holidays = [], includeStart = true, includeEnd = true } = {}) {
    let a = parseDate(start, 'Start date');
    let b = parseDate(end, 'End date');
    const weekendSet = resolveWeekend(weekend);
    const holidayMap = resolveHolidays(holidays);
    const reversed = b < a;
    if (reversed) [a, b] = [b, a];
    if (b - a > MAX_SPAN) throw new RangeError('The dates are more than 200 years apart');

    // When reversed, "start" and "end" keep the meaning the caller gave them.
    const incLow = reversed ? includeEnd : includeStart;
    const incHigh = reversed ? includeStart : includeEnd;
    const from = incLow ? a : a + 1;
    const to = incHigh ? b : b - 1;
    const t = to >= from ? tally(from, to, weekendSet, holidayMap) : tally(1, 0, weekendSet, holidayMap);
    const calendarDays = Math.max(0, to - from + 1);

    return {
      start: formatDate(reversed ? b : a),
      end: formatDate(reversed ? a : b),
      reversed,
      businessDays: reversed ? -t.business : t.business,
      calendarDays,
      weekendDays: t.weekendDays,
      holidays: t.holidays,
      holidaysOnWeekends: t.holidaysOnWeekends,
    };
  }

  // Mode 2: what date is N working days after (or, with a negative N, before) a date?
  //   The start date itself is never counted, so "10 business days from Monday"
  //   lands on the Monday two weeks later. N = 0 returns the start date unchanged.
  function addBusinessDays({ start, days, weekend = 'sat-sun', holidays = [] } = {}) {
    const a = parseDate(start, 'Start date');
    const n = typeof days === 'string' && days.trim() !== '' ? Number(days) : days;
    if (typeof n !== 'number' || !Number.isInteger(n)) throw new RangeError('Number of business days must be a whole number');
    if (Math.abs(n) > MAX_N) throw new RangeError(`Number of business days must be between -${MAX_N} and ${MAX_N}`);
    const weekendSet = resolveWeekend(weekend);
    const holidayMap = resolveHolidays(holidays);

    const step = n < 0 ? -1 : 1;
    let d = a;
    let counted = 0;
    while (counted < Math.abs(n)) {
      d += step;
      if (classify(d, weekendSet, holidayMap).kind === 'business') counted++;
    }
    const lo = Math.min(a, d);
    const hi = Math.max(a, d);
    // Skipped days lie strictly between the start date and the result.
    const t = hi - lo > 1 ? tally(lo + 1, hi - 1, weekendSet, holidayMap) : tally(1, 0, weekendSet, holidayMap);

    return {
      start: formatDate(a),
      days: n,
      date: formatDate(d),
      calendarDays: hi - lo,
      weekendDays: t.weekendDays,
      holidays: t.holidays,
      holidaysOnWeekends: t.holidaysOnWeekends,
    };
  }

  root.BusinessDays = {
    WEEKENDS,
    parseDate,
    formatDate,
    formatLong,
    weekday,
    parseHolidays,
    isBusinessDay,
    countBusinessDays,
    addBusinessDays,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
