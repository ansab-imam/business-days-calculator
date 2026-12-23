import test from 'node:test';
import assert from 'node:assert/strict';

// Run under a zone with daylight saving to prove local time never leaks in.
process.env.TZ = 'America/New_York';

// businessdays.js is a classic script that registers itself on globalThis.
await import('../businessdays.js');
const { parseDate, formatDate, formatLong, weekday, parseHolidays, isBusinessDay, countBusinessDays, addBusinessDays } = globalThis.BusinessDays;

const XMAS = [
  { date: '2026-12-25', name: 'Christmas Day' },
  { date: '2026-12-26', name: 'Boxing Day' },
  { date: '2027-01-01', name: "New Year's Day" },
];

test('parses and formats date-only values', () => {
  assert.equal(formatDate(parseDate('2026-12-01')), '2026-12-01');
  assert.equal(formatDate(parseDate(' 2024-02-29 ')), '2024-02-29');
  assert.equal(parseDate('1970-01-01'), 0);
  assert.equal(parseDate('1969-12-31'), -1);
  assert.equal(formatDate(-1), '1969-12-31');
  assert.equal(formatLong('2026-12-01'), 'Tue 1 Dec 2026');
});

test('knows the weekday of a date', () => {
  assert.equal(weekday('2026-01-01'), 'Thursday');
  assert.equal(weekday('2024-02-29'), 'Thursday');
  assert.equal(weekday('2026-12-26'), 'Saturday');
  assert.equal(weekday('1969-12-28'), 'Sunday');
  assert.equal(weekday('2000-01-01'), 'Saturday');
});

test('counts a month of working days, inclusive of both ends', () => {
  const r = countBusinessDays({ start: '2026-12-01', end: '2026-12-31' });
  assert.equal(r.businessDays, 23);
  assert.equal(r.calendarDays, 31);
  assert.deepEqual(r.weekendDays, [
    '2026-12-05', '2026-12-06', '2026-12-12', '2026-12-13',
    '2026-12-19', '2026-12-20', '2026-12-26', '2026-12-27',
  ]);
  assert.deepEqual(r.holidays, []);
});

test('a holiday on a weekend is not counted twice', () => {
  const r = countBusinessDays({ start: '2026-12-01', end: '2026-12-31', holidays: XMAS });
  assert.equal(r.businessDays, 22);
  assert.equal(r.weekendDays.length, 8);
  assert.deepEqual(r.holidays, [{ date: '2026-12-25', name: 'Christmas Day' }]);
  assert.deepEqual(r.holidaysOnWeekends, [{ date: '2026-12-26', name: 'Boxing Day' }]);
  assert.equal(r.businessDays + r.weekendDays.length + r.holidays.length, r.calendarDays);
});

test('different weekend patterns', () => {
  const base = { start: '2026-12-01', end: '2026-12-31', holidays: XMAS };
  const friSat = countBusinessDays({ ...base, weekend: 'fri-sat' });
  assert.equal(friSat.businessDays, 23); // both holidays fall on Fri/Sat
  assert.equal(friSat.holidays.length, 0);
  assert.equal(friSat.holidaysOnWeekends.length, 2);

  const fri = countBusinessDays({ ...base, weekend: 'fri' });
  assert.equal(fri.weekendDays.length, 4);
  assert.equal(fri.businessDays, 26); // 27 non-Fridays minus Boxing Day (a Saturday)
  assert.deepEqual(fri.holidays, [{ date: '2026-12-26', name: 'Boxing Day' }]);

  const sun = countBusinessDays({ ...base, weekend: 'sun' });
  assert.equal(sun.weekendDays.length, 4);
  assert.equal(sun.businessDays, 25);

  const custom = countBusinessDays({ start: '2026-12-01', end: '2026-12-31', weekend: [3] }); // Wednesdays off
  assert.equal(custom.businessDays, 26);
});

test('inclusive and exclusive ends', () => {
  const range = { start: '2026-12-07', end: '2026-12-14' }; // Monday to Monday
  assert.equal(countBusinessDays(range).businessDays, 6);
  assert.equal(countBusinessDays(range).calendarDays, 8);
  assert.equal(countBusinessDays({ ...range, includeEnd: false }).businessDays, 5);
  assert.equal(countBusinessDays({ ...range, includeStart: false }).businessDays, 5);
  const neither = countBusinessDays({ ...range, includeStart: false, includeEnd: false });
  assert.equal(neither.businessDays, 4);
  assert.equal(neither.calendarDays, 6);
});

test('same start and end date', () => {
  assert.equal(countBusinessDays({ start: '2026-12-07', end: '2026-12-07' }).businessDays, 1);
  assert.equal(countBusinessDays({ start: '2026-12-05', end: '2026-12-05' }).businessDays, 0);
  const ex = countBusinessDays({ start: '2026-12-07', end: '2026-12-07', includeStart: false });
  assert.equal(ex.businessDays, 0);
  assert.equal(ex.calendarDays, 0);
  const nextDay = countBusinessDays({ start: '2026-12-07', end: '2026-12-08', includeStart: false, includeEnd: false });
  assert.equal(nextDay.businessDays, 0);
  assert.equal(nextDay.calendarDays, 0);
});

