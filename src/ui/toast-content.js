// What the confirmation toast shows for each outcome of a capture.
// `tr` is the translator (I18n in the page, I18n.translator(...) in tests).
// Loaded as a classic <script> and with require() by node tests.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.ToastContent = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const AUTO_CLOSE_MS = 6000;

  // The file name keeps its own direction inside right-to-left text.
  const isolate = (s) => '⁨' + s + '⁩';

  // info: { kind: 'saved' | 'clipboard-error' | 'copied', path, filename, copied }
  function toastContent(info, tr) {
    const OPEN = { id: 'open', label: tr.t('action.open'), icon: 'open' };
    const FOLDER = { id: 'folder', label: tr.t('toast.folder'), icon: 'folder' };
    const RETRY = { id: 'retry', label: tr.t('toast.retry'), icon: 'copy' };
    switch (info && info.kind) {
      case 'clipboard-error':
        return {
          error: true, role: 'alert', autoClose: false, thumbnail: null,
          title: tr.t('toast.clipboardError'),
          text: tr.t('toast.clipboardError.text'),
          actions: [RETRY, FOLDER],
        };
      case 'copied':
        return {
          error: false, role: 'status', autoClose: true, thumbnail: null,
          title: tr.t('toast.copied'),
          text: tr.t('toast.copied.text'),
          actions: [],
        };
      default:
        return {
          error: false, role: 'status', autoClose: true, thumbnail: info.path || null,
          title: tr.t('toast.saved'),
          text: info.copied ? tr.t('toast.saved.copied', { filename: isolate(info.filename) }) : info.filename,
          actions: [OPEN, FOLDER],
        };
    }
  }

  return { AUTO_CLOSE_MS, toastContent };
});
