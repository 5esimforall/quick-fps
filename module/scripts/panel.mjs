// @ts-check
/** @typedef {import('../../types/panel.d.ts').FPSPreset} FPSPreset */
/** @typedef {import('../../types/panel.d.ts').FPSPanelOptions} FPSPanelOptions */
/** @typedef {import('../../types/panel.d.ts').FPSPanel} FPSPanel */
/** @typedef {import('../../types/panel.d.ts').MountTarget} MountTarget */
/** @typedef {import('../../types/panel.d.ts').MountTargetLike} MountTargetLike */

/** @type {readonly FPSPreset[]} */
export const PRESETS = Object.freeze([10, 20, 30, 40, 50, 60]);
const SELECTOR = '.quick-fps';

/** Uses only core.maxFPS; never changes world settings, performance mode or PIXI. */
/**
 * @param {FPSPanelOptions} options
 * @returns {FPSPanel}
 */
export function createFPSPanel({document, settings, localize, format, canApply, isMaximumMode, notifyError, logError}) {
  let pending = false;
  /** @param {string} key */
  const t = key => localize(`QUICKFPS.${key}`);
  /**
   * @param {string} key
   * @param {Record<string, unknown>} [data]
   */
  const f = (key, data) => format(`QUICKFPS.${key}`, data);

  /**
   * @param {Element} panel
   * @param {number} fps
   * @param {boolean} [preview]
   */
  function showValue(panel, fps, preview = false) {
    const unlimited = isMaximumMode() && fps === 60;
    const text = unlimited ? t(preview ? 'PreviewUnlimited' : 'Unlimited')
      : f(preview ? 'Preview' : 'Current', {fps});
    /** @type {HTMLElement} */ (panel.querySelector('.quick-fps__current')).textContent = text;
    /** @type {HTMLInputElement} */ (panel.querySelector('input[type="range"]')).setAttribute('aria-valuetext', text);
  }

  function refresh() {
    const fps = settings.get('core', 'maxFPS');
    const maximum = isMaximumMode();
    const available = canApply();
    for (const panel of document.querySelectorAll(SELECTOR)) {
      panel.setAttribute('aria-busy', String(pending));
      showValue(panel, fps);
      const hint = /** @type {HTMLElement} */ (panel.querySelector('.quick-fps__hint'));
      hint.textContent = pending ? t('Saving')
        : !available ? t('Unavailable') : maximum ? t('MaxHint') : '';
      hint.hidden = !hint.textContent;
      const slider = /** @type {HTMLInputElement} */ (panel.querySelector('input[type="range"]'));
      slider.value = String(fps);
      slider.disabled = pending || !available;
    }
  }

  /** @param {number} fps */
  async function apply(fps) {
    const preset = /** @type {FPSPreset} */ (fps);
    if (!PRESETS.includes(preset) || pending || !canApply()) { refresh(); return false; }
    if (settings.get('core', 'maxFPS') === fps) { refresh(); return true; }
    pending = true;
    refresh();
    try {
      // Foundry persists the client setting and applies its normal canvas update.
      await settings.set('core', 'maxFPS', preset);
      return true;
    } catch (error) {
      logError(error);
      notifyError(t('Error'));
      return false;
    } finally {
      pending = false;
      refresh();
    }
  }

  /** @param {MountTarget} html */
  function mount(html) {
    if (!html || typeof html !== 'object') return false;
    const root = 'querySelector' in html && typeof html.querySelector === 'function'
      ? /** @type {ParentNode} */ (html)
      : /** @type {MountTargetLike} */ (html)[0];
    const anchor = root?.querySelector('section.settings button[data-app="configure"]');
    if (!root || !anchor) return false;
    // Re-render and pop-out safe: one panel per settings application.
    for (const previous of root.querySelectorAll(SELECTOR)) previous.remove();
    const panel = document.createElement('div');
    panel.className = 'quick-fps';
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', t('Title'));
    panel.innerHTML = `<div class="quick-fps__header">
      <span class="quick-fps__title"><i class="fa-solid fa-gauge-high" aria-hidden="true"></i> <span></span></span>
      <span class="quick-fps__current" role="status" aria-live="polite"></span>
    </div><input class="quick-fps__slider" type="range" min="10" max="60" step="10">
    <div class="quick-fps__ticks" aria-hidden="true"></div><p class="quick-fps__hint" hidden></p>`;
    /** @type {HTMLElement} */ (panel.querySelector('.quick-fps__title span')).textContent = t('Title');
    const slider = /** @type {HTMLInputElement} */ (panel.querySelector('input[type="range"]'));
    slider.setAttribute('aria-label', t('Title'));
    slider.addEventListener('input', event => {
      event.stopPropagation();
      if (pending || !canApply()) { refresh(); return; }
      showValue(panel, Number(slider.value), true);
    });
    slider.addEventListener('change', event => {
      event.stopPropagation();
      void apply(Number(slider.value));
    });
    slider.addEventListener('click', event => event.stopPropagation());
    const ticks = /** @type {HTMLElement} */ (panel.querySelector('.quick-fps__ticks'));
    for (const fps of PRESETS) {
      const tick = document.createElement('span');
      tick.textContent = String(fps);
      ticks.append(tick);
    }
    anchor.after(panel);
    refresh();
    return true;
  }

  return {mount, refresh, apply};
}
