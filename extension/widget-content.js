(async () => {
  const HOST_ID = 'taskflow-floating-widget-root';
  const PAGE_STATE = 'taskflowWidgetInitialization';
  const INSTANCE_KEY = '__taskflowWidgetInstance';
  const THEME_KEY = 'taskflowTheme';
  const APPEARANCE_KEY = 'taskflowAppearance';
  const PREFS_KEY = 'taskflowWidgetPreferences';
  const AUTH_KEY = 'taskflowAuth';
  const DEFAULT_PREFERENCES = { minimized: false, position: null, width: 292, height: 440 };
  const MIN_WIDGET_WIDTH = 280;
  const MAX_WIDGET_WIDTH = 720;
  const MIN_WIDGET_HEIGHT = 260;
  const MAX_WIDGET_HEIGHT = 800;
  const CUSTOM_COLOUR_DEFAULTS = {
    bear: { background: '#F4EDDF', surface: '#FFFAF1', accent: '#896346', primaryText: '#41362B', secondaryText: '#756452', border: '#E8DDCB' },
    flowers: { background: '#FFF0F3', surface: '#FFF8F8', accent: '#A65370', primaryText: '#503C45', secondaryText: '#795766', border: '#F0DCE2' },
    classic: { background: '#F7F5EF', surface: '#FFFEFA', accent: '#6F7666', primaryText: '#35342F', secondaryText: '#6E6D65', border: '#E8E5DC' },
    dark: { background: '#17161D', surface: '#211F29', accent: '#A58AD6', primaryText: '#F1EDF7', secondaryText: '#A39BAD', border: '#3A3545' },
  };
  const CUSTOM_STYLE_PROPERTIES = ['color-scheme', '--page', '--surface', '--surface-raised', '--ink', '--muted', '--line', '--accent', '--accent-hover', '--accent-contrast', '--soft', '--decoration'];
  function isContextInvalidated(error) {
    return Boolean(error && /extension context invalidated/i.test(error.message || ''));
  }

  const previousInstance = window[INSTANCE_KEY];
  if (previousInstance) {
    try {
      await previousInstance.ping();
      return;
    } catch (error) {
      if (!isContextInvalidated(error)) {
        console.error('TaskFlow widget health check failed:', error.message);
        return;
      }
      if (typeof previousInstance.detach === 'function') previousInstance.detach();
    }
  }

  const docState = document.documentElement.dataset;

  const staleRoot = document.getElementById(HOST_ID);
  if (staleRoot || ['initializing', 'active'].includes(docState[PAGE_STATE])) {
    if (staleRoot) staleRoot.remove();
    delete docState[PAGE_STATE];
  }

  const instance = { contextInvalidated: false, root: null, resizeHandler: null, celebrationTimer: null };
  window[INSTANCE_KEY] = instance;
  instance.ping = () => chrome.runtime.sendMessage({ type: 'TASKFLOW_WIDGET_CAN_SHOW' });
  instance.detach = () => {
    if (instance.celebrationTimer !== null) window.clearTimeout(instance.celebrationTimer);
    if (instance.resizeHandler) window.removeEventListener('resize', instance.resizeHandler);
    if (instance.root) instance.root.remove();
    delete docState[PAGE_STATE];
    if (window[INSTANCE_KEY] === instance) delete window[INSTANCE_KEY];
  };
  docState[PAGE_STATE] = 'initializing';

  function handleExtensionError(error) {
    if (!isContextInvalidated(error)) return false;
    if (instance.contextInvalidated) return true;

    instance.contextInvalidated = true;
    if (instance.celebrationTimer !== null) window.clearTimeout(instance.celebrationTimer);
    if (instance.resizeHandler) window.removeEventListener('resize', instance.resizeHandler);
    if (instance.root) instance.root.remove();
    delete docState[PAGE_STATE];
    if (window[INSTANCE_KEY] === instance) delete window[INSTANCE_KEY];
    console.warn('TaskFlow widget detached after its extension context was invalidated.');
    return true;
  }

  function sendMessage(message) {
    if (instance.contextInvalidated) {
      return Promise.reject(new Error('TaskFlow widget extension context is no longer available.'));
    }
    try {
      return chrome.runtime.sendMessage(message).catch((error) => {
        handleExtensionError(error);
        throw error;
      });
    } catch (error) {
      handleExtensionError(error);
      throw error;
    }
  }

  function applyAppearance(shell, value) {
    const selected = value || {};
    const fontAliases = { system: 'modern', serif: 'elegant' };
    const fontFamily = fontAliases[selected.fontFamily] || selected.fontFamily;
    shell.dataset.font = ['modern', 'rounded', 'elegant', 'handwritten', 'minimal', 'playful'].includes(fontFamily)
      ? fontFamily
      : 'modern';
    shell.dataset.palette = ['theme', 'lavender', 'ocean', 'sage', 'rose', 'custom'].includes(selected.palette)
      ? selected.palette
      : 'theme';
    if (selected.palette === 'custom') {
      const defaults = CUSTOM_COLOUR_DEFAULTS[shell.dataset.theme] || CUSTOM_COLOUR_DEFAULTS.bear;
      const colours = { ...defaults };
      Object.keys(defaults).forEach((key) => {
        if (typeof selected.customColors?.[key] === 'string' && /^#[\da-f]{6}$/i.test(selected.customColors[key])) {
          colours[key] = selected.customColors[key].toUpperCase();
        }
      });
      const channels = colours.accent.slice(1).match(/.{2}/g).map((part) => parseInt(part, 16) / 255);
      const linear = (channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
      const luminance = 0.2126 * linear(channels[0]) + 0.7152 * linear(channels[1]) + 0.0722 * linear(channels[2]);
      const backgroundChannels = colours.background.slice(1).match(/.{2}/g).map((part) => parseInt(part, 16) / 255);
      const backgroundLuminance = 0.2126 * linear(backgroundChannels[0]) + 0.7152 * linear(backgroundChannels[1]) + 0.0722 * linear(backgroundChannels[2]);
      const accentContrast = 1.05 / (luminance + 0.05) >= (luminance + 0.05) / 0.05 ? '#FFFFFF' : '#000000';
      shell.style.setProperty('color-scheme', backgroundLuminance > 0.4 ? 'light' : 'dark');
      shell.style.setProperty('--page', colours.background);
      shell.style.setProperty('--surface', colours.surface);
      shell.style.setProperty('--surface-raised', colours.surface);
      shell.style.setProperty('--ink', colours.primaryText);
      shell.style.setProperty('--muted', colours.secondaryText);
      shell.style.setProperty('--line', colours.border);
      shell.style.setProperty('--accent', colours.accent);
      shell.style.setProperty('--accent-hover', `color-mix(in srgb, ${colours.accent} 82%, ${colours.primaryText})`);
      shell.style.setProperty('--accent-contrast', accentContrast);
      shell.style.setProperty('--soft', `color-mix(in srgb, ${colours.accent} 13%, ${colours.background})`);
      shell.style.setProperty('--decoration', colours.accent);
    } else {
      CUSTOM_STYLE_PROPERTIES.forEach((property) => shell.style.removeProperty(property));
    }
  }

  function storageGet(keys) {
    return new Promise((resolve, reject) => {
      if (instance.contextInvalidated) {
        reject(new Error('TaskFlow widget extension context is no longer available.'));
        return;
      }
      try {
        chrome.storage.local.get(keys, (saved) => {
          try {
            if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
            else resolve(saved);
          } catch (error) {
            handleExtensionError(error);
            reject(error);
          }
        });
      } catch (error) {
        handleExtensionError(error);
        reject(error);
      }
    });
  }

  async function start() {
    try {
      const permission = await sendMessage({ type: 'TASKFLOW_WIDGET_CAN_SHOW' });
      if (!permission || !permission.show) {
        docState[PAGE_STATE] = 'dismissed';
        if (window[INSTANCE_KEY] === instance) delete window[INSTANCE_KEY];
        return;
      }

      const saved = await storageGet([THEME_KEY, APPEARANCE_KEY, PREFS_KEY]);
      const preferences = { ...DEFAULT_PREFERENCES, ...(saved[PREFS_KEY] || {}) };
      docState[PAGE_STATE] = 'active';
      mount(saved[THEME_KEY], saved[APPEARANCE_KEY], preferences);
    } catch (error) {
      if (!handleExtensionError(error)) {
        docState[PAGE_STATE] = 'dismissed';
        if (window[INSTANCE_KEY] === instance) delete window[INSTANCE_KEY];
        console.error('TaskFlow widget could not start:', error.message);
      }
    }
  }

  function mount(theme, appearance, initialPreferences) {
    const root = document.createElement('div');
    root.id = HOST_ID;
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', 'TaskFlow floating task widget');
    const shadow = root.attachShadow({ mode: 'open' });
    const widgetStyles = new CSSStyleSheet();
    widgetStyles.replaceSync(`
      :host { all:initial; position:fixed; z-index:2147483647; display:block; }
      .shell { position:relative; box-sizing:border-box; color-scheme:light; --page:#f4eddf; --surface:#fffaf1; --ink:#41362b; --muted:#756452; --line:#e8ddcb; --accent:#896346; --accent-hover:#725037; --accent-contrast:#fffaf4; --soft:#eee2d1; --decoration:#b98d5d; --danger:#a64e4e; --taskflow-font:system-ui,-apple-system,"Segoe UI",sans-serif; width:var(--widget-width,292px); height:var(--widget-height,440px); color:var(--ink); font:13px/1.4 var(--taskflow-font); }
      .shell[data-theme="flowers"] { --page:#fff0f3; --surface:#fff8f8; --ink:#503c45; --muted:#795766; --line:#f0dce2; --accent:#a65370; --accent-hover:#894159; --accent-contrast:#fff9fa; --soft:#f8e3e9; --decoration:#cc8e9f; --danger:#a64e60; }
      .shell[data-theme="classic"] { --page:#f7f5ef; --surface:#fffefa; --ink:#35342f; --muted:#6e6d65; --line:#e8e5dc; --accent:#6f7666; --accent-hover:#555d4e; --accent-contrast:#fff; --soft:#eeeee7; --decoration:#9c9b82; --danger:#a64e4e; }
      .shell[data-theme="dark"] { color-scheme:dark; --page:#17161d; --surface:#211f29; --ink:#f1edf7; --muted:#a39bad; --line:#3a3545; --accent:#a58ad6; --accent-hover:#b69be5; --accent-contrast:#20192d; --soft:#373044; --decoration:#c1a8ec; --danger:#ef9099; }
      .shell[data-font="rounded"] { --taskflow-font:"Arial Rounded MT Bold","Trebuchet MS",sans-serif; }
      .shell[data-font="elegant"] { --taskflow-font:Georgia,"Times New Roman",serif; }
      .shell[data-font="handwritten"] { --taskflow-font:"Segoe Print","Bradley Hand",cursive; }
      .shell[data-font="minimal"] { --taskflow-font:Arial,"Helvetica Neue",sans-serif; }
      .shell[data-font="playful"] { --taskflow-font:"Comic Sans MS","Chalkboard SE",cursive; }
      .shell[data-palette="lavender"] { --page:#f3eff9; --surface:#fbf9ff; --ink:#30283c; --muted:#625774; --line:#e5def0; --accent:#7250a0; --accent-hover:#5d3e87; --accent-contrast:#fff; --soft:#eee7f7; --decoration:#9a7ccc; --danger:#a54865; }
      .shell[data-palette="ocean"] { --page:#edf5f7; --surface:#f8fbfc; --ink:#26373d; --muted:#506b73; --line:#d9e7ea; --accent:#2e7085; --accent-hover:#23596c; --accent-contrast:#fff; --soft:#e1f1f5; --decoration:#69a8b7; --danger:#a54857; }
      .shell[data-palette="sage"] { --page:#eff4ef; --surface:#f9fbf8; --ink:#2d3b31; --muted:#556a58; --line:#dce8dd; --accent:#597a61; --accent-hover:#435e49; --accent-contrast:#fff; --soft:#e6efe7; --decoration:#8da78f; --danger:#a54857; }
      .shell[data-palette="rose"] { --page:#fbf0f3; --surface:#fff9fa; --ink:#443039; --muted:#705a65; --line:#efdee4; --accent:#a44f6b; --accent-hover:#853d56; --accent-contrast:#fff; --soft:#f8e6ed; --decoration:#c98099; --danger:#a54857; }
      .shell[data-theme="dark"][data-palette="lavender"] { --page:#17141f; --surface:#211c2b; --ink:#f4efff; --muted:#b5aac9; --line:#413752; --accent:#b99be8; --accent-hover:#cfb8f5; --accent-contrast:#21172e; --soft:#3a2f4d; --decoration:#c9abef; --danger:#ff9fac; }
      .shell[data-theme="dark"][data-palette="ocean"] { --page:#121b20; --surface:#1a272d; --ink:#eaf5f7; --muted:#a5bbc1; --line:#344a52; --accent:#75b8c8; --accent-hover:#91c9d6; --accent-contrast:#122128; --soft:#263f47; --decoration:#8ccbd6; --danger:#ff9ba4; }
      .shell[data-theme="dark"][data-palette="sage"] { --page:#151c17; --surface:#1d2820; --ink:#eef5ef; --muted:#aab9ac; --line:#3a4b3d; --accent:#8fbd96; --accent-hover:#a7cdaa; --accent-contrast:#17241a; --soft:#2c4030; --decoration:#a5c9a7; --danger:#ff9ba4; }
      .shell[data-theme="dark"][data-palette="rose"] { --page:#20151b; --surface:#2b1d25; --ink:#fff0f4; --muted:#c4a6b0; --line:#4b3440; --accent:#db91ab; --accent-hover:#efabc0; --accent-contrast:#2b1821; --soft:#482d39; --decoration:#e4a4b9; --danger:#ff9ba4; }
      [hidden] { display:none !important; }
      .panel { position:relative; box-sizing:border-box; isolation:isolate; display:flex; width:100%; height:100%; flex-direction:column; overflow:hidden; border:1px solid var(--line); border-radius:15px; background:var(--surface); color:var(--ink); box-shadow:0 12px 35px #0003; }
      .panel { transition:opacity .16s ease,transform .16s ease,visibility .16s; }
      .bar { display:flex; align-items:center; justify-content:space-between; gap:9px; padding:10px 11px; background:var(--soft); }
      .drag-handle { display:flex; min-width:0; flex:1; align-items:center; gap:8px; padding:3px 1px; border:0; background:transparent; color:var(--ink); cursor:grab; user-select:none; touch-action:none; text-align:left; font:inherit; font-weight:700; }
      .drag-handle:active { cursor:grabbing; }
      .grip { color:var(--muted); font-size:17px; letter-spacing:-4px; transform:rotate(90deg); }
      .mark { display:grid; flex:0 0 23px; width:23px; height:23px; place-items:center; border-radius:8px; background:var(--accent); color:var(--accent-contrast); }
      .brand-name { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .controls { display:flex; flex:0 0 auto; gap:4px; }
      .launcher-row { display:flex; align-items:center; gap:7px; }
      button, input { font:inherit; }
      button { cursor:pointer; }
      .control, .launcher { display:grid; place-items:center; border:1px solid transparent; background:transparent; color:var(--ink); }
      .control { width:27px; height:27px; border-radius:8px; font-size:17px; }
      .minimized-close { width:30px; height:30px; border:1px solid var(--line); border-radius:50%; background:var(--surface); color:var(--ink); box-shadow:0 5px 16px #0002; font-size:18px; }
      .minimized-close:hover { border-color:var(--accent); background:var(--soft); }
      .control:hover { border-color:var(--line); background:var(--surface); }
      .control:focus-visible, .launcher:focus-visible, .drag-handle:focus-visible { outline:3px solid color-mix(in srgb,var(--accent) 45%,transparent); outline-offset:2px; }
      button:focus-visible, input:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
      .resize-handle { position:absolute; z-index:8; display:grid; box-sizing:border-box; place-items:center; padding:0; border:0; background:color-mix(in srgb,var(--accent) 45%,var(--surface)); color:var(--accent-contrast); opacity:.72; touch-action:none; }
      .resize-handle:hover, .resize-handle:focus-visible { opacity:1; }
      .resize-n, .resize-s { left:18px; right:18px; height:10px; border-radius:99px; cursor:ns-resize; }
      .resize-n { top:-5px; }
      .resize-s { bottom:-5px; }
      .resize-e, .resize-w { top:18px; bottom:18px; width:10px; border-radius:99px; cursor:ew-resize; }
      .resize-e { right:-5px; }
      .resize-w { left:-5px; }
      .resize-ne, .resize-nw, .resize-se, .resize-sw { width:16px; height:16px; border-radius:5px; }
      .resize-ne { top:-6px; right:-6px; cursor:nesw-resize; }
      .resize-nw { top:-6px; left:-6px; cursor:nwse-resize; }
      .resize-se { right:-7px; bottom:-7px; width:20px; height:20px; border:1px solid var(--surface); background:var(--accent); box-shadow:0 2px 7px #0004; cursor:nwse-resize; font-size:13px; font-weight:800; }
      .resize-sw { bottom:-6px; left:-6px; cursor:nesw-resize; }
      .content { box-sizing:border-box; min-height:0; display:flex; flex:1; flex-direction:column; overflow:hidden; padding:11px; }
      .task-area { display:flex; min-height:0; flex:1; flex-direction:column; }
      .loading { display:flex; align-items:center; gap:8px; padding:8px 0; color:var(--muted); font-size:11px; }
      .spinner { width:13px; height:13px; border:2px solid var(--line); border-top-color:var(--accent); border-radius:50%; animation:spin .7s linear infinite; }
      @keyframes spin { to { transform:rotate(360deg); } }
      .error, .empty, .auth-message, .status { margin:0 0 9px; color:var(--muted); font-size:11px; line-height:1.5; }
      .error { color:var(--danger); }
      .auth-panel { padding:9px; border:1px solid var(--line); border-radius:10px; background:var(--page); }
      .auth-panel p { margin:0 0 9px; color:var(--muted); font-size:11px; }
      .login-button, .add-button { border:0; border-radius:8px; padding:8px 10px; background:var(--accent); color:var(--accent-contrast); font-weight:700; }
      .login-button:hover, .add-button:hover { background:var(--accent-hover); }
      .task-toolbar { display:flex; flex:0 0 auto; align-items:center; gap:6px; margin-bottom:8px; }
      .task-tabs { display:flex; min-width:0; flex:1; gap:3px; padding:3px; border-radius:9px; background:var(--soft); }
      .task-tab { display:flex; min-width:0; flex:1; align-items:center; justify-content:center; gap:4px; padding:6px 5px; border:1px solid transparent; border-radius:7px; background:transparent; color:var(--muted); font-size:9px; font-weight:700; white-space:nowrap; }
      .task-tab[aria-pressed="true"] { border-color:var(--line); background:var(--surface); color:var(--ink); }
      .task-tab-count { min-width:16px; padding:1px 4px; border-radius:99px; background:color-mix(in srgb,var(--accent) 12%,transparent); color:var(--accent); font-size:8px; text-align:center; }
      .list { display:grid; min-width:0; min-height:0; flex:1; align-content:start; grid-auto-rows:max-content; gap:6px; overflow:auto; overscroll-behavior:contain; scrollbar-color:var(--decoration) var(--soft); }
      .task { display:flex; align-items:center; gap:7px; padding:7px; border:1px solid var(--line); border-radius:9px; }
      .task-copy { min-width:0; flex:1; }
      .task-title { display:block; overflow-wrap:anywhere; color:var(--ink); font-size:11px; }
      .task-description { display:block; margin-top:3px; color:var(--muted); font-size:10px; line-height:1.4; overflow-wrap:anywhere; }
      .task-status { display:block; margin-top:2px; color:var(--muted); font-size:9px; }
      .task-meta { display:flex; flex-wrap:wrap; gap:4px; margin-top:5px; }
      .task-tag { max-width:100%; overflow-wrap:anywhere; padding:2px 5px; border-radius:99px; background:var(--soft); color:var(--muted); font-size:8px; }
      .task.done .task-title { color:var(--muted); text-decoration:line-through; }
      .task-check { position:absolute; width:1px; height:1px; opacity:0; }
      .check-visual { display:grid; flex:0 0 23px; width:23px; height:23px; place-items:center; color:var(--muted); pointer-events:none; transition:color .14s ease; }
      .check-visual::after { content:""; opacity:.3; transform:scale(.9); transition:opacity .14s ease,transform .14s ease; }
      .task-check:checked + .check-visual { color:var(--accent); }
      .task-check:checked + .check-visual::after { opacity:1; transform:scale(1); }
      .task-check:focus-visible + .check-visual { outline:3px solid color-mix(in srgb,var(--accent) 45%,transparent); outline-offset:2px; }
      .shell[data-theme="bear"] .check-visual::after { content:"🐾"; font-size:16px; }
      .shell[data-theme="flowers"] .check-visual::after { content:"✿"; font-size:17px; }
      .shell[data-theme="classic"] .check-visual::after { content:"✓"; font-size:20px; font-weight:600; }
      .shell[data-theme="dark"] .check-visual::after { content:"★"; font-size:17px; }
      .celebration-particles { position:absolute; z-index:5; inset:0; overflow:hidden; pointer-events:none; }
      .celebration-particle { position:absolute; top:-20px; left:var(--particle-x); color:var(--decoration); font-size:16px; line-height:1; opacity:0; text-shadow:0 2px 7px color-mix(in srgb,var(--decoration) 40%,transparent); animation:widget-celebration-fall var(--particle-duration) linear var(--particle-delay) both; }
      .celebration-particles[data-theme="classic"] .celebration-particle { color:#c4a64b; }
      .celebration-particles[data-theme="dark"] .celebration-particle { color:#c4a4ff; text-shadow:0 0 9px #9f73e8; }
      .celebration-particles[data-theme="dark"] .is-shooting-star::after { position:absolute; top:45%; right:70%; width:32px; height:2px; background:linear-gradient(90deg,transparent,currentColor); content:""; opacity:.75; transform:rotate(-35deg); }
      @keyframes widget-celebration-fall { 0% { opacity:0; transform:translate3d(0,-12px,0) rotate(0deg); } 12% { opacity:.9; } 100% { opacity:0; transform:translate3d(var(--particle-drift),var(--particle-fall),0) rotate(260deg); } }
      .delete { display:grid; flex:0 0 24px; width:24px; height:24px; place-items:center; border:0; border-radius:7px; background:transparent; color:var(--muted); font-size:18px; }
      .delete:hover { background:var(--line); color:var(--danger); }
      .add { display:flex; gap:6px; margin-top:9px; }
      .add input { min-width:0; flex:1; padding:8px 9px; border:1px solid var(--line); border-radius:8px; background:var(--page); color:var(--ink); outline-color:var(--accent); }
      .add-button { padding:0 11px; font-size:18px; }
      .status { min-height:14px; margin:7px 0 0; }
      .launcher { display:none; width:48px; height:48px; border:1px solid var(--line); border-radius:50%; background:var(--surface); box-shadow:0 8px 25px #0003; cursor:grab; touch-action:none; font-size:21px; }
      .launcher:active { cursor:grabbing; }
      .shell.minimized .panel { position:absolute; right:0; bottom:0; width:292px; visibility:hidden; opacity:0; transform:translateY(4px) scale(.98); pointer-events:none; }
      .launcher-mark { display:grid; width:31px; height:31px; place-items:center; border-radius:11px 11px 11px 4px; background:var(--accent); color:var(--accent-contrast); }
      .shell.minimized { display:flex; width:max-content; height:auto; align-items:center; gap:7px; }
      .shell.minimized .launcher { display:grid; }
      .shell.minimized .launcher { animation:widget-launcher-in .16s ease both; }
      .shell.minimized .resize-handle { display:none; }
      @keyframes widget-launcher-in { from { opacity:0; transform:scale(.9); } to { opacity:1; transform:scale(1); } }
      .shell[data-theme="flowers"] .launcher-mark { border-radius:50% 50% 5px 50%; }
      .shell[data-theme="classic"] .launcher-mark { border-radius:50%; }
      .shell[data-theme="dark"] .launcher-mark { box-shadow:0 0 14px color-mix(in srgb,var(--accent) 50%,transparent); }
      .shell[data-theme="bear"].celebrating .brand-name::after { content:" ✦ ✧ ♡"; color:var(--accent); }
      .shell[data-theme="flowers"].celebrating .brand-name::after { content:" ✿ ❀ ✾"; color:var(--accent); animation:petals 1s ease-in-out 2; }
      .shell[data-theme="classic"].celebrating .mark::after { content:"✓"; position:absolute; color:#fff; }
      .shell[data-theme="dark"].celebrating .brand-name::after { content:" ✦ ✧ ★"; color:#d3b9ff; text-shadow:0 0 12px #ae83ff; animation:stars 1s ease-in-out 2; }
      @keyframes petals { 50% { transform:translateY(8px) rotate(12deg); } }
      @keyframes stars { 50% { transform:scale(1.25); } }
      @media (prefers-reduced-motion:reduce) { .spinner,.shell.celebrating *,.celebration-particle,.launcher { animation:none !important; } .panel,.launcher,.check-visual,.check-visual::after { transition:none !important; } .list { scroll-behavior:auto; } .celebration-particles { display:none !important; } .check-visual,.check-visual::after { transform:none !important; } }
    `);
    shadow.adoptedStyleSheets = [widgetStyles];
    shadow.innerHTML = `
      <section class="shell" data-theme="bear">
        <div class="panel">
          <header class="bar">
            <button class="drag-handle" type="button" aria-label="Drag TaskFlow widget" title="Drag to move">
              <span class="grip" aria-hidden="true">⠿</span>
              <span class="mark" aria-hidden="true">✦</span>
              <span class="brand-name">TaskFlow · tasks</span>
            </button>
            <div class="controls">
              <button class="control maximize" type="button" aria-label="Open full TaskFlow dashboard" title="Open dashboard">↗</button>
              <button class="control minimize" type="button" aria-label="Minimize widget" title="Minimize">−</button>
              <button class="control close" type="button" aria-label="Close widget" title="Close">×</button>
            </div>
          </header>
          <div class="content">
            <div class="loading" role="status"><span class="spinner" aria-hidden="true"></span> Loading your tasks...</div>
            <p class="error" role="alert" hidden></p>
            <section class="auth-panel" hidden>
              <p class="auth-message">Sign in to TaskFlow to view and manage your tasks.</p>
              <button class="login-button" type="button">Open TaskFlow login</button>
            </section>
            <section class="task-area" hidden>
              <div class="task-toolbar">
                <div class="task-tabs" role="group" aria-label="Task status">
                  <button class="task-tab" type="button" data-task-tab="todo" aria-pressed="true">To Do <span class="task-tab-count todo-count">0</span></button>
                  <button class="task-tab" type="button" data-task-tab="completed" aria-pressed="false">Completed <span class="task-tab-count completed-count">0</span></button>
                </div>
              </div>
              <p class="empty" hidden>No tasks yet. Add one whenever you are ready.</p>
              <div class="list" aria-label="Task list"></div>
              <form class="add">
                <label class="sr-only" for="quick-task">New task</label>
                <input id="quick-task" maxlength="100" placeholder="Add a quick task" required>
                <button class="add-button" type="submit" aria-label="Add task">+</button>
              </form>
            </section>
            <p class="status" role="status" aria-live="polite"></p>
          </div>
        </div>
        <button class="resize-handle resize-n" data-resize="n" type="button" aria-label="Resize widget from top edge"></button>
        <button class="resize-handle resize-e" data-resize="e" type="button" aria-label="Resize widget from right edge"></button>
        <button class="resize-handle resize-s" data-resize="s" type="button" aria-label="Resize widget from bottom edge"></button>
        <button class="resize-handle resize-w" data-resize="w" type="button" aria-label="Resize widget from left edge"></button>
        <button class="resize-handle resize-ne" data-resize="ne" type="button" aria-label="Resize widget from top-right corner"></button>
        <button class="resize-handle resize-nw" data-resize="nw" type="button" aria-label="Resize widget from top-left corner"></button>
        <button class="resize-handle resize-se" data-resize="se" type="button" aria-label="Resize widget from bottom-right corner">↘</button>
        <button class="resize-handle resize-sw" data-resize="sw" type="button" aria-label="Resize widget from bottom-left corner"></button>
        <button class="launcher" type="button" aria-label="Expand TaskFlow widget" title="Expand">
          <span class="launcher-mark" aria-hidden="true">✦</span>
        </button>
        <button class="minimized-close" type="button" aria-label="Close TaskFlow widget" title="Close widget">×</button>
      </section>
    `;

    const shell = shadow.querySelector('.shell');
    const panel = shadow.querySelector('.panel');
    const dragHandle = shadow.querySelector('.drag-handle');
    const maximizeButton = shadow.querySelector('.maximize');
    const minimizeButton = shadow.querySelector('.minimize');
    const closeButton = shadow.querySelector('.close');
    const minimizedCloseButton = shadow.querySelector('.minimized-close');
    const launcher = shadow.querySelector('.launcher');
    const loading = shadow.querySelector('.loading');
    const error = shadow.querySelector('.error');
    const authPanel = shadow.querySelector('.auth-panel');
    const taskArea = shadow.querySelector('.task-area');
    const empty = shadow.querySelector('.empty');
    const list = shadow.querySelector('.list');
    const todoTabButton = shadow.querySelector('[data-task-tab="todo"]');
    const completedTabButton = shadow.querySelector('[data-task-tab="completed"]');
    const todoCount = shadow.querySelector('.todo-count');
    const completedCount = shadow.querySelector('.completed-count');
    const resizeHandles = [...shadow.querySelectorAll('.resize-handle')];
    const form = shadow.querySelector('.add');
    const input = shadow.querySelector('#quick-task');
    const status = shadow.querySelector('.status');
    let preferences = { ...DEFAULT_PREFERENCES, ...(initialPreferences || {}) };
    let isDragging = false;
    let isResizing = false;
    let taskLoadSequence = 0;
    let taskLoadPromise = null;
    let taskRefreshPending = false;
    let hasLoadedTasks = false;
    let currentTasks = [];
    let renderedTaskSignature = null;
    let renderedTaskTab = null;
    let activeTaskTab = 'todo';
    const tabScrollPositions = { todo: 0, completed: 0 };
    let addingTask = false;
    let celebrationTimer = null;
    instance.root = root;

    function setError(text) {
      error.textContent = text || '';
      error.hidden = !text;
    }

    function showCelebration() {
      if (celebrationTimer !== null) window.clearTimeout(celebrationTimer);
      panel.querySelectorAll('.celebration-particles').forEach((layer) => layer.remove());
      shell.classList.add('celebrating');
      status.textContent = 'All tasks complete. Well done!';

      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const layer = document.createElement('div');
        layer.className = 'celebration-particles';
        layer.dataset.theme = shell.dataset.theme;
        layer.setAttribute('aria-hidden', 'true');
        const symbols = {
          bear: ['🐾', '✦', '✧', '⋆', '♡', '🐾', '✦', '✧', '•', '⋆', '✦', '♡'],
          flowers: ['✿', '❀', '❁', '✾', '🌸', '✿', '❀', '🌼', '✾', '✿', '🌷', '❀'],
          classic: ['✦', '•', '✧', '⋆', '✶', '•', '✦', '✧', '•', '✶', '⋆', '✦'],
          dark: ['✦', '✧', '★', '⋆', '✴', '✦', '⋆', '★', '✧', '✦', '✶', '⋆'],
        }[shell.dataset.theme] || [];
        symbols.forEach((symbol, index) => {
          const particle = document.createElement('span');
          particle.className = `celebration-particle${shell.dataset.theme === 'dark' && index % 4 === 0 ? ' is-shooting-star' : ''}`;
          particle.textContent = symbol;
          particle.style.setProperty('--particle-x', `${(index * 37 + 7) % 96}%`);
          particle.style.setProperty('--particle-drift', `${(index % 2 ? 1 : -1) * (12 + index % 4 * 8)}px`);
          particle.style.setProperty('--particle-delay', `${index % 5 * 0.06}s`);
          particle.style.setProperty('--particle-duration', `${2.1 + index % 4 * 0.14}s`);
          layer.append(particle);
        });
        layer.style.setProperty('--particle-fall', `${Math.ceil(shell.getBoundingClientRect().height + 40)}px`);
        shell.append(layer);
      }

      celebrationTimer = window.setTimeout(() => {
        panel.querySelectorAll('.celebration-particles').forEach((layer) => layer.remove());
        shell.classList.remove('celebrating');
        status.textContent = '';
        celebrationTimer = null;
        instance.celebrationTimer = null;
      }, 3000);
      instance.celebrationTimer = celebrationTimer;
    }

    function clampPosition(position) {
      const rect = root.getBoundingClientRect();
      const maxLeft = Math.max(0, window.innerWidth - rect.width);
      const maxTop = Math.max(0, window.innerHeight - rect.height);
      const left = Number.isFinite(position && position.left) ? position.left : maxLeft - 16;
      const top = Number.isFinite(position && position.top) ? position.top : maxTop - 16;
      return {
        left: Math.max(0, Math.min(maxLeft, left)),
        top: Math.max(0, Math.min(maxTop, top)),
      };
    }

    function applyPosition(position) {
      const bounded = clampPosition(position);
      root.style.left = `${bounded.left}px`;
      root.style.top = `${bounded.top}px`;
      return bounded;
    }

    function applyWidgetDimensions(width, height) {
      const maxWidth = Math.max(1, Math.min(MAX_WIDGET_WIDTH, window.innerWidth));
      const maxHeight = Math.max(1, Math.min(MAX_WIDGET_HEIGHT, window.innerHeight));
      const requestedWidth = Number.isFinite(width) ? width : DEFAULT_PREFERENCES.width;
      const requestedHeight = Number.isFinite(height) ? height : DEFAULT_PREFERENCES.height;
      const bounded = {
        width: Math.round(Math.min(maxWidth, Math.max(Math.min(MIN_WIDGET_WIDTH, maxWidth), requestedWidth))),
        height: Math.round(Math.min(maxHeight, Math.max(Math.min(MIN_WIDGET_HEIGHT, maxHeight), requestedHeight))),
      };
      shell.style.setProperty('--widget-width', `${bounded.width}px`);
      shell.style.setProperty('--widget-height', `${bounded.height}px`);
      return bounded;
    }

    async function savePreferences(patch) {
      const result = await sendMessage({ type: 'TASKFLOW_WIDGET_UPDATE_PREFERENCES', patch });
      if (!result || !result.ok) {
        throw new Error(result && result.error ? result.error : 'Could not save widget preferences.');
      }
      preferences = { ...DEFAULT_PREFERENCES, ...(result.preferences || {}) };
    }

    function setMinimized(minimized) {
      shell.classList.toggle('minimized', minimized);
      minimizeButton.setAttribute('aria-label', minimized ? 'Expand widget' : 'Minimize widget');
      minimizeButton.title = minimized ? 'Expand' : 'Minimize';
      minimizeButton.textContent = minimized ? '+' : '−';
      minimizedCloseButton.hidden = !minimized;
    }

    function clampAndPersistPosition() {
      requestAnimationFrame(() => {
        if (!root.isConnected) return;
        const previous = preferences.position;
        const bounded = applyPosition(previous);
        if (previous && (bounded.left !== previous.left || bounded.top !== previous.top)) {
          preferences.position = bounded;
          void savePreferences({ position: bounded }).catch((error) => {
            console.warn('Could not clamp widget position:', error.message);
          });
        }
      });
    }

    function formatDueDate(value) {
      if (typeof value === 'string') {
        const parts = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
        if (parts) {
          return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
            .format(new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3])));
        }
      }
      const date = new Date(value);
      return Number.isNaN(date.getTime())
        ? ''
        : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date);
    }

    function displayLogin() {
      taskLoadSequence += 1;
      taskRefreshPending = false;
      loading.hidden = true;
      taskArea.hidden = true;
      authPanel.hidden = false;
      hasLoadedTasks = false;
      currentTasks = [];
      renderedTaskSignature = null;
      list.replaceChildren();
      setError('');
      status.textContent = '';
    }

    function displayTaskError(message) {
      loading.hidden = true;
      authPanel.hidden = true;
      taskArea.hidden = !hasLoadedTasks;
      setError(message);
      status.textContent = '';
    }

    function taskSignature(tasks) {
      return JSON.stringify(tasks.map((task) => ({
        id: task._id,
        title: task.title,
        description: task.description || '',
        status: task.status,
        dueDate: task.dueDate || null,
        tags: task.tags || [],
      })));
    }

    function selectTaskTab(tab) {
      if ((tab !== 'todo' && tab !== 'completed') || tab === activeTaskTab) return;
      tabScrollPositions[activeTaskTab] = list.scrollTop;
      activeTaskTab = tab;
      renderTasks(currentTasks);
    }

    function renderTasks(tasks) {
      const signature = taskSignature(tasks);
      currentTasks = tasks;
      const todoTasks = tasks.filter((task) => task.status !== 'done');
      const completedTasks = tasks.filter((task) => task.status === 'done');
      const visibleTasks = activeTaskTab === 'completed' ? completedTasks : todoTasks;
      todoCount.textContent = String(todoTasks.length);
      completedCount.textContent = String(completedTasks.length);
      todoTabButton.setAttribute('aria-pressed', String(activeTaskTab === 'todo'));
      completedTabButton.setAttribute('aria-pressed', String(activeTaskTab === 'completed'));
      empty.textContent = activeTaskTab === 'completed'
        ? 'Completed tasks will appear here.'
        : (tasks.length ? 'You’re all caught up. Switch to Completed to review finished tasks.' : 'No tasks yet. Add one whenever you are ready.');
      if (signature !== renderedTaskSignature || activeTaskTab !== renderedTaskTab) {
        list.replaceChildren();
        visibleTasks.forEach((task) => {
        const row = document.createElement('div');
        row.className = `task${task.status === 'done' ? ' done' : ''}`;
        const checkLabel = document.createElement('label');
        checkLabel.setAttribute('aria-label', `${task.status === 'done' ? 'Mark incomplete' : 'Mark complete'}: ${task.title}`);
        const checkbox = document.createElement('input');
        checkbox.className = 'task-check';
        checkbox.type = 'checkbox';
        checkbox.checked = task.status === 'done';
        checkbox.setAttribute('aria-label', `${task.status === 'done' ? 'Mark incomplete' : 'Mark complete'}: ${task.title}`);
        const visual = document.createElement('span');
        visual.className = 'check-visual';
        visual.setAttribute('aria-hidden', 'true');
        checkLabel.append(checkbox, visual);

        const copy = document.createElement('span');
        copy.className = 'task-copy';
        const title = document.createElement('span');
        title.className = 'task-title';
        title.textContent = task.title;
        if (task.description) {
          const description = document.createElement('span');
          description.className = 'task-description';
          description.textContent = task.description;
          copy.append(title, description);
        } else {
          copy.append(title);
        }
        const taskStatus = document.createElement('small');
        taskStatus.className = 'task-status';
        taskStatus.textContent = task.status === 'done' ? 'Completed' : (task.status === 'in-progress' ? 'In progress' : 'To do');
        copy.append(taskStatus);
        const meta = document.createElement('span');
        meta.className = 'task-meta';
        if (task.dueDate) {
          const formatted = formatDueDate(task.dueDate);
          if (formatted) {
            const due = document.createElement('small');
            due.className = 'task-tag';
            due.textContent = `Due ${formatted}`;
            meta.append(due);
          }
        }
        (task.tags || []).forEach((tag) => {
          const tagNode = document.createElement('small');
          tagNode.className = 'task-tag';
          tagNode.textContent = tag;
          meta.append(tagNode);
        });
        if (meta.childElementCount > 0) copy.append(meta);

        const remove = document.createElement('button');
        remove.className = 'delete';
        remove.type = 'button';
        remove.textContent = '×';
        remove.title = 'Delete task';
        remove.setAttribute('aria-label', `Delete ${task.title}`);
        row.append(checkLabel, copy, remove);

        checkbox.addEventListener('change', async () => {
          checkbox.disabled = true;
          setError('');
          try {
            const result = await sendMessage({
              type: 'TASKFLOW_WIDGET_COMPLETE_TASK',
              id: task._id,
              completed: checkbox.checked,
            });
            if (!result || !result.ok) {
              if (result && result.code === 'AUTH_REQUIRED') {
                displayLogin();
                return;
              }
              throw new Error(result && result.error ? result.error : 'Could not update task.');
            }
            const currentTask = currentTasks.find((item) => item._id === task._id);
            if (currentTask) currentTask.status = checkbox.checked ? 'done' : 'todo';
            renderTasks(currentTasks);
            if (result.celebrate) showCelebration();
          } catch (requestError) {
            checkbox.disabled = false;
            const currentTask = currentTasks.find((item) => item._id === task._id);
            checkbox.checked = (currentTask || task).status === 'done';
            setError(requestError.message);
          }
        });

        remove.addEventListener('click', async () => {
          remove.disabled = true;
          setError('');
          try {
            const result = await sendMessage({ type: 'TASKFLOW_WIDGET_DELETE_TASK', id: task._id });
            if (!result || !result.ok) {
              if (result && result.code === 'AUTH_REQUIRED') {
                displayLogin();
                return;
              }
              throw new Error(result && result.error ? result.error : 'Could not delete task.');
            }
            currentTasks = currentTasks.filter((item) => item._id !== task._id);
            renderTasks(currentTasks);
          } catch (requestError) {
            remove.disabled = false;
            setError(requestError.message);
          }
        });
          list.append(row);
        });
        renderedTaskSignature = signature;
          renderedTaskTab = activeTaskTab;
          list.scrollTop = tabScrollPositions[activeTaskTab] || 0;
      }
      empty.hidden = visibleTasks.length > 0;
      loading.hidden = true;
      authPanel.hidden = true;
      taskArea.hidden = false;
      hasLoadedTasks = true;
      setError('');
    }

    async function performTaskLoad(requestId) {
      if (!hasLoadedTasks) {
        loading.hidden = false;
        taskArea.hidden = true;
      } else {
        loading.hidden = true;
        taskArea.hidden = false;
      }
      authPanel.hidden = true;
      setError('');
      try {
        const result = await sendMessage({ type: 'TASKFLOW_WIDGET_GET_TASKS' });
        if (!result || !result.ok) {
          if (result && result.code === 'AUTH_REQUIRED') {
            displayLogin();
            return;
          }
          throw new Error(result && result.error ? result.error : 'Could not load tasks.');
        }
        if (requestId !== taskLoadSequence) return;
        renderTasks(result.tasks);
      } catch (requestError) {
        if (requestId !== taskLoadSequence) return;
        displayTaskError(requestError.message);
      }
    }

    async function loadTasks() {
      if (taskLoadPromise) {
        taskRefreshPending = true;
        return taskLoadPromise;
      }
      const requestId = ++taskLoadSequence;
      taskLoadPromise = performTaskLoad(requestId);
      try {
        await taskLoadPromise;
      } finally {
        taskLoadPromise = null;
        if (taskRefreshPending && !instance.contextInvalidated) {
          taskRefreshPending = false;
          await loadTasks();
        }
      }
    }

    async function toggleMinimized(minimized) {
      setMinimized(minimized);
      clampAndPersistPosition();
      try {
        await savePreferences({ minimized });
      } catch (error) {
        setError(`Could not save widget state: ${error.message}`);
      }
    }

    todoTabButton.addEventListener('click', () => selectTaskTab('todo'));
    completedTabButton.addEventListener('click', () => selectTaskTab('completed'));

    minimizeButton.addEventListener('click', () => { void toggleMinimized(true); });
    maximizeButton.addEventListener('click', async () => {
      setError('');
      try {
        const result = await sendMessage({ type: 'TASKFLOW_OPEN_DASHBOARD' });
        if (!result || !result.ok) throw new Error(result && result.error ? result.error : 'Could not open the dashboard.');
      } catch (error) {
        setError(`Could not open the dashboard: ${error.message}`);
      }
    });
    let suppressLauncherClick = false;
    launcher.addEventListener('click', (event) => {
      if (suppressLauncherClick) {
        event.preventDefault();
        suppressLauncherClick = false;
        return;
      }
      void toggleMinimized(false);
    });
    function dismissWidget(event) {
      event.preventDefault();
      event.stopPropagation();
      removeWidget();
      void sendMessage({ type: 'TASKFLOW_WIDGET_DISMISS' }).catch((error) => {
        console.warn('Could not save widget dismissal:', error.message);
      });
    }

    closeButton.addEventListener('click', dismissWidget);
    minimizedCloseButton.addEventListener('click', dismissWidget);

    shadow.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !shell.classList.contains('minimized')) {
        event.preventDefault();
        void toggleMinimized(true);
      }
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (addingTask) return;
      const title = input.value.trim();
      if (!title) return;
      addingTask = true;
      input.disabled = true;
      form.querySelector('button[type="submit"]').disabled = true;
      setError('');
      try {
        const result = await sendMessage({ type: 'TASKFLOW_WIDGET_CREATE_TASK', title });
        if (!result || !result.ok) {
          if (result && result.code === 'AUTH_REQUIRED') {
            displayLogin();
            return;
          }
          throw new Error(result && result.error ? result.error : 'Could not add task.');
        }
        input.value = '';
        selectTaskTab('todo');
        tabScrollPositions.todo = 0;
        const createdTask = result.task && {
          ...result.task,
          description: result.task.description || '',
          tags: result.task.tags || [],
        };
        if (createdTask) {
          currentTasks = [createdTask, ...currentTasks.filter((task) => task._id !== createdTask._id)];
          renderTasks(currentTasks);
        }
      } catch (requestError) {
        setError(requestError.message);
      } finally {
        addingTask = false;
        input.disabled = false;
        form.querySelector('button[type="submit"]').disabled = false;
      }
    });

    shadow.querySelector('.login-button').addEventListener('click', async () => {
      try {
        const result = await sendMessage({ type: 'TASKFLOW_OPEN_LOGIN' });
        if (!result || !result.ok) throw new Error(result && result.error ? result.error : 'Could not open TaskFlow.');
      } catch (requestError) {
        setError(requestError.message);
      }
    });

    let dragState = null;
    function beginDrag(handle, event) {
      if (event.button !== 0) return;
      if (handle === launcher) suppressLauncherClick = false;
      if (handle === dragHandle) event.preventDefault();
      const rect = root.getBoundingClientRect();
      dragState = {
        handle,
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        left: rect.left,
        top: rect.top,
        moved: false,
      };
      isDragging = true;
      handle.setPointerCapture(event.pointerId);
    }

    function moveDrag(event) {
      if (!dragState || event.pointerId !== dragState.pointerId) return;
      const deltaX = event.clientX - dragState.x;
      const deltaY = event.clientY - dragState.y;
      if (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3) dragState.moved = true;
      if (!dragState.moved) return;
      event.preventDefault();
      const position = applyPosition({
        left: dragState.left + deltaX,
        top: dragState.top + deltaY,
      });
      preferences.position = position;
    }

    async function finishDrag(event) {
      if (!dragState || event.pointerId !== dragState.pointerId) return;
      const { handle, moved } = dragState;
      dragState = null;
      isDragging = false;
      if (!moved) return;
      if (handle === launcher) suppressLauncherClick = true;
      try {
        await savePreferences({ position: applyPosition(preferences.position) });
      } catch (error) {
        setError(`Could not save widget position: ${error.message}`);
      }
    }

    function cancelDrag() {
      dragState = null;
      isDragging = false;
    }

    for (const handle of [dragHandle, launcher]) {
      handle.addEventListener('pointerdown', (event) => beginDrag(handle, event));
      handle.addEventListener('pointermove', moveDrag);
      handle.addEventListener('pointerup', finishDrag);
      handle.addEventListener('pointercancel', cancelDrag);
    }

    let resizeState = null;
    function beginResize(handle, event) {
      if (event.button !== 0 || event.isPrimary === false) return;
      event.preventDefault();
      event.stopPropagation();
      const rect = root.getBoundingClientRect();
      resizeState = {
        handle,
        direction: handle.dataset.resize,
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
        changed: false,
      };
      isResizing = true;
      handle.setPointerCapture(event.pointerId);
    }

    function resizeWidget(event) {
      if (!resizeState || event.pointerId !== resizeState.pointerId) return;
      event.preventDefault();
      const state = resizeState;
      const deltaX = event.clientX - state.x;
      const deltaY = event.clientY - state.y;
      const fromWest = state.direction.includes('w');
      const fromNorth = state.direction.includes('n');
      const changesWidth = fromWest || state.direction.includes('e');
      const changesHeight = fromNorth || state.direction.includes('s');
      const maxWidth = Math.min(
        MAX_WIDGET_WIDTH,
        Math.max(1, fromWest ? state.right : window.innerWidth - state.left),
      );
      const maxHeight = Math.min(
        MAX_WIDGET_HEIGHT,
        Math.max(1, fromNorth ? state.bottom : window.innerHeight - state.top),
      );
      const width = changesWidth
        ? Math.round(Math.min(maxWidth, Math.max(Math.min(MIN_WIDGET_WIDTH, maxWidth), state.width + (fromWest ? -deltaX : deltaX))))
        : state.width;
      const height = changesHeight
        ? Math.round(Math.min(maxHeight, Math.max(Math.min(MIN_WIDGET_HEIGHT, maxHeight), state.height + (fromNorth ? -deltaY : deltaY))))
        : state.height;
      const dimensions = applyWidgetDimensions(width, height);
      const position = applyPosition({
        left: fromWest ? state.right - dimensions.width : state.left,
        top: fromNorth ? state.bottom - dimensions.height : state.top,
      });
      preferences.width = dimensions.width;
      preferences.height = dimensions.height;
      preferences.position = position;
      state.changed = state.changed || dimensions.width !== state.width || dimensions.height !== state.height;
    }

    async function finishResize(event) {
      if (!resizeState || event.pointerId !== resizeState.pointerId) return;
      const changed = resizeState.changed;
      resizeState = null;
      isResizing = false;
      if (!changed) return;
      try {
        const dimensions = applyWidgetDimensions(preferences.width, preferences.height);
        preferences.width = dimensions.width;
        preferences.height = dimensions.height;
        preferences.position = applyPosition(preferences.position);
        await savePreferences({
          width: preferences.width,
          height: preferences.height,
          position: preferences.position,
        });
      } catch (error) {
        setError(`Could not save widget size: ${error.message}`);
      }
    }

    for (const handle of resizeHandles) {
      handle.addEventListener('pointerdown', (event) => beginResize(handle, event));
      handle.addEventListener('pointermove', resizeWidget);
      handle.addEventListener('pointerup', (event) => { void finishResize(event); });
      handle.addEventListener('pointercancel', (event) => { void finishResize(event); });
    }

    function onRuntimeMessage(message) {
      if (instance.contextInvalidated) return;
      if (message && message.type === 'TASKFLOW_WIDGET_REMOVE') {
        removeWidget();
      } else if (message && message.type === 'TASKFLOW_WIDGET_REFRESH') {
        void loadTasks();
      }
    }

    function onStorageChanged(changes, areaName) {
      if (instance.contextInvalidated || areaName !== 'local' || !root.isConnected) return;
      if (changes[THEME_KEY]) shell.dataset.theme = changes[THEME_KEY].newValue || 'bear';
      if (changes[APPEARANCE_KEY]) applyAppearance(shell, changes[APPEARANCE_KEY].newValue);
      if (changes[PREFS_KEY]) {
        preferences = { ...DEFAULT_PREFERENCES, ...(changes[PREFS_KEY].newValue || {}) };
        setMinimized(preferences.minimized);
        if (!isResizing) applyWidgetDimensions(preferences.width, preferences.height);
        if (!isDragging && !isResizing) clampAndPersistPosition();
      }
      if (changes[AUTH_KEY]) {
        taskLoadSequence += 1;
        hasLoadedTasks = false;
        currentTasks = [];
        renderedTaskSignature = null;
        list.replaceChildren();
        void loadTasks();
      }
    }

    function onResize() {
      if (!root.isConnected || isDragging || isResizing) return;
      applyWidgetDimensions(preferences.width, preferences.height);
      const position = applyPosition(preferences.position);
      if (preferences.position && (position.left !== preferences.position.left || position.top !== preferences.position.top)) {
        preferences.position = position;
        void savePreferences({ position }).catch((error) => console.warn('Could not save resized widget position:', error.message));
      }
    }

    function removeWidget() {
      if (celebrationTimer !== null) window.clearTimeout(celebrationTimer);
      docState[PAGE_STATE] = 'dismissed';
      instance.celebrationTimer = null;
      if (!instance.contextInvalidated) {
        try {
          chrome.runtime.onMessage.removeListener(onRuntimeMessage);
          chrome.storage.onChanged.removeListener(onStorageChanged);
        } catch (error) {
          if (!handleExtensionError(error)) {
            console.error('TaskFlow widget listener cleanup failed:', error.message);
          }
        }
      }
      window.removeEventListener('resize', onResize);
      root.remove();
      instance.root = null;
      if (window[INSTANCE_KEY] === instance) delete window[INSTANCE_KEY];
    }

    try {
      chrome.runtime.onMessage.addListener(onRuntimeMessage);
      chrome.storage.onChanged.addListener(onStorageChanged);
    } catch (error) {
      handleExtensionError(error);
      throw error;
    }

    shell.dataset.theme = ['bear', 'flowers', 'classic', 'dark'].includes(theme) ? theme : 'bear';
    applyAppearance(shell, appearance);
    setMinimized(preferences.minimized);
    applyWidgetDimensions(preferences.width, preferences.height);
    (document.body || document.documentElement).append(root);
    clampAndPersistPosition();
    window.addEventListener('resize', onResize);
    instance.resizeHandler = onResize;
    void loadTasks();
  }

  await start();
})().catch((error) => {
  console.error('TaskFlow widget bootstrap failed:', error.message);
});
