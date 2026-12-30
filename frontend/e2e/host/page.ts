import type { Page } from '@playwright/test';

/** Another application's page with the whole app in a part of it (`main.tsx`), at `/site/models`. */
export const HOST_PAGE = `<!doctype html><html><head><meta name="viewport" content="width=device-width"></head><body><div id="host"></div>
<script type="module">
import RefreshRuntime from '/@react-refresh';
RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$ = () => {};
window.$RefreshSig$ = () => (type) => type;
window.__vite_plugin_react_preamble_installed__ = true;
</script>
<script type="module" src="/e2e/host/main.tsx"></script></body></html>`;

export const showInHost = (page: Page, html = HOST_PAGE) =>
  page.route(/\/site\//, (route) => route.fulfill({ contentType: 'text/html', body: html }));
