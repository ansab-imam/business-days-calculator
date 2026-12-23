# Business Days Calculator

A small, dependency-free web app and JavaScript library for working-day maths. It counts the business days between two dates, or adds and subtracts business days from a date to find a deadline ("payment due in 30 business days", "delivery in 10 working days"). You choose the weekend (Saturday and Sunday, Friday and Saturday, Friday only or Sunday only, since weekends differ by country) and paste your own holiday list, and it shows the answer together with every weekend day and holiday it skipped. It is aimed at anyone who quotes or tracks deadlines: sales and account teams, freelancers, finance and operations staff, and developers who need the same logic in their own code. Everything runs in the browser; nothing is sent anywhere.

## Screenshot

![Screenshot](docs/screenshot.jpg)

## Features

- Two modes: count working days between two dates, or add/subtract N working days from a date
- Choose whether the start date and the end date count (inclusive or exclusive of either end)
- Weekend presets for different countries: Saturday and Sunday, Friday and Saturday, Friday only, Sunday only
- Paste or type holidays, one `YYYY-MM-DD` per line with an optional name; lines it can't read are listed, not silently dropped
- A holiday that falls on a weekend is counted once, as a weekend day, and called out
- Shows the result, the calendar days spanned, and every weekend day and holiday that was skipped
- End date before start date gives a negative count; a negative N counts backwards
- Date-only arithmetic in UTC, so time zones and daylight saving can never move a date by one
- The same logic file works as a browser script and as an importable library
- Copy result to clipboard, settings saved in your browser (localStorage), and a Reset button
- Responsive down to 375px, keyboard accessible, no frameworks, no build step

## How to use

Open `index.html` directly in a browser. That's it.

If you prefer serving it locally (for example so the clipboard API is available in every browser), run:

```bash
npx serve .
```

and open the URL it prints.

## A worked example

An invoice dated Tuesday 1 December 2026 is due in **30 business days**. The office uses a Saturday and Sunday weekend and is closed on these days:

```
2026-12-25 Christmas Day
2026-12-26 Boxing Day
2026-12-28 Boxing Day (substitute)
2027-01-01 New Year's Day
```

Choose **Add or subtract days**, set the start date to 1 Dec 2026, enter 30, and paste the list. The calculator shows:

| | |
| --- | --- |
| Deadline | **Fri 15 Jan 2027** |
| Calendar days | 45 |
| Weekend days skipped | 12 (5, 6, 12, 13, 19, 20, 26, 27 Dec and 2, 3, 9, 10 Jan) |
| Holidays skipped | 3 (Christmas Day, Boxing Day (substitute), New Year's Day) |

Boxing Day itself is a Saturday, so it is already a weekend day and is not counted a second time. Without any holidays the same 30 business days would end on Tue 12 Jan 2027, so the holiday list moves the deadline by three days.

Switch to **Count days between dates** with 1 Dec 2026 to 31 Dec 2026 (both dates counted) and the same holidays, and the answer is **21 business days**: 31 calendar days, minus 8 weekend days, minus Christmas Day and the substitute Boxing Day.

## Use it as a library

`businessdays.js` has no dependencies and does not touch the page. In a browser, load it with a normal script tag and use `window.BusinessDays`:

```html
<script src="businessdays.js"></script>
<script>
  const { addBusinessDays } = BusinessDays;
  console.log(addBusinessDays({ start: '2026-12-01', days: 30 }).date); // '2027-01-12'
</script>
```

In Node (18 or newer), import the file once and it registers the same object on `globalThis`:

```js
await import('./businessdays.js');
const { countBusinessDays, addBusinessDays, parseHolidays } = globalThis.BusinessDays;
```

All dates go in and come out as `'YYYY-MM-DD'` strings.

### `countBusinessDays(options)`

Counts working days between two dates.

| Option | Default | Meaning |
| --- | --- | --- |
| `start`, `end` | required | The two dates |
| `weekend` | `'sat-sun'` | `'sat-sun'`, `'fri-sat'`, `'fri'`, `'sun'`, or an array of weekday numbers (0 = Sunday … 6 = Saturday) |
| `holidays` | `[]` | An array of `'YYYY-MM-DD'` strings or `{ date, name }` objects, or holiday text in the format above |
| `includeStart`, `includeEnd` | `true` | Whether each end date itself is counted |

```js
const { holidays } = parseHolidays('2026-12-25 Christmas Day\n2026-12-26 Boxing Day\n2026-12-28 Boxing Day (substitute)');

const r = countBusinessDays({ start: '2026-12-01', end: '2026-12-31', holidays });
r.businessDays;        // 21
r.calendarDays;        // 31
r.weekendDays.length;  // 8
r.holidays;            // [{ date: '2026-12-25', name: 'Christmas Day' }, { date: '2026-12-28', name: 'Boxing Day (substitute)' }]
r.holidaysOnWeekends;  // [{ date: '2026-12-26', name: 'Boxing Day' }]

countBusinessDays({ start: '2026-12-01', end: '2026-12-31', weekend: 'fri-sat' }).businessDays; // 23
countBusinessDays({ start: '2026-12-14', end: '2026-12-07' }).businessDays;                    // -6 (end is before start)
```

### `addBusinessDays(options)`

Moves forward (positive `days`) or backward (negative `days`) by a number of working days. The start date itself is never counted, so 10 business days from a Monday lands on the Monday two weeks later. `days: 0` returns the start date unchanged. Takes the same `weekend` and `holidays` options.

```js
addBusinessDays({ start: '2026-12-07', days: 10 }).date;             // '2026-12-21'
addBusinessDays({ start: '2026-12-05', days: 1 }).date;              // '2026-12-07' (Saturday start -> Monday)
addBusinessDays({ start: '2027-01-15', days: -10, holidays }).date;  // '2027-01-01'

const d = addBusinessDays({ start: '2026-12-01', days: 30, holidays: ['2026-12-25', '2026-12-28', '2027-01-01'] });
d.date;          // '2027-01-15'
d.calendarDays;  // 45
```

The result also carries `weekendDays`, `holidays` and `holidaysOnWeekends` for the days skipped between the start date and the deadline.

### Helpers

```js
parseHolidays('2026-12-25 Christmas Day\n2026-12-26, Boxing Day\nnot a date');
// { holidays: [{ date: '2026-12-25', name: 'Christmas Day' }, { date: '2026-12-26', name: 'Boxing Day' }],
//   errors:   [{ line: 3, text: 'not a date', message: 'Line 3 must look like 2026-03-15 (YYYY-MM-DD)' }] }

isBusinessDay('2026-12-28', { holidays });  // false
weekday('2026-12-28');                      // 'Monday'
formatLong('2027-01-15');                   // 'Fri 15 Jan 2027'
```

Invalid input (a malformed or impossible date such as `2026-02-30`, an unknown weekend, a weekend covering all seven days, a non-whole number of days) throws a `RangeError` with a plain-English message. `parseHolidays` never throws; it returns bad lines in `errors` instead.

## Run tests

Requires Node.js 20 or newer. There are no dependencies to install.

```bash
npm test
```

Tests use Node's built-in `node:test` runner and run under a time zone with daylight saving. They cover month, year and leap-year boundaries, all four weekend patterns plus a custom one, holidays that fall on weekends (not double-counted), inclusive and exclusive ends, end dates before start dates, negative N, start dates on a weekend, daylight-saving changes, holiday-list parsing, and rejection of invalid input.

## Project structure

```
.
├── index.html                   Page markup
├── styles.css                   Styles
├── app.js                       UI wiring, localStorage, clipboard
├── businessdays.js              Pure business-day logic (no DOM), also usable as a library
├── tests/
│   └── businessdays.test.mjs    Unit tests
├── docs/
│   └── screenshot.jpg           Screenshot used in this README
├── package.json
├── LICENSE
└── README.md
```

`businessdays.js` is a plain script that registers `globalThis.BusinessDays`. That lets the page load it with a normal `<script>` tag (so it works from `file://`, where ES modules are blocked) while Node and the tests load the same file with `import`. Every date is turned into a whole-day number with `Date.UTC`, so the local clock and its time zone never come into the calculation.

## License

MIT © 2026 Socialist Fox. See [LICENSE](LICENSE).