test('end before start gives a negative count', () => {
  const r = countBusinessDays({ start: '2026-12-14', end: '2026-12-07' });
  assert.equal(r.businessDays, -6);
  assert.equal(r.reversed, true);
  assert.equal(r.start, '2026-12-14');
  assert.equal(r.end, '2026-12-07');
  // The start date (14th) is excluded, the end date (7th) kept.
  assert.equal(countBusinessDays({ start: '2026-12-14', end: '2026-12-07', includeStart: false }).businessDays, -5);
});

test('month, year and leap-year boundaries', () => {
  assert.equal(countBusinessDays({ start: '2024-02-01', end: '2024-02-29' }).businessDays, 21);
  assert.equal(countBusinessDays({ start: '2026-02-01', end: '2026-02-28' }).businessDays, 20);
  assert.equal(countBusinessDays({ start: '2024-01-01', end: '2024-12-31' }).businessDays, 262);
  assert.equal(countBusinessDays({ start: '2026-01-01', end: '2026-12-31' }).businessDays, 261);
  assert.equal(countBusinessDays({ start: '2024-01-01', end: '2024-12-31' }).calendarDays, 366);
  assert.equal(countBusinessDays({ start: '2026-12-31', end: '2027-01-04' }).businessDays, 3);
  assert.equal(countBusinessDays({ start: '2026-12-31', end: '2027-01-04', holidays: XMAS }).businessDays, 2);
  assert.equal(countBusinessDays({ start: '2026-01-30', end: '2026-02-02' }).businessDays, 2); // Fri to Mon
});

test('daylight-saving changes do not shift any date', () => {
  // US clocks go forward on Sunday 8 March 2026 and back on Sunday 1 November 2026.
  assert.equal(countBusinessDays({ start: '2026-03-06', end: '2026-03-09' }).businessDays, 2);
  assert.equal(countBusinessDays({ start: '2026-10-30', end: '2026-11-02' }).businessDays, 2);
  assert.equal(addBusinessDays({ start: '2026-03-06', days: 1 }).date, '2026-03-09');
  assert.equal(addBusinessDays({ start: '2026-11-02', days: -1 }).date, '2026-10-30');
});

test('adds working days to get a deadline', () => {
  const r = addBusinessDays({ start: '2026-12-07', days: 10 });
  assert.equal(r.date, '2026-12-21');
  assert.equal(r.calendarDays, 14);
  assert.deepEqual(r.weekendDays, ['2026-12-12', '2026-12-13', '2026-12-19', '2026-12-20']);
});

test('30 business days across the holidays and into the new year', () => {
  assert.equal(addBusinessDays({ start: '2026-12-01', days: 30 }).date, '2027-01-12');
  const r = addBusinessDays({ start: '2026-12-01', days: 30, holidays: XMAS });
  assert.equal(r.date, '2027-01-14');
  assert.equal(r.calendarDays, 44);
  assert.equal(r.weekendDays.length, 12);
  assert.deepEqual(r.holidays.map((h) => h.date), ['2026-12-25', '2027-01-01']);
  assert.deepEqual(r.holidaysOnWeekends.map((h) => h.date), ['2026-12-26']);
  // Days strictly between start and result: 29 business days + skipped days.
  assert.equal(29 + r.weekendDays.length + r.holidays.length, r.calendarDays - 1);
});

test('start date on a weekend', () => {
  assert.equal(addBusinessDays({ start: '2026-12-05', days: 1 }).date, '2026-12-07'); // Sat -> Mon
  assert.equal(addBusinessDays({ start: '2026-12-05', days: 5 }).date, '2026-12-11');
  assert.equal(addBusinessDays({ start: '2026-12-06', days: -1 }).date, '2026-12-04'); // Sun -> Fri
  assert.equal(addBusinessDays({ start: '2026-12-05', days: 0 }).date, '2026-12-05');
  assert.equal(countBusinessDays({ start: '2026-12-05', end: '2026-12-11' }).businessDays, 5);
});

test('negative N counts backwards', () => {
  assert.equal(addBusinessDays({ start: '2026-12-14', days: -5 }).date, '2026-12-07');
  const r = addBusinessDays({ start: '2026-12-07', days: -1 });
  assert.equal(r.date, '2026-12-04');
  assert.equal(r.calendarDays, 3);
  assert.deepEqual(r.weekendDays, ['2026-12-05', '2026-12-06']);
  assert.equal(addBusinessDays({ start: '2027-01-04', days: -1, holidays: XMAS }).date, '2026-12-31');
  assert.equal(addBusinessDays({ start: '2024-03-01', days: -1 }).date, '2024-02-29');
});

