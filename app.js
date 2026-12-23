// UI wiring: reads the form, calls BusinessDays, renders the result and the
// skipped days, and remembers inputs in localStorage.
(function () {
  'use strict';

  const STORAGE_KEY = 'business-days-calculator:v1';
  const MAX_CHIPS = 200;
  const $ = (id) => document.getElementById(id);
  const BD = window.BusinessDays;
  let lastSummary = '';

  const pad = (n) => String(n).padStart(2, '0');
  const plural = (n, one, many) => `${n.toLocaleString('en-US')} ${Math.abs(n) === 1 ? one : many}`;

  // The user's own calendar date, read once from the local clock.
  function today(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function defaults() {
    return {
      mode: 'count',
      countStart: today(), countEnd: today(30), includeStart: true, includeEnd: true,
      addStart: today(), direction: '1', days: '10',
      weekend: 'sat-sun', holidays: '',
    };
  }

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      return saved && typeof saved === 'object' ? { ...defaults(), ...saved } : defaults();
    } catch { return defaults(); }
  }

  function save(state) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* storage unavailable */ }
  }

  function fillWeekends() {
    const select = $('weekend');
    Object.entries(BD.WEEKENDS).forEach(([key, w]) => select.append(new Option(w.label, key)));
  }

  function readForm() {
    return {
      mode: document.querySelector('input[name="mode"]:checked').value,
      countStart: $('countStart').value,
      countEnd: $('countEnd').value,
      includeStart: $('includeStart').checked,
      includeEnd: $('includeEnd').checked,
      addStart: $('addStart').value,
      direction: $('direction').value,
      days: $('days').value,
      weekend: $('weekend').value,
      holidays: $('holidays').value,
    };
  }

  function writeForm(s) {
    document.querySelector(`input[name="mode"][value="${s.mode === 'add' ? 'add' : 'count'}"]`).checked = true;
    $('countStart').value = s.countStart;
    $('countEnd').value = s.countEnd;
    $('includeStart').checked = s.includeStart !== false;
    $('includeEnd').checked = s.includeEnd !== false;
    $('addStart').value = s.addStart;
    $('direction').value = s.direction === '-1' ? '-1' : '1';
    $('days').value = s.days;
    $('weekend').value = BD.WEEKENDS[s.weekend] ? s.weekend : 'sat-sun';
    $('holidays').value = s.holidays || '';
  }

  function renderHolidayStatus(parsed) {
    const { holidays, errors } = parsed;
    $('holiday-status').textContent = holidays.length ? `${plural(holidays.length, 'holiday', 'holidays')} loaded.` : '';
    const list = $('holiday-errors');
    list.replaceChildren(...errors.map((e) => {
      const li = document.createElement('li');
      const code = document.createElement('code');
      code.textContent = e.text;
      li.append(`Line ${e.line} skipped: `, code);
      return li;
    }));
    list.hidden = errors.length === 0;
  }

  function renderSkipped(result) {
    $('holiday-list').replaceChildren(...result.holidays.map((h) => {
      const li = document.createElement('li');
      const date = document.createElement('span');
      date.textContent = BD.formatLong(h.date);
      const name = document.createElement('span');
      name.textContent = h.name || 'Holiday';
      li.append(date, name);
      return li;
    }));
    $('holiday-none').hidden = result.holidays.length > 0;

    $('weekend-holiday-note').textContent = result.holidaysOnWeekends.length
      ? `${result.holidaysOnWeekends.map((h) => `${h.name || 'A holiday'} (${BD.formatLong(h.date)})`).join(', ')} ${result.holidaysOnWeekends.length === 1 ? 'falls' : 'fall'} on a weekend, so ${result.holidaysOnWeekends.length === 1 ? 'it is' : 'they are'} counted once, as a weekend day.`
      : '';

    const chips = result.weekendDays.slice(0, MAX_CHIPS).map((d) => {
      const li = document.createElement('li');
      li.textContent = BD.formatLong(d);
      return li;
    });
    if (result.weekendDays.length > MAX_CHIPS) {
      const li = document.createElement('li');
      li.textContent = `+ ${(result.weekendDays.length - MAX_CHIPS).toLocaleString('en-US')} more`;
      chips.push(li);
    }
    $('weekend-list').replaceChildren(...chips);
    $('weekend-none').hidden = result.weekendDays.length > 0;

    $('stat-weekend').textContent = result.weekendDays.length.toLocaleString('en-US');
    $('stat-holidays').textContent = result.holidays.length.toLocaleString('en-US');
  }

  function endsLabel(s) {
    if (s.includeStart && s.includeEnd) return 'start and end dates included';
    if (s.includeStart) return 'start date included, end date excluded';
    if (s.includeEnd) return 'start date excluded, end date included';
    return 'start and end dates excluded';
  }

  function render() {
    const s = readForm();
    save(s);
    $('count-fields').hidden = s.mode !== 'count';
    $('add-fields').hidden = s.mode !== 'add';

    const parsed = BD.parseHolidays(s.holidays);
    renderHolidayStatus(parsed);
    const weekendLabel = BD.WEEKENDS[s.weekend].label;

    try {
      let result;
      if (s.mode === 'count') {
        result = BD.countBusinessDays({
          start: s.countStart, end: s.countEnd, weekend: s.weekend, holidays: parsed.holidays,
          includeStart: s.includeStart, includeEnd: s.includeEnd,
        });
        const range = `${BD.formatLong(result.start)} to ${BD.formatLong(result.end)}`;
        $('result-heading').textContent = 'Working days';
        $('result-main').textContent = plural(result.businessDays, 'business day', 'business days');
        $('result-sub').textContent = `${range}, ${endsLabel(s)}.${result.reversed ? ' The end date is before the start date, so the count is negative.' : ''}`;
        $('calendar-note').textContent = `The counted range covers ${plural(result.calendarDays, 'calendar day', 'calendar days')}.`;
        lastSummary = `${plural(result.businessDays, 'business day', 'business days')} from ${range} (${endsLabel(s)}; weekend: ${weekendLabel}; ${plural(result.holidays.length, 'holiday', 'holidays')} skipped).`;
      } else {
        if (String(s.days).trim() === '') throw new RangeError('Enter the number of business days');
        const n = Number(s.days) * Number(s.direction);
        result = BD.addBusinessDays({ start: s.addStart, days: n, weekend: s.weekend, holidays: parsed.holidays });
        const way = result.days < 0 ? 'before' : 'after';
        const count = plural(Math.abs(result.days), 'business day', 'business days');
        $('result-heading').textContent = 'Deadline';
        $('result-main').textContent = BD.formatLong(result.date);
        $('result-sub').textContent = `${count} ${way} ${BD.formatLong(result.start)}.`;
        $('calendar-note').textContent = `That is ${plural(result.calendarDays, 'calendar day', 'calendar days')} ${way} the start date.`;
        lastSummary = `${count} ${way} ${BD.formatLong(result.start)} is ${BD.formatLong(result.date)} (${plural(result.calendarDays, 'calendar day', 'calendar days')}; weekend: ${weekendLabel}; ${plural(result.holidays.length, 'holiday', 'holidays')} skipped).`;
      }
      $('stat-calendar').textContent = result.calendarDays.toLocaleString('en-US');
      renderSkipped(result);
      $('error').hidden = true;
      $('output').hidden = false;
    } catch (err) {
      $('error').textContent = err.message;
      $('error').hidden = false;
      $('output').hidden = true;
    }
    $('copy-status').textContent = '';
  }

  async function copySummary() {
    try {
      await navigator.clipboard.writeText(lastSummary);
      $('copy-status').textContent = 'Copied.';
    } catch {
      $('copy-status').textContent = 'Could not copy. Select the result and copy it manually.';
    }
  }

  fillWeekends();
  writeForm(load());
  $('calc-form').addEventListener('input', render);
  $('calc-form').addEventListener('change', render);
  $('calc-form').addEventListener('submit', (e) => e.preventDefault());
  $('reset').addEventListener('click', () => { writeForm(defaults()); render(); });
  $('copy').addEventListener('click', copySummary);
  render();
})();
