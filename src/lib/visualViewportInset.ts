/**
 * Synchronise la hauteur visible (clavier virtuel) dans --keyboard-inset.
 * 100dvh ne se réduit pas toujours quand le clavier s'ouvre ; visualViewport, si.
 */
export function applyVisualViewportInset(win: Window = window): number {
  const root = win.document?.documentElement;
  if (!root) return 0;
  const vv = win.visualViewport;
  if (!vv) {
    root.style.setProperty('--keyboard-inset', '0px');
    return 0;
  }
  const inset = Math.max(0, Math.round(win.innerHeight - vv.height - vv.offsetTop));
  root.style.setProperty('--keyboard-inset', `${inset}px`);
  return inset;
}

export function startVisualViewportSync(win: Window = window): () => void {
  const sync = () => applyVisualViewportInset(win);
  sync();
  const vv = win.visualViewport;
  win.addEventListener('resize', sync);
  vv?.addEventListener('resize', sync);
  vv?.addEventListener('scroll', sync);
  return () => {
    win.removeEventListener('resize', sync);
    vv?.removeEventListener('resize', sync);
    vv?.removeEventListener('scroll', sync);
  };
}
