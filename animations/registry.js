/**
 * Registry of interactive post animations.
 * Lazily loads per-animation stylesheets, datasets, and ES module mount functions.
 */

const loadedStylesheets = new Map();

const ANIMATIONS = {
  'fail-and-forget': {
    css: 'animations/fail-and-forget.css',
    load: () => import('./fail-and-forget.js').then((mod) => mod.mountFailAndForget)
  },
  'when-tool-failures-help': {
    css: 'animations/when-tool-failures-help.css',
    load: () => import('./when-tool-failures-help.js').then((mod) => mod.mountWhenToolFailuresHelp)
  }
};

function ensureStylesheet(href) {
  if (!href) return Promise.resolve();
  if (loadedStylesheets.has(href)) {
    return loadedStylesheets.get(href);
  }

  const promise = new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.onload = () => resolve();
    link.onerror = () => resolve();
    document.head.appendChild(link);
  });

  loadedStylesheets.set(href, promise);
  return promise;
}

function renderSlotError(slotEl, message) {
  const errEl = document.createElement('div');
  errEl.className = 'post-interactive-error';
  errEl.textContent = message;
  slotEl.replaceChildren(errEl);
}

export async function mountInteractiveBlock(slotEl, config) {
  if (!slotEl || !config) return;
  const entry = ANIMATIONS[config.animation];
  if (!entry) {
    renderSlotError(slotEl, `Unknown interactive animation: ${config.animation || 'unspecified'}`);
    return;
  }

  try {
    const [, mountFn, data] = await Promise.all([
      ensureStylesheet(entry.css),
      entry.load(),
      config.dataUrl
        ? fetch(config.dataUrl, { cache: 'no-store' }).then((res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
          })
        : Promise.resolve(config.data)
    ]);

    mountFn(slotEl, { data, caption: config.caption || '' });
  } catch (err) {
    console.error(`Failed to mount interactive animation "${config.animation}":`, err);
    renderSlotError(slotEl, 'Failed to load interactive animation.');
  }
}
