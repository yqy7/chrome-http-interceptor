import { FRAME_MSG_REPORT, FRAME_MSG_SCAN } from '@/core/frames';

/**
 * Reports this frame's URL to the background so the cookie source picker can
 * enumerate iframe origins. `allFrames: true` keeps this at zero new
 * permissions; the background only needs the existing host permissions.
 */
export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_start',
  allFrames: true,
  main() {
    let lastUrl = '';

    const report = () => {
      lastUrl = window.location.href;
      try {
        void chrome.runtime
          .sendMessage({ type: FRAME_MSG_REPORT, url: lastUrl })
          .catch(() => {
            // Service worker restarting or context invalidated.
          });
      } catch {
        // Extension context invalidated (e.g. reload during development).
      }
    };

    report();
    window.addEventListener('pageshow', report);

    // SPA route changes do not emit a navigation event, and wrapping the
    // isolated world's `history` would not see the page's own pushes. Poll the
    // URL on a light 200ms interval instead.
    window.setInterval(() => {
      if (window.location.href !== lastUrl) report();
    }, 200);

    chrome.runtime.onMessage.addListener((message: unknown) => {
      const msg = message as { type?: string } | null;
      if (msg?.type !== FRAME_MSG_SCAN) return false;
      report();
      return false;
    });
  },
});
