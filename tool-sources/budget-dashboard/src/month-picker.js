(function () {
  'use strict';

  const instances = new WeakMap();
  let sequence = 0;

  function create(container) {
    const groupName = 'budget-month-' + ++sequence;
    const fieldset = document.createElement('fieldset');
    const legend = document.createElement('legend');
    const rail = document.createElement('div');
    fieldset.className = 'mp-picker';
    legend.className = 'mp-screenreader';
    rail.className = 'mp-rail';
    fieldset.append(legend, rail);

    const state = { fieldset, legend, radios: [], onChange: null };
    for (let month = 1; month <= 12; month++) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      const value = document.createElement('span');
      const number = document.createElement('b');
      const suffix = document.createElement('small');
      label.className = 'mp-cell';
      input.type = 'radio';
      input.name = groupName;
      input.value = String(month);
      value.className = 'mp-value';
      number.textContent = String(month);
      suffix.textContent = '月';
      value.append(number, suffix);
      label.append(input, value);
      rail.append(label);
      state.radios.push(input);
    }

    rail.addEventListener('change', event => {
      if (event.target.checked) state.onChange?.(Number(event.target.value));
    });
    rail.addEventListener('keydown', event => {
      const index = state.radios.indexOf(event.target);
      if (index < 0) return;
      // Horizontal arrows follow the calendar. Vertical arrows keep the column on a two-row layout.
      const columns = state.radios[6].parentElement.offsetTop === state.radios[0].parentElement.offsetTop ? 12 : 6;
      let next;
      switch (event.key) {
        case 'Home': next = 0; break;
        case 'End': next = 11; break;
        case 'ArrowLeft': next = (index + 11) % 12; break;
        case 'ArrowRight': next = (index + 1) % 12; break;
        case 'ArrowUp': next = (index + (columns === 6 ? 6 : 11)) % 12; break;
        case 'ArrowDown': next = (index + (columns === 6 ? 6 : 1)) % 12; break;
        default: return;
      }
      event.preventDefault();
      const radio = state.radios[next];
      radio.focus({ preventScroll: true });
      if (!radio.checked) radio.click();
    });

    container.replaceChildren(fieldset);
    instances.set(container, state);
    return state;
  }

  function render(container, { year, month, onChange }) {
    let state = instances.get(container);
    if (!state || state.fieldset.parentNode !== container) state = create(container);
    state.onChange = onChange;
    state.legend.textContent = year + ' 年验收月份';
    const selected = Number(month);
    state.radios.forEach((radio, index) => {
      radio.setAttribute('aria-label', year + '年' + (index + 1) + '月');
      radio.checked = index + 1 === selected;
    });
  }

  window.BudgetMonthPicker = Object.freeze({ render });
})();
