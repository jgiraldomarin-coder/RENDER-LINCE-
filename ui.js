// Navegación y controles de presentación. El editor conserva el estado 3D.
const byId = id => document.getElementById(id);
const compact = window.matchMedia('(max-width: 1099px)');

function setupPanels() {
  const app = byId('app');
  const tablist = byId('tabs');
  const tabs = [...tablist.querySelectorAll('[data-tab]')];
  const library = byId('libSide');
  const inspector = byId('outSide');
  const maximize = byId('toggleStage');
  let selected = byId('tabModel');
  let previousInspector = selected;

  function focusStage(on) {
    app.classList.toggle('focus-stage', on);
    maximize.setAttribute('aria-pressed', String(on));
    maximize.title = on ? 'Mostrar paneles' : 'Ampliar visor';
    maximize.setAttribute('aria-label', maximize.title);
  }

  function selectTab(tab) {
    focusStage(false);
    const showLibrary = tab === byId('tabLib');
    app.classList.toggle('show-lib', showLibrary);
    if (!showLibrary) previousInspector = tab;
    for (const button of tabs) {
      const active = button === tab;
      button.tabIndex = active ? 0 : -1;
      button.setAttribute('aria-selected', String(active));
      const panel = byId(button.getAttribute('aria-controls'));
      if (panel !== library) panel.hidden = !active;
    }
    if (tab !== selected && !showLibrary) inspector.scrollTop = 0;
    selected = tab;
  }

  tablist.addEventListener('click', event => {
    const tab = event.target.closest('[data-tab]');
    if (tab) selectTab(tab);
  });
  tablist.addEventListener('keydown', event => {
    const visible = tabs.filter(tab => tab.getClientRects().length);
    const index = visible.indexOf(event.target);
    if (index < 0) return;
    const keys = {
      ArrowRight: (index + 1) % visible.length,
      ArrowLeft: (index + visible.length - 1) % visible.length,
      Home: 0, End: visible.length - 1,
    };
    const tab = visible[keys[event.key]];
    if (!tab) return;
    event.preventDefault();
    tab.focus();
    tab.click();
  });

  function panelButton(id, className, label) {
    const button = byId(id);
    button.addEventListener('click', () => {
      const collapsed = app.classList.toggle(className);
      button.setAttribute('aria-expanded', String(!collapsed));
      button.title = (collapsed ? 'Mostrar ' : 'Ocultar ') + label;
      button.setAttribute('aria-label', button.title);
    });
  }
  panelButton('toggleLib', 'lib-closed', 'materiales');
  panelButton('toggleOut', 'out-closed', 'propiedades');
  byId('showExport').addEventListener('click', () => {
    if (app.classList.contains('out-closed')) byId('toggleOut').click();
    byId('tabExport').click();
    inspector.scrollTop=0;
    byId('equal').focus({preventScroll:true});
  });
  maximize.addEventListener('click', () => focusStage(!app.classList.contains('focus-stage')));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && app.classList.contains('focus-stage')) focusStage(false);
  });

  function adaptPanels() {
    if (compact.matches) {
      library.setAttribute('role', 'tabpanel');
      library.setAttribute('aria-labelledby', 'tabLib');
      selectTab(byId('tabLib'));
    } else {
      library.removeAttribute('role');
      library.removeAttribute('aria-labelledby');
      selectTab(previousInspector);
    }
  }
  compact.addEventListener('change', adaptPanels);
  adaptPanels();
}