test('leap-day and month-end deadlines', () => {
  assert.equal(addBusinessDays({ start: '2024-02-28', days: 2 }).date, '2024-03-01');
  assert.equal(addBusinessDays({ start: '2024-02-28', days: 1 }).date, '2024-02-29');
  assert.equal(addBusinessDays({ start: '2026-02-27', days: 1 }).date, '2026-03-02');
  assert.equal(addBusinessDays({ start: '2026-12-31', days: 1, holidays: XMAS }).date, '2027-01-04');
});

test('deadlines with other weekends', () => {
  assert.equal(addBusinessDays({ start: '2026-12-03', days: 1, weekend: 'fri-sat' }).date, '2026-12-06'); // Thu -> Sun
  assert.equal(addBusinessDays({ start: '2026-12-03', days: 1, weekend: 'fri' }).date, '2026-12-05'); // Thu -> Sat
  assert.equal(addBusinessDays({ start: '2026-12-05', days: 1, weekend: 'sun' }).date, '2026-12-07'); // Sat -> Mon
  assert.equal(addBusinessDays({ start: '2026-12-07', days: 6, weekend: 'sun' }).date, '2026-12-14');
});

test('accepts the number of days as a numeric string', () => {
  assert.equal(addBusinessDays({ start: '2026-12-07', days: '10' }).date, '2026-12-21');
  assert.equal(addBusinessDays({ start: '2026-12-14', days: '-5' }).date, '2026-12-07');
});

test('isBusinessDay', () => {
  assert.equal(isBusinessDay('2026-12-24'), true);
  assert.equal(isBusinessDay('2026-12-25', { holidays: XMAS }), false);
  assert.equal(isBusinessDay('2026-12-26'), false);
  assert.equal(isBusinessDay('2026-12-27', { weekend: 'fri-sat' }), true);
  assert.equal(isBusinessDay('2026-12-25', { holidays: ['2026-12-25'] }), false);
});

test('reads a pasted holiday list', () => {
  const { holidays, errors } = parseHolidays([
    '# UK bank holidays',
    '2026-12-28 Boxing Day (substitute)',
    '',
    '2026-12-25, Christmas Day',
    '2027-01-01 - New Year\'s Day',
    '2026-12-31',
    '2026-12-25 Duplicate',
    '25/12/2026 Wrong format',
    '2026-02-30 Not a day',
  ].join('\n'));
  assert.deepEqual(holidays, [
    { date: '2026-12-25', name: 'Christmas Day' },
    { date: '2026-12-28', name: 'Boxing Day (substitute)' },
    { date: '2026-12-31', name: '' },
    { date: '2027-01-01', name: "New Year's Day" },
  ]);
  assert.deepEqual(errors.map((e) => e.line), [8, 9]);
  assert.match(errors[1].message, /not a real calendar date/);
  assert.deepEqual(parseHolidays(''), { holidays: [], errors: [] });
  // Text works directly as the holidays option.
  assert.equal(countBusinessDays({ start: '2026-12-21', end: '2026-12-25', holidays: '2026-12-25 Christmas' }).businessDays, 4);
});

test('rejects invalid input', () => {
  for (const bad of ['2026-02-29', '2026-13-01', '2026-04-31', '12/01/2026', '2026-1-5', '', null, undefined, '0999-01-01']) {
    assert.throws(() => parseDate(bad), RangeError, String(bad));
  }
  assert.throws(() => countBusinessDays({ start: '2026-12-01' }), /End date/);
  assert.throws(() => countBusinessDays({ end: '2026-12-01' }), /Start date/);
  assert.throws(() => countBusinessDays({ start: '2026-12-01', end: '2026-12-31', weekend: 'mon' }), /Unknown weekend/);
  assert.throws(() => countBusinessDays({ start: '2026-12-01', end: '2026-12-31', weekend: [0, 1, 2, 3, 4, 5, 6] }), /every day/);
  assert.throws(() => countBusinessDays({ start: '2026-12-01', end: '2026-12-31', weekend: [7] }), /0 \(Sunday\) to 6/);
  assert.throws(() => countBusinessDays({ start: '2026-12-01', end: '2026-12-31', holidays: ['2026-12-32'] }), /Holiday 1/);
  assert.throws(() => countBusinessDays({ start: '2026-12-01', end: '2026-12-31', holidays: 'nope' }), /Line 1/);
  assert.throws(() => countBusinessDays({ start: '1900-01-01', end: '2200-01-01' }), /200 years/);
  for (const bad of [1.5, 'abc', NaN, Infinity, null, undefined, '', '1e3x']) {
    assert.throws(() => addBusinessDays({ start: '2026-12-01', days: bad }), /whole number/, String(bad));
  }
  assert.throws(() => addBusinessDays({ start: '2026-12-01', days: 50001 }), /between/);
  assert.throws(() => addBusinessDays({ start: 'tomorrow', days: 5 }), /Start date/);
});
