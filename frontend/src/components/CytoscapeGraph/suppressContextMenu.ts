/**
 * Keep the browser's own menu from opening over ours.
 *
 * Cytoscape reports a right-click on mouse up. Where the browser fires
 * `contextmenu` after that, our menu or form is already under the pointer, so
 * the event misses the canvas, which is the only place Cytoscape cancels it.
 */
export function suppressNextContextMenu(): void {
  const cancel = (e: Event) => {
    e.preventDefault();
    stop();
  };
  const stop = () => {
    clearTimeout(timer);
    window.removeEventListener('contextmenu', cancel, true);
  };
  const timer = setTimeout(stop, 500);
  window.addEventListener('contextmenu', cancel, true);
}
