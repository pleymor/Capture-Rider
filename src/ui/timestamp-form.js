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

  const radio = (value, label, opts = {}) =>
    `<button type="button" role="radio" aria-checked="false" data-value="${value}"${opts.aria ? ` aria-label="${opts.aria}" title="${opts.aria}"` : ''}>${opts.icon ? '' : label}</button>`;

  // Markup for the grid. `compact` (sheet) puts size and style on one row.
  function markup(compact, ids) {
    const types = compact
      ? [['banner-dark', 'Sombre'], ['banner-light', 'Clair'], ['overlay', "Sur l'image"]]
      : [['banner-dark', 'Bandeau sombre'], ['banner-light', 'Bandeau clair'], ['overlay', "Sur l'image"]];
    const lbl = (id, text) => `<span class="lbl" id="${ids}-${id}">${text}</span>`;
    const typeSeg = `<div class="seg full" role="radiogroup" data-field="type" aria-labelledby="${ids}-type">${types.map(([v, l]) => radio(v, l)).join('')}</div>`;
    const posSeg = `<div class="row"><div class="seg" role="radiogroup" data-field="position" aria-labelledby="${ids}-position">${radio('top', 'Haut')}${radio('bottom', 'Bas')}</div></div>`;
    const alignSeg = `<div class="row"><div class="seg icons" role="radiogroup" data-field="textAlign" aria-labelledby="${ids}-align">`
      + `<button type="button" role="radio" aria-checked="false" data-value="left" aria-label="Gauche" title="Gauche" data-icon="align_l"></button>`
      + `<button type="button" role="radio" aria-checked="false" data-value="center" aria-label="Centre" title="Centre" data-icon="align_c"></button>`
      + `<button type="button" role="radio" aria-checked="false" data-value="right" aria-label="Droite" title="Droite" data-icon="align_r"></button></div></div>`;
    const size = `<span class="num" data-field="fontSize"><input type="number" min="8" max="72" step="1" inputmode="numeric" aria-labelledby="${ids}-size"><span class="u" aria-hidden="true">px</span>`
      + `<span class="st"><button type="button" tabindex="-1" aria-label="Plus grand" data-icon="chev_up" data-size="12"></button><button type="button" tabindex="-1" aria-label="Plus petit" data-icon="chev_down" data-size="12"></button></span></span>`;
    const style = `<span class="seg icons" role="group" aria-labelledby="${ids}-style">`
      + `<button type="button" aria-pressed="false" data-field="bold" aria-label="Gras" title="Gras" data-icon="bold"></button>`
      + `<button type="button" aria-pressed="false" data-field="italic" aria-label="Italique" title="Italique" data-icon="italic"></button>`
      + `<button type="button" aria-pressed="false" data-field="underline" aria-label="Souligné" title="Souligné" data-icon="underline"></button></span>`;
    const colours = Object.entries(TimestampPreview.COLOURS)
      .map(([v, c]) => `<button type="button" role="radio" aria-checked="false" data-value="${v}" aria-label="${c.name}" title="${c.name}" style="background:${c.hex}"></button>`).join('');
    const swatches = `<div class="swatches" role="radiogroup" data-field="textColor" aria-labelledby="${ids}-colour" data-name-target="${ids}-colour-name">${colours}<span class="name" id="${ids}-colour-name" aria-hidden="true"></span></div>`;

    return lbl('type', 'Affichage') + typeSeg
      + lbl('position', 'Position') + posSeg
      + lbl('align', 'Alignement') + alignSeg
      + (compact
        ? lbl('size', 'Texte') + `<span class="sr-only" id="${ids}-style">Style</span><div class="row">${size}${style}</div>`
        : lbl('size', 'Taille') + `<div class="row">${size}</div>` + lbl('style', 'Style') + `<div class="row">${style}</div>`)
      + lbl('colour', 'Couleur') + swatches;
  }

  // Build the form into `grid` (an element with class ctl-grid).
  // onChange(options) fires on every user change.
  function mount(grid, { compact = false, id = 'ts', onChange } = {}) {
    grid.innerHTML = markup(compact, id);
    Icons.hydrate(grid);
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
    const size = Controls.stepper(grid.querySelector('[data-field="fontSize"]'), 8, 72, changed);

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
