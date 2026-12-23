// Dialogs take part in browser history: the Back key closes the top dialog and
// leaves the board where it was. Closing by button or Escape removes that entry.
(function () {
  'use strict';

  const stack = [];
  const waiting = [];
  let returning = false;

  const depthOf = state => Number(state?.overlay) || 0;

  function open(dialog) {
    if (dialog.open) return;
    dialog.showModal();
    if (!dialog.dataset.overlay) {
      dialog.dataset.overlay = 'true';
      dialog.addEventListener('close', () => closed(dialog));
    }
    const entry = { dialog, recorded: false };
    stack.push(entry);
    write(() => {
      if (!stack.includes(entry)) return;
      try {
        history.pushState({ ...history.state, overlay: depthOf(history.state) + 1 }, '');
        entry.recorded = true;
      } catch (error) {
        if (error.name !== 'SecurityError') throw error;
      }
    });
  }

  function closed(dialog) {
    if (dialog.open) return;
    const at = stack.findIndex(entry => entry.dialog === dialog);
    if (at < 0) return;
    const [entry] = stack.splice(at, 1);
    if (!entry.recorded) return;
    returning = true;
    history.back();
  }

  // History moves finish later. Hold other history writes until they do, so a
  // quick click after closing a dialog cannot land on the entry being removed.
  function write(change) {
    if (returning) waiting.push(change);
    else change();
  }

  // Returns true when the history step only concerned a dialog.
  function handlePop(state) {
    if (returning) {
      returning = false;
      while (waiting.length && !returning) waiting.shift()();
      return true;
    }
    if (!stack.length) return false;
    const depth = depthOf(state);
    let handled = false;
    while (stack.length && stack.filter(entry => entry.recorded).length > depth) {
      stack.pop().dialog.close();
      handled = true;
    }
    return handled;
  }

  window.BudgetOverlay = Object.freeze({ open, write, handlePop });
})();
