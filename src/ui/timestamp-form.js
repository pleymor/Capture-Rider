// The nine timestamp options as one form, shared by the settings page
// (Réglages › Horodatage) and the capture sheet (Options de la capture), so
// both offer the same controls with the same keyboard behaviour.
// Needs Controls, Icons and TimestampPreview (classic scripts).
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.TimestampForm = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const DEFAULTS = {
    enabled: true, fontSize: 14, type: 'banner-dark', textColor: 'white',
    textAlign: 'center', position: 'bottom', bold: false, italic: false, underline: false,
  };

  // Labels carry data-i18n* attributes: I18n.apply() writes the text, now
  // and again when the language changes.
  const radio = (value, key, opts = {}) =>
    `<button type="button" role="radio" aria-checked="false" data-value="${value}"${opts.aria ? ` data-i18n-aria="${key}" data-i18n-title="${key}"` : ` data-i18n="${key}"`}${opts.icon ? ` data-icon="${opts.icon}"` : ''}></button>`;

  // Markup for the grid. `compact` (sheet) puts size and style on one row.
  function markup(compact, ids) {
    const types = compact
      ? [['banner-dark', 'ts.type.dark'], ['banner-light', 'ts.type.light'], ['overlay', 'ts.type.overlay']]
      : [['banner-dark', 'ts.type.bannerDark'], ['banner-light', 'ts.type.bannerLight'], ['overlay', 'ts.type.overlay']];
    const lbl = (id, key) => `<span class="lbl" id="${ids}-${id}" data-i18n="${key}"></span>`;
    const typeSeg = `<div class="seg full" role="radiogroup" data-field="type" aria-labelledby="${ids}-type">${types.map(([v, k]) => radio(v, k)).join('')}</div>`;
    const posSeg = `<div class="row"><div class="seg" role="radiogroup" data-field="position" aria-labelledby="${ids}-position">${radio('top', 'ts.position.top')}${radio('bottom', 'ts.position.bottom')}</div></div>`;
    // Left, centre, right stay in that order: they describe the image.
    const alignSeg = `<div class="row"><div class="seg icons" dir="ltr" role="radiogroup" data-field="textAlign" aria-labelledby="${ids}-align">`
      + radio('left', 'ts.align.left', { aria: true, icon: 'align_l' })
      + radio('center', 'ts.align.center', { aria: true, icon: 'align_c' })
      + radio('right', 'ts.align.right', { aria: true, icon: 'align_r' }) + '</div></div>';
    const size = `<span class="num" data-field="fontSize"><input type="number" min="8" max="72" step="1" inputmode="numeric" aria-labelledby="${ids}-size"><span class="u" aria-hidden="true">px</span>`
      + `<span class="st"><button type="button" tabindex="-1" data-i18n-aria="ts.larger" data-icon="chev_up" data-size="12"></button><button type="button" tabindex="-1" data-i18n-aria="ts.smaller" data-icon="chev_down" data-size="12"></button></span></span>`;
    const style = `<span class="seg icons" role="group" aria-labelledby="${ids}-style">`
      + `<button type="button" aria-pressed="false" data-field="bold" data-i18n-aria="ts.bold" data-i18n-title="ts.bold" data-icon="bold"></button>`
      + `<button type="button" aria-pressed="false" data-field="italic" data-i18n-aria="ts.italic" data-i18n-title="ts.italic" data-icon="italic"></button>`
      + `<button type="button" aria-pressed="false" data-field="underline" data-i18n-aria="ts.underline" data-i18n-title="ts.underline" data-icon="underline"></button></span>`;
    const colours = Object.entries(TimestampPreview.COLOURS)
      .map(([v, c]) => `<button type="button" role="radio" aria-checked="false" data-value="${v}" data-i18n-aria="${c.key}" data-i18n-title="${c.key}" style="background:${c.hex}"></button>`).join('');
    const swatches = `<div class="swatches" role="radiogroup" data-field="textColor" aria-labelledby="${ids}-colour" data-name-target="${ids}-colour-name">${colours}<span class="name" id="${ids}-colour-name" aria-hidden="true"></span></div>`;

    return lbl('type', 'ts.display') + typeSeg
      + lbl('position', 'ts.position') + posSeg
      + lbl('align', 'ts.align') + alignSeg
      + (compact
        ? lbl('size', 'ts.text') + `<span class="sr-only" id="${ids}-style" data-i18n="ts.style"></span><div class="row">${size}${style}</div>`
        : lbl('size', 'ts.size') + `<div class="row">${size}</div>` + lbl('style', 'ts.style') + `<div class="row">${style}</div>`)
      + lbl('colour', 'ts.colour') + swatches;
  }

  // Build the form into `grid` (an element with class ctl-grid).
  // onChange(options) fires on every user change.
  function mount(grid, { compact = false, id = 'ts', onChange } = {}) {
    grid.innerHTML = markup(compact, id);
    Icons.hydrate(grid);
    I18n.apply(grid);
    let enabled = true;
    const changed = () => { if (onChange) onChange(api.get()); };
    const groups = {};
    for (const el of grid.querySelectorAll('[role="radiogroup"][data-field]')) {
      groups[el.dataset.field] = Controls.radioGroup(el, changed);
    }
    const presses = {};
    for (const el of grid.querySelectorAll('[aria-pressed][data-field]')) {
      presses[el.dataset.field] = Controls.pressButton(el, changed);
    }
    const sizeInput = grid.querySelector('[data-field="fontSize"] input');
    // Screen readers hear "14 pixels" in the interface language.
    const sayPixels = () => {
      const v = TimestampPreview.clampFontSize(sizeInput.value);
      sizeInput.setAttribute('aria-valuetext', I18n.plural('ts.size.value', v));
    };
    const size = Controls.stepper(grid.querySelector('[data-field="fontSize"]'), 8, 72, () => { sayPixels(); changed(); });
    const relabel = () => {
      sayPixels();
      // The colour name next to the swatches follows the language.
      groups.textColor.set(groups.textColor.value);
    };
    I18n.onChange(relabel);

    const api = {
      get() {
        return {
          enabled,
          type: groups.type.value,
          position: groups.position.value,
          fontSize: TimestampPreview.clampFontSize(size.value),
          textColor: groups.textColor.value,
          textAlign: groups.textAlign.value,
          bold: presses.bold.pressed,
          italic: presses.italic.pressed,
          underline: presses.underline.pressed,
        };
      },
      set(options) {
        const o = { ...DEFAULTS, ...(options || {}) };
        enabled = !!o.enabled;
        groups.type.set(o.type);
        groups.position.set(o.position);
        groups.textAlign.set(o.textAlign);
        groups.textColor.set(o.textColor);
        size.set(TimestampPreview.clampFontSize(o.fontSize));
        presses.bold.set(o.bold);
        presses.italic.set(o.italic);
        presses.underline.set(o.underline);
        api.setEnabled(enabled);
        relabel();
      },
      // Off: the controls stay visible but inactive (and out of the tab order).
      setEnabled(on) {
        enabled = !!on;
        grid.classList.toggle('off', !enabled);
        grid.toggleAttribute('inert', !enabled);
      },
    };
    api.set(DEFAULTS);
    return api;
  }

  return { DEFAULTS, mount };
});