// La escena sustituye estos controles al cambiar la selección. Se conserva
// la identidad del control activo para restaurar el foco tras la actualización.
function setupChoices(id, selector, key, activeClass) {
  const box = byId(id);
  let lastFocus;
  function refresh() {
    const items = [...box.querySelectorAll(selector)];
    const restore = lastFocus && !lastFocus.isConnected && document.activeElement === document.body;
    const current = lastFocus && items.find(item => key(item) === key(lastFocus));
    const anchor = current || items.find(item => item.classList.contains(activeClass)) || items[0];
    for (const item of items) {
      item.setAttribute('aria-pressed', String(item.classList.contains(activeClass)));
      if (id === 'lib') {
        item.tabIndex = item === anchor ? 0 : -1;
        const remove = item.parentElement.querySelector('.del');
        if (remove) {
          const name = item.querySelector('.tx b')?.textContent;
          remove.setAttribute('aria-label', (remove.classList.contains('warn') ? 'Confirmar eliminación de ' : 'Eliminar ') + name);
        }
      }
    }
    if (restore) {
      const target = current?.parentElement.querySelector('.del.warn') || anchor;
      target?.focus({preventScroll:true});
    }
  }
  box.addEventListener('focusin', event => {
    const item = event.target.closest(selector) ||
      (id === 'lib' && event.target.closest('.muestra')?.querySelector('.sw'));
    if (!item) return;
    if (id === 'lib' && item !== lastFocus) {
      box.querySelector('.sw[tabindex="0"]')?.setAttribute('tabindex', '-1');
      item.tabIndex = 0;
    }
    lastFocus = item;
  });
  box.addEventListener('focusout', event => {
    if (event.relatedTarget && !box.contains(event.relatedTarget)) lastFocus = null;
    if (!event.relatedTarget) {
      const before = lastFocus;
      setTimeout(() => {
        if (lastFocus === before && !box.contains(document.activeElement)) lastFocus = null;
      }, 0);
    }
  });
  new MutationObserver(refresh).observe(box, {childList:true});
  refresh();
}

function setupLibrary() {
  const library = byId('lib');
  const layout = byId('libLayout');
  layout.addEventListener('click', event => {
    const button = event.target.closest('[data-layout]');
    if (!button) return;
    library.classList.toggle('list', button.dataset.layout === 'list');
    for (const option of layout.querySelectorAll('button')) {
      option.setAttribute('aria-pressed', String(button === option));
    }
  });
  library.addEventListener('keydown', event => {
    if (!event.target.matches('.sw')) return;
    const items = [...library.querySelectorAll('.sw')];
    const index = items.indexOf(event.target);
    const columns = getComputedStyle(library).gridTemplateColumns.split(' ').length;
    const keys = {
      ArrowLeft: index - 1, ArrowRight: index + 1,
      ArrowUp: index - columns, ArrowDown: index + columns,
      Home: 0, End: items.length - 1,
    };
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    const next = items[keys[event.key]];
    if (!next) return;
    next.focus({preventScroll:true});
    next.scrollIntoView({block:'nearest'});
  });
  byId('cats').addEventListener('click', () => { library.scrollTop = 0; });
  byId('libQ').addEventListener('input', () => { library.scrollTop = 0; });
}

function syncToggles() {
  const controls = document.querySelectorAll('#tReal,#tSpin,#tShadow,#vLay,#vPie,#bgPresets [data-col]');
  function update(button) {
    button.setAttribute('aria-pressed', String(button.classList.contains('on')));
  }
  const observer = new MutationObserver(records => records.forEach(record => update(record.target)));
  for (const button of controls) {
    update(button);
    observer.observe(button, {attributes:true, attributeFilter:['class']});
  }
}

export function initUI() {
  byId('view').append(byId('toast'));
  for (const button of document.querySelectorAll('button[data-file]')) {
    button.addEventListener('click', () => byId(button.dataset.file).click());
  }
  setupPanels();
  setupLibrary();
  setupChoices('lib', '.sw', el => el.dataset.id, 'act');
  setupChoices('cats', '[data-c]', el => el.dataset.c, 'on');
  setupChoices('pieces', '.pc', el => el.hasAttribute('data-l') ? 'layer' + el.dataset.l : 'piece' + el.dataset.i, 'sel');
  setupChoices('envs', '[data-env]', el => el.dataset.env, 'on');
  syncToggles();
}
