const panelTitle =
  (typeof chrome !== 'undefined' &&
    chrome.i18n &&
    typeof chrome.i18n.getMessage === 'function' &&
    chrome.i18n.getMessage('extName')) ||
  'HTTP Interceptor';

chrome.devtools.panels.create(
  panelTitle,
  'icon/32.png',
  'devtools-panel.html',
);
