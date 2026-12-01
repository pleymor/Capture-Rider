// What the confirmation toast shows for each outcome of a capture.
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

  const OPEN = { id: 'open', label: 'Ouvrir', icon: 'open' };
  const FOLDER = { id: 'folder', label: 'Afficher dans le dossier', icon: 'folder' };
  const RETRY = { id: 'retry', label: 'Réessayer la copie', icon: 'copy' };

  // info: { kind: 'saved' | 'clipboard-error' | 'copied', path, filename, copied }
  function toastContent(info) {
    switch (info && info.kind) {
      case 'clipboard-error':
        return {
          error: true, role: 'alert', autoClose: false, thumbnail: null,
          title: 'Capture enregistrée, copie impossible',
          text: 'Le presse-papiers est peut-être occupé par une autre application. Le fichier est bien dans votre dossier.',
          actions: [RETRY, FOLDER],
        };
      case 'copied':
        return {
          error: false, role: 'status', autoClose: true, thumbnail: null,
          title: 'Capture copiée',
          text: 'Dans le presse-papiers, sans fichier enregistré',
          actions: [],
        };
      default:
        return {
          error: false, role: 'status', autoClose: true, thumbnail: info.path || null,
          title: 'Capture enregistrée',
          text: info.copied ? `${info.filename} · copiée dans le presse-papiers` : info.filename,
          actions: [OPEN, FOLDER],
        };
    }
  }

  return { AUTO_CLOSE_MS, toastContent };
});
