// Compact filters: a button that names the current choice and opens the full list.
(function () {
  'use strict';

  let opened = null;

  function close(focusToggle) {
    if (!opened) return;
    const { root, toggle } = opened;
    opened = null;
    root.classList.remove('fm-open');
    toggle.setAttribute('aria-expanded', 'false');
    if (focusToggle) toggle.focus({ preventScroll: true });
  }

  function render(container, menus) {
    const focusLabel = container.contains(document.activeElement)
      ? document.activeElement.closest('.fm')?.getAttribute('aria-label') : null;
    opened = null;
    container.replaceChildren(...menus.map(({ label, options, selected, onChange }, index) => {
      const root = document.createElement('div');
      const toggle = document.createElement('button');
      const list = document.createElement('div');
      const current = options.find(option => option.value === selected) || options[0];
      root.className = 'fm' + (current.value == null ? '' : ' fm-active');
      root.setAttribute('role', 'group');
      root.setAttribute('aria-label', label);
      toggle.type = 'button';
      toggle.className = 'fm-toggle';
      toggle.setAttribute('aria-expanded', 'false');
      list.id = 'filter-menu-' + index;
      toggle.setAttribute('aria-controls', list.id);
      const name = document.createElement('span'), value = document.createElement('b');
      name.textContent = label; value.textContent = current.label;
      toggle.append(name, value);
      list.className = 'fm-list';
      for (const option of options) {
        const button = document.createElement('button'), text = document.createElement('span');
        button.type = 'button';
        button.setAttribute('aria-pressed', String(option === current));
        button.style.setProperty('--depth', option.depth || 0);
        text.textContent = option.label;
        button.append(text);
        if (option.count != null) {
          const count = document.createElement('small');
          count.textContent = option.count + ' 项';
          button.setAttribute('aria-label', option.label);
          button.setAttribute('aria-description', option.count + ' 个预算条目');
          button.append(count);
        }
        button.addEventListener('click', () => { close(true); onChange(option.value); });
        list.append(button);
      }
      toggle.addEventListener('click', () => {
        const wasOpen = opened?.root === root;
        close();
        if (wasOpen) return;
        opened = { root, toggle };
        root.classList.add('fm-open');
        toggle.setAttribute('aria-expanded', 'true');
        list.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
      });
      root.addEventListener('keydown', event => {
        if (opened?.root !== root || !['ArrowDown', 'ArrowUp'].includes(event.key)) return;
        event.preventDefault();
        const buttons = [...list.children], at = buttons.indexOf(document.activeElement);
        const next = at < 0 ? buttons.findIndex(b => b.getAttribute('aria-pressed') === 'true') : at + (event.key === 'ArrowDown' ? 1 : -1);
        buttons[Math.max(0, Math.min(buttons.length - 1, next))].focus();
      });
      root.addEventListener('focusout', event => {
        if (opened?.root === root && event.relatedTarget && !root.contains(event.relatedTarget)) close();
      });
      root.append(toggle, list);
      return root;
    }));
    if (focusLabel) [...container.children].find(root => root.getAttribute('aria-label') === focusLabel)
      ?.querySelector('.fm-toggle').focus({ preventScroll: true });
  }

  document.addEventListener('pointerdown', event => {
    if (opened && !opened.root.contains(event.target)) close();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && opened) { event.preventDefault(); close(true); }
  });
  window.BudgetFilterMenu = Object.freeze({ render });
})();
