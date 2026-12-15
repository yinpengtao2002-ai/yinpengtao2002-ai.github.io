(function () {
  'use strict';

  const announcements = new WeakMap();
  let serial = 0;

  function cell(value) {
    if (value == null) return '';
    if (typeof value !== 'string') return String(value);
    // Keep formula-like source text literal. Numeric amounts bypass the text guard.
    const guarded = /^[^\S\t\r\n]*[\t\r\n=+@-]/u.test(value) ? "'" + value : value;
    return /["\t\r\n]/.test(guarded) ? '"' + guarded.replaceAll('"', '""') + '"' : guarded;
  }

  function toTSV(rows) {
    return rows.map(row => row.map(cell).join('\t')).join('\r\n');
  }

  function liveRegion(host) {
    let entry = announcements.get(host);
    if (!entry || !entry.node.isConnected) {
      const node = document.createElement('span');
      node.className = 'bc-copy-status';
      node.setAttribute('role', 'status');
      node.setAttribute('aria-atomic', 'true');
      host.append(node);
      entry = { node, timer: 0 };
      announcements.set(host, entry);
    }
    return entry;
  }

  function announce(entry, message) {
    clearTimeout(entry.timer);
    entry.node.textContent = '';
    entry.timer = setTimeout(() => { entry.node.textContent = message; }, 30);
  }

  function rememberContext(trigger) {
    const active = document.activeElement;
    const selection = window.getSelection();
    const ranges = selection ? Array.from({ length: selection.rangeCount }, (_, i) => selection.getRangeAt(i).cloneRange()) : [];
    const anchor = selection?.anchorNode;
    const focus = selection?.focusNode;
    const offsets = selection ? [selection.anchorOffset, selection.focusOffset] : [];
    let inputRange;
    if (active?.matches('input,textarea') && active.selectionStart != null) {
      inputRange = [active.selectionStart, active.selectionEnd, active.selectionDirection];
    }
    const positions = new Map();
    for (const element of [trigger, active]) {
      for (let node = element; node; node = node.parentElement) {
        if (!positions.has(node) && (node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth)) {
          positions.set(node, [node.scrollLeft, node.scrollTop]);
        }
      }
    }
    return function restore() {
      const target = active?.isConnected && active !== document.body ? active : trigger;
      if (target?.isConnected) target.focus({ preventScroll: true });
      // Browsers expose native input selections separately from a document Range.
      // Keep a document text selection if both exist, e.g. after a modal closes.
      const hasDocumentText = ranges.some(range => !range.collapsed);
      if (inputRange && active.isConnected && hasDocumentText) active.setSelectionRange(...inputRange);
      if (selection) {
        selection.removeAllRanges();
        if (ranges.length === 1 && anchor?.isConnected && focus?.isConnected && selection.setBaseAndExtent) {
          try {
            selection.setBaseAndExtent(anchor, offsets[0], focus, offsets[1]);
          } catch {
            selection.addRange(ranges[0]);
          }
        } else {
          for (const range of ranges) if (range.commonAncestorContainer.isConnected) selection.addRange(range);
        }
      }
      if (inputRange && active.isConnected && !hasDocumentText) active.setSelectionRange(...inputRange);
      for (const [node, [x, y]] of positions) {
        if (node.isConnected && node.scrollLeft !== x) node.scrollLeft = x;
        if (node.isConnected && node.scrollTop !== y) node.scrollTop = y;
      }
    };
  }

  function legacyCopy(text, host, trigger) {
    if (typeof document.execCommand !== 'function') return false;
    const restore = rememberContext(trigger);
    const field = document.createElement('textarea');
    field.className = 'bc-copy-probe';
    field.readOnly = true;
    field.tabIndex = -1;
    field.value = text;
    function putText(event) {
      if (!event.clipboardData) return;
      event.clipboardData.setData('text/plain', text);
      event.preventDefault();
    }
    host.append(field);
    try {
      field.addEventListener('copy', putText);
      field.focus({ preventScroll: true });
      field.select();
      return document.execCommand('copy') === true;
    } catch {
      return false;
    } finally {
      field.remove();
      restore();
    }
  }

  function manualCopy(text, label, trigger) {
    const restore = rememberContext(trigger);
    const dialog = document.createElement('dialog');
    const title = document.createElement('h2');
    const help = document.createElement('p');
    const field = document.createElement('textarea');
    const actions = document.createElement('div');
    const select = document.createElement('button');
    const close = document.createElement('button');
    const id = 'bc-copy-' + ++serial;
    dialog.className = 'bc-copy-dialog';
    dialog.setAttribute('aria-labelledby', id);
    title.id = id;
    title.textContent = '手动复制' + label;
    help.id = id + '-help';
    help.textContent = '复制下方选中的表格内容，即可粘贴到 Excel。';
    field.readOnly = true;
    field.wrap = 'off';
    field.value = text;
    field.setAttribute('aria-label', label + '表格内容');
    field.setAttribute('aria-describedby', help.id);
    actions.className = 'bc-copy-actions';
    select.type = close.type = 'button';
    select.textContent = '全选';
    close.textContent = '关闭';
    const selectAll = () => { field.focus({ preventScroll: true }); field.select(); };
    select.addEventListener('click', selectAll);
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => { dialog.remove(); restore(); }, { once: true });
    actions.append(select, close);
    dialog.append(title, help, field, actions);
    document.body.append(dialog);
    dialog.showModal();
    selectAll();
  }

  function button({ label, getRows, text = '复制到 Excel' }) {
    const trigger = document.createElement('button');
    const icon = document.createElement('span');
    const caption = document.createElement('span');
    trigger.type = 'button';
    trigger.className = 'bc-copy';
    trigger.setAttribute('aria-label', '复制' + label + '到 Excel');
    icon.className = 'bc-copy-icon';
    icon.setAttribute('aria-hidden', 'true');
    caption.textContent = text;
    trigger.append(icon, caption);
    let busy = false;
    let timer = 0;
    trigger.addEventListener('mousedown', event => {
      // A pointer copy can leave a search caret or selected table text in place.
      if (event.button === 0 && (document.activeElement !== document.body || !window.getSelection()?.isCollapsed)) {
        event.preventDefault();
      }
    });
    trigger.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      const host = trigger.closest('dialog[open]') || document.body;
      const live = liveRegion(host);
      clearTimeout(timer);
      caption.textContent = text;
      delete trigger.dataset.copied;
      try {
        const tsv = toTSV(getRows());
        let copied = false;
        try {
          if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(tsv);
            copied = true;
          }
        } catch { /* Some embedded and offline browser contexts require the synchronous path. */ }
        if (!copied && trigger.isConnected && (host === document.body || host.open)) copied = legacyCopy(tsv, host, trigger);
        if (copied) {
          trigger.dataset.copied = 'true';
          caption.textContent = '已复制';
          announce(live, label + '已复制，可粘贴到 Excel。');
        } else if (trigger.isConnected && (host === document.body || host.open)) {
          manualCopy(tsv, label, trigger);
        }
      } catch {
        caption.textContent = '复制失败';
        announce(live, label + '复制失败。');
      } finally {
        busy = false;
        timer = setTimeout(() => { caption.textContent = text; delete trigger.dataset.copied; }, 1900);
      }
    });
    return trigger;
  }

  window.BudgetCopy = Object.freeze({ button, toTSV });
})();
