// Accessible controls shared by the settings window and the capture sheet:
// radio groups (segmented controls, swatches, the rail) with one tab stop and
// arrow keys, switches (role="switch"), toggle buttons and a number stepper.
// Loaded as a classic <script> and with require() by node tests.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.Controls = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // Index reached from `current` with `key`, or null when the key is not a
  // navigation key. Wraps around.
  function nextIndex(current, key, count) {
    switch (key) {
      case 'ArrowRight':
      case 'ArrowDown':
        return (current + 1) % count;
      case 'ArrowLeft':
      case 'ArrowUp':
        return (current - 1 + count) % count;
      case 'Home':
        return 0;
      case 'End':
        return count - 1;
      default:
        return null;
    }
  }

  function stepValue(value, delta, min, max) {
    const v = isNaN(value) ? min : value + delta;
    return Math.min(max, Math.max(min, v));
  }

  // Roving tab stop over `items`; `isOn(item)` tells which one holds it.
  function roving(items, isOn) {
    const on = items.findIndex(isOn);
    items.forEach((b, i) => { b.tabIndex = i === (on < 0 ? 0 : on) ? 0 : -1; });
  }

  // role="radiogroup" whose buttons carry role="radio" and data-value.
  // Arrow keys move and select (WAI-ARIA radio group pattern).
  function radioGroup(el, onChange) {
    const items = () => Array.from(el.querySelectorAll('[role="radio"]'));
    const api = {
      el,
      get value() {
        const b = items().find((x) => x.getAttribute('aria-checked') === 'true');
        return b ? b.dataset.value : undefined;
      },
      set(value) {
        for (const b of items()) b.setAttribute('aria-checked', String(b.dataset.value === value));
        roving(items(), (b) => b.dataset.value === value);
        if (el.dataset.nameTarget) {
          const t = document.getElementById(el.dataset.nameTarget);
          const b = items().find((x) => x.dataset.value === value);
          if (t && b) t.textContent = b.getAttribute('aria-label') || b.textContent;
        }
      },
    };
    const choose = (b, focus) => {
      if (b.dataset.value === api.value) return;
      api.set(b.dataset.value);
      if (focus) b.focus();
      if (onChange) onChange(b.dataset.value);
    };
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[role="radio"]');
      if (b && el.contains(b)) choose(b, false);
    });
    el.addEventListener('keydown', (e) => {
      const list = items();
      const i = list.indexOf(document.activeElement);
      const n = nextIndex(i < 0 ? 0 : i, e.key, list.length);
      if (n === null) return;
      e.preventDefault();
      e.stopPropagation();
      choose(list[n], true);
    });
    return api;
  }

  // A button with role="switch" and aria-checked.
  function switchControl(btn, onChange) {
    const api = {
      el: btn,
      get checked() { return btn.getAttribute('aria-checked') === 'true'; },
      set(v) { btn.setAttribute('aria-checked', String(!!v)); },
    };
    btn.addEventListener('click', () => {
      api.set(!api.checked);
      if (onChange) onChange(api.checked);
    });
    return api;
  }

  // A button with aria-pressed (B / I / U).
  function pressButton(btn, onChange) {
    const api = {
      el: btn,
      get pressed() { return btn.getAttribute('aria-pressed') === 'true'; },
      set(v) { btn.setAttribute('aria-pressed', String(!!v)); },
    };
    btn.addEventListener('click', () => {
      api.set(!api.pressed);
      if (onChange) onChange(api.pressed);
    });
    return api;
  }

  // .num wrapper holding an <input type="number"> and two step buttons.
  function stepper(el, min, max, onChange) {
    const input = el.querySelector('input');
    const [up, down] = el.querySelectorAll('button');
    const api = {
      el,
      get value() { return parseInt(input.value, 10); },
      set(v) { input.value = String(v); },
    };
    const commit = (v) => {
      api.set(v);
      if (onChange) onChange(v);
    };
    up.addEventListener('click', () => commit(stepValue(api.value, 1, min, max)));
    down.addEventListener('click', () => commit(stepValue(api.value, -1, min, max)));
    input.addEventListener('change', () => commit(stepValue(api.value, 0, min, max)));
    input.addEventListener('input', () => {
      const v = api.value;
      if (!isNaN(v) && v >= min && v <= max && onChange) onChange(v);
    });
    return api;
  }

  // Keep keyboard focus inside `container` while it is open (dialog pattern).
  function trapFocus(container, e) {
    if (e.key !== 'Tab') return;
    const f = Array.from(container.querySelectorAll('button, input, [tabindex="0"]'))
      .filter((x) => !x.disabled && x.offsetParent !== null && x.tabIndex >= 0 && !x.closest('[inert]'));
    if (!f.length) return;
    const first = f[0];
    const last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  return { nextIndex, stepValue, roving, radioGroup, switchControl, pressButton, stepper, trapFocus };
});
