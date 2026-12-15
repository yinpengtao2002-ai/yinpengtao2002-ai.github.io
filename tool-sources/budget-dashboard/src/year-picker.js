(function () {
  'use strict';

  const windows = new WeakMap();
  const windowSize = 4;
  let nextId = 0;

  function arrow(label, className, controlId) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'yp-arrow ' + className;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-controls', controlId);
    button.title = label;
    return button;
  }

  function fitStart(state, index) {
    return Math.max(0, Math.min(index, state.maxStart));
  }

  function showYear(state, year) {
    const index = state.years.indexOf(year);
    if (index < 0) return;
    if (index < state.start) state.start = index;
    if (index >= state.start + windowSize) state.start = index - windowSize + 1;
  }

  function paint(state, focusYear) {
    const visible = state.years.slice(state.start, state.start + windowSize);
    const active = document.activeElement;
    const activeYear = state.options.contains(active) ? Number(active.dataset.year) : null;
    let tabYear = visible.includes(state.year) ? state.year : visible[0];
    if (activeYear != null && visible.includes(activeYear)) tabYear = activeYear;
    if (focusYear != null && visible.includes(focusYear)) tabYear = focusYear;
    for (const [year, button] of state.buttons) {
      button.hidden = !visible.includes(year);
      button.setAttribute('aria-pressed', String(year === state.year));
      button.tabIndex = year === tabYear ? 0 : -1;
    }
    state.newer.setAttribute('aria-disabled', String(state.start === 0));
    state.older.setAttribute('aria-disabled', String(state.start >= state.maxStart));
    state.current.hidden = state.year == null || visible.includes(state.year);
    state.current.textContent = state.current.hidden ? '' : '已选 ' + state.year;
    if (focusYear == null && activeYear != null && !visible.includes(activeYear)) {
      focusYear = activeYear > visible[0] ? visible[0] : visible[visible.length - 1];
    }
    if (focusYear != null && visible.includes(focusYear)) {
      state.buttons.get(focusYear).focus({ preventScroll: true });
    }
  }

  function browse(state, direction) {
    const next = fitStart(state, state.start + direction);
    if (next === state.start) return;
    state.start = next;
    paint(state);
    const end = Math.min(next + windowSize, state.years.length) - 1;
    state.status.textContent = '显示 ' + state.years[end] + ' 至 ' + state.years[next] + ' 年';
  }

  function choose(state, year) {
    const changed = year !== state.year;
    state.year = year;
    showYear(state, year);
    paint(state, year);
    if (changed) state.onChange?.(year);
  }

  function create(container) {
    const id = 'budget-year-window-' + ++nextId;
    const picker = document.createElement('div');
    const label = document.createElement('span');
    const current = document.createElement('small');
    const options = document.createElement('div');
    const status = document.createElement('span');
    picker.className = 'yp-picker';
    picker.setAttribute('role', 'group');
    picker.setAttribute('aria-labelledby', id + '-label');
    label.id = id + '-label';
    label.className = 'yp-label';
    label.textContent = '查看年度';
    current.className = 'yp-current';
    label.append(current);
    options.className = 'yp-options';
    options.id = id;
    status.className = 'yp-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-atomic', 'true');
    const newer = arrow('更新年份', 'yp-newer', id);
    const older = arrow('更早年份', 'yp-older', id);
    picker.append(label, newer, options, older, status);
    const state = { picker, current, options, newer, older, status, years: [], buttons: new Map(), start: 0, maxStart: 0 };
    newer.addEventListener('click', () => browse(state, -1));
    older.addEventListener('click', () => browse(state, 1));

    let lastWheelAt = -Infinity;
    let lastDirection = 0;
    picker.addEventListener('wheel', event => {
      if (event.ctrlKey || event.metaKey) return;
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      const direction = Math.sign(delta);
      if (!direction || fitStart(state, state.start + direction) === state.start) return;
      event.preventDefault();
      const now = performance.now();
      if (direction !== lastDirection || now - lastWheelAt > 160) browse(state, direction);
      lastDirection = direction;
      lastWheelAt = now;
    }, { passive: false });

    let touch = null;
    let suppressClick = false;
    options.addEventListener('pointerdown', event => {
      suppressClick = false;
      if (event.isPrimary && event.pointerType !== 'mouse') {
        touch = { id: event.pointerId, x: event.clientX, y: event.clientY };
      }
    });
    options.addEventListener('pointercancel', () => { touch = null; });
    options.addEventListener('pointerup', event => {
      if (!touch || event.pointerId !== touch.id) return;
      const dx = event.clientX - touch.x;
      const dy = event.clientY - touch.y;
      touch = null;
      if (Math.abs(dx) < 24 || Math.abs(dx) <= Math.abs(dy) * 1.3) return;
      suppressClick = true;
      browse(state, dx < 0 ? 1 : -1);
    });
    options.addEventListener('click', event => {
      if (suppressClick && event.detail !== 0) {
        suppressClick = false;
        return;
      }
      const button = event.target.closest('button[data-year]');
      if (button) choose(state, Number(button.dataset.year));
    });
    options.addEventListener('keydown', event => {
      if (!event.target.matches('button[data-year]')) return;
      const index = state.years.indexOf(Number(event.target.dataset.year));
      let next;
      switch (event.key) {
        case 'ArrowLeft':
        case 'ArrowUp': next = Math.max(0, index - 1); break;
        case 'ArrowRight':
        case 'ArrowDown': next = Math.min(state.years.length - 1, index + 1); break;
        case 'Home': next = 0; break;
        case 'End': next = state.years.length - 1; break;
        default: return;
      }
      event.preventDefault();
      choose(state, state.years[next]);
    });
    container.replaceChildren(picker);
    windows.set(container, state);
    return state;
  }

  function render(container, { years, recentYears, year, asOf, onChange }) {
    let state = windows.get(container);
    if (!state || state.picker.parentNode !== container) state = create(container);
    const sorted = [...new Set(years.map(Number).filter(Number.isInteger))].sort((a, b) => b - a);
    const yearListChanged = sorted.length !== state.years.length || sorted.some((y, i) => y !== state.years[i]);
    const oldSelection = state.year;
    const priorFocus = state.options.contains(document.activeElement);
    const asOfYear = parseInt(asOf, 10);
    const anchor = Math.max(...(recentYears || []).map(Number).filter(y => sorted.includes(y)));
    const defaultYear = sorted.includes(anchor) ? anchor : (sorted.find(y => y <= asOfYear) ?? sorted[0]);
    // An incomplete historical window stays short. Future years remain available by moving newer.
    state.maxStart = Math.max(0, sorted.length - windowSize, sorted.indexOf(defaultYear));
    state.year = sorted.includes(Number(year)) ? Number(year) : defaultYear;
    state.onChange = onChange;
    if (yearListChanged) {
      const previousStartYear = state.years[state.start];
      state.years = sorted;
      state.start = fitStart(state, sorted.indexOf(sorted.includes(previousStartYear) ? previousStartYear : defaultYear));
      const nodes = [];
      const buttons = new Map();
      sorted.forEach(y => {
        const button = state.buttons.get(y) || document.createElement('button');
        button.type = 'button';
        button.dataset.year = String(y);
        button.textContent = String(y);
        buttons.set(y, button);
        nodes.push(button);
      });
      state.buttons = buttons;
      state.options.replaceChildren(...nodes);
    }
    state.start = fitStart(state, state.start);
    if (oldSelection !== state.year || yearListChanged) showYear(state, state.year);
    paint(state, priorFocus && (oldSelection !== state.year || yearListChanged) ? state.year : null);
  }

  window.BudgetYearPicker = Object.freeze({ render });
})();
