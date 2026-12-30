(() => {
  const SETTINGS_KEY = 'taskflowSettings';
  const THEME_KEY = 'taskflowTheme';
  const APPEARANCE_KEY = 'taskflowAppearance';
  const DEFAULT_APPEARANCE = { fontFamily: 'modern', palette: 'theme' };
  const CUSTOM_COLOUR_DEFAULTS = {
    bear: { background: '#F4EDDF', surface: '#FFFAF1', accent: '#896346', primaryText: '#41362B', secondaryText: '#756452', border: '#E8DDCB' },
    flowers: { background: '#FFF0F3', surface: '#FFF8F8', accent: '#A65370', primaryText: '#503C45', secondaryText: '#795766', border: '#F0DCE2' },
    classic: { background: '#F7F5EF', surface: '#FFFEFA', accent: '#6F7666', primaryText: '#35342F', secondaryText: '#6E6D65', border: '#E8E5DC' },
    dark: { background: '#17161D', surface: '#211F29', accent: '#A58AD6', primaryText: '#F1EDF7', secondaryText: '#A39BAD', border: '#3A3545' },
  };
  const CUSTOM_STYLE_PROPERTIES = ['color-scheme', '--page', '--surface', '--surface-raised', '--ink', '--muted', '--line', '--accent', '--accent-hover', '--accent-contrast', '--soft-accent', '--decoration'];
  const DEFAULTS = {
    celebrationsEnabled: true,
    dailyReminderEnabled: false,
    dailyReminderTime: '09:00',
    dueDateRemindersEnabled: false,
    widgetMode: 'off',
  };
  const OPTIONAL_SITE_ORIGINS = ['http://*/*', 'https://*/*'];
  const themeSelect = document.getElementById('theme-select');
  const fontSelect = document.getElementById('font-family');
  const paletteSelect = document.getElementById('color-palette');
  const form = document.getElementById('settings-form');
  const message = document.getElementById('settings-message');
  const customColourWarning = document.getElementById('custom-colour-warning');
  let appearanceSaveQueue = Promise.resolve();
  let currentAppearance = { ...DEFAULT_APPEARANCE };

  function showMessage(text, isError) {
    message.textContent = text;
    message.classList.toggle('is-error', Boolean(isError));
  }

  function applyTheme(theme) {
    const themes = ['bear', 'flowers', 'classic', 'dark'];
    const selected = themes.includes(theme) ? theme : 'bear';
    document.documentElement.dataset.theme = selected;
    themeSelect.value = selected;
  }

  function normalizeCustomColours(value, theme) {
    const defaults = CUSTOM_COLOUR_DEFAULTS[theme] || CUSTOM_COLOUR_DEFAULTS.bear;
    const colours = { ...defaults };
    Object.keys(defaults).forEach((key) => {
      if (typeof value?.[key] === 'string' && /^#[\da-f]{6}$/i.test(value[key])) {
        colours[key] = value[key].toUpperCase();
      }
    });
    return colours;
  }

  function applyCustomColours(colours) {
    const target = document.documentElement;
    const red = parseInt(colours.accent.slice(1, 3), 16) / 255;
    const green = parseInt(colours.accent.slice(3, 5), 16) / 255;
    const blue = parseInt(colours.accent.slice(5, 7), 16) / 255;
    const linear = (channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    const luminance = 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
    const contrastWithWhite = 1.05 / (luminance + 0.05);
    const contrastWithBlack = (luminance + 0.05) / 0.05;
    const accentContrast = contrastWithWhite >= contrastWithBlack ? '#FFFFFF' : '#000000';
    const backgroundChannels = colours.background.slice(1).match(/.{2}/g).map((part) => parseInt(part, 16) / 255);
    const backgroundLuminance = 0.2126 * linear(backgroundChannels[0]) + 0.7152 * linear(backgroundChannels[1]) + 0.0722 * linear(backgroundChannels[2]);
    target.style.setProperty('color-scheme', backgroundLuminance > 0.4 ? 'light' : 'dark');
    target.style.setProperty('--page', colours.background);
    target.style.setProperty('--surface', colours.surface);
    target.style.setProperty('--surface-raised', colours.surface);
    target.style.setProperty('--ink', colours.primaryText);
    target.style.setProperty('--muted', colours.secondaryText);
    target.style.setProperty('--line', colours.border);
    target.style.setProperty('--accent', colours.accent);
    target.style.setProperty('--accent-hover', `color-mix(in srgb, ${colours.accent} 82%, ${colours.primaryText})`);
    target.style.setProperty('--accent-contrast', accentContrast);
    target.style.setProperty('--soft-accent', `color-mix(in srgb, ${colours.accent} 13%, ${colours.background})`);
    target.style.setProperty('--decoration', colours.accent);
  }

  function setCustomColourControls(colours) {
    document.querySelectorAll('.custom-colour-picker').forEach((input) => {
      input.value = colours[input.dataset.colour];
    });
    document.querySelectorAll('.custom-colour-hex').forEach((input) => {
      input.value = colours[input.dataset.colour];
      input.removeAttribute('aria-invalid');
    });
  }

  function readCustomColourControls() {
    const colours = {};
    let invalid = false;
    document.querySelectorAll('.custom-colour-hex').forEach((input) => {
      const value = input.value.trim();
      const valid = /^#[\da-f]{6}$/i.test(value);
      input.setAttribute('aria-invalid', String(!valid));
      if (!valid) invalid = true;
      else colours[input.dataset.colour] = value.toUpperCase();
    });
    return invalid ? null : colours;
  }

  function contrastRatio(first, second) {
    const getLuminance = (hex) => {
      const channels = hex.slice(1).match(/.{2}/g).map((part) => parseInt(part, 16) / 255);
      const [red, green, blue] = channels.map((channel) => (
        channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
      ));
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };
    const values = [getLuminance(first), getLuminance(second)].sort((a, b) => b - a);
    return (values[0] + 0.05) / (values[1] + 0.05);
  }

  function updateContrastWarning(colours) {
    if (!colours) {
      customColourWarning.textContent = 'Enter a valid six-digit HEX colour, such as #AABBCC.';
      customColourWarning.classList.add('is-warning');
      return;
    }
    const checks = [
      ['Primary text on background', contrastRatio(colours.primaryText, colours.background)],
      ['Secondary text on background', contrastRatio(colours.secondaryText, colours.background)],
      ['Primary text on task panels', contrastRatio(colours.primaryText, colours.surface)],
      ['Secondary text on task panels', contrastRatio(colours.secondaryText, colours.surface)],
    ];
    const lowContrast = checks.filter(([, ratio]) => ratio < 4.5);
    customColourWarning.classList.toggle('is-warning', lowContrast.length > 0);
    customColourWarning.textContent = lowContrast.length
      ? `Contrast warning: ${lowContrast.map(([label, ratio]) => `${label} (${ratio.toFixed(2)}:1)`).join(', ')} may be difficult to read.`
      : 'Contrast check passed for primary and secondary text on the background and panels.';
  }

  function applyAppearance(value) {
    const appearance = { ...DEFAULT_APPEARANCE, ...(value || {}) };
    const fonts = ['modern', 'rounded', 'elegant', 'handwritten', 'minimal', 'playful'];
    const palettes = ['theme', 'lavender', 'ocean', 'sage', 'rose', 'custom'];
    const fontAliases = { system: 'modern', serif: 'elegant' };
    const selectedFont = fontAliases[appearance.fontFamily] || appearance.fontFamily;
    appearance.fontFamily = fonts.includes(selectedFont) ? selectedFont : 'modern';
    appearance.palette = palettes.includes(appearance.palette) ? appearance.palette : 'theme';
    appearance.customColors = normalizeCustomColours(appearance.customColors, themeSelect.value);
    currentAppearance = appearance;
    document.documentElement.dataset.font = appearance.fontFamily;
    document.documentElement.dataset.palette = appearance.palette;
    fontSelect.value = appearance.fontFamily;
    paletteSelect.value = appearance.palette;
    setCustomColourControls(appearance.customColors);
    if (appearance.palette === 'custom') {
      applyCustomColours(appearance.customColors);
      updateContrastWarning(appearance.customColors);
    } else {
      CUSTOM_STYLE_PROPERTIES.forEach((property) => document.documentElement.style.removeProperty(property));
      customColourWarning.classList.remove('is-warning');
      customColourWarning.textContent = 'Select Custom colours to preview and check colour contrast.';
    }
  }

  async function saveAppearance(next = {}) {
    const appearance = {
      ...currentAppearance,
      ...next,
      fontFamily: next.fontFamily || fontSelect.value,
      palette: next.palette || paletteSelect.value,
      customColors: next.customColors || currentAppearance.customColors,
    };
    applyAppearance(appearance);
    appearanceSaveQueue = appearanceSaveQueue
      .catch(() => undefined)
      .then(() => TaskFlowAPI.storageSet({ [APPEARANCE_KEY]: appearance }));
    try {
      await appearanceSaveQueue;
      showMessage('Appearance saved across your TaskFlow views.', false);
    } catch (error) {
      showMessage(`Could not save appearance: ${error.message}`, true);
    }
  }

  function populate(settings) {
    document.getElementById('celebrations-enabled').checked = settings.celebrationsEnabled;
    document.getElementById('daily-reminder-enabled').checked = settings.dailyReminderEnabled;
    document.getElementById('daily-reminder-time').value = settings.dailyReminderTime;
    document.getElementById('due-reminders-enabled').checked = settings.dueDateRemindersEnabled;
    document.getElementById('widget-mode').value = settings.widgetMode;
  }

  themeSelect.addEventListener('change', async () => {
    applyTheme(themeSelect.value);
    try {
      await TaskFlowAPI.storageSet({ [THEME_KEY]: themeSelect.value });
    } catch (error) {
      showMessage(`Could not save theme: ${error.message}`, true);
    }
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (changes[THEME_KEY]) applyTheme(changes[THEME_KEY].newValue);
    if (changes[APPEARANCE_KEY]) applyAppearance(changes[APPEARANCE_KEY].newValue);
  });

  fontSelect.addEventListener('change', () => { void saveAppearance({ fontFamily: fontSelect.value }); });
  paletteSelect.addEventListener('change', () => {
    const palette = paletteSelect.value;
    const customColors = normalizeCustomColours(currentAppearance.customColors, themeSelect.value);
    if (palette === 'custom') setCustomColourControls(customColors);
    void saveAppearance({ palette, customColors });
  });

  document.querySelectorAll('.custom-colour-picker').forEach((picker) => {
    picker.addEventListener('input', () => {
      const hexInput = document.querySelector(`.custom-colour-hex[data-colour="${picker.dataset.colour}"]`);
      hexInput.value = picker.value.toUpperCase();
      hexInput.removeAttribute('aria-invalid');
      paletteSelect.value = 'custom';
      const colours = readCustomColourControls();
      updateContrastWarning(colours);
      if (colours) applyAppearance({ ...currentAppearance, palette: 'custom', customColors: colours });
    });
  });

  document.querySelectorAll('.custom-colour-hex').forEach((hexInput) => {
    hexInput.addEventListener('input', () => {
      const value = hexInput.value.trim();
      const valid = /^#[\da-f]{6}$/i.test(value);
      hexInput.setAttribute('aria-invalid', String(!valid));
      if (!valid) {
        updateContrastWarning(null);
        return;
      }
      const picker = document.querySelector(`.custom-colour-picker[data-colour="${hexInput.dataset.colour}"]`);
      picker.value = value;
      paletteSelect.value = 'custom';
      const colours = readCustomColourControls();
      updateContrastWarning(colours);
      if (colours) applyAppearance({ ...currentAppearance, palette: 'custom', customColors: colours });
    });
  });

  document.getElementById('save-custom-colours').addEventListener('click', () => {
    const customColors = readCustomColourControls();
    if (!customColors) {
      updateContrastWarning(null);
      return;
    }
    paletteSelect.value = 'custom';
    void saveAppearance({ palette: 'custom', customColors });
  });

  document.getElementById('reset-custom-colours').addEventListener('click', () => {
    const customColors = normalizeCustomColours(null, themeSelect.value);
    setCustomColourControls(customColors);
    updateContrastWarning(customColors);
    paletteSelect.value = 'theme';
    void saveAppearance({ palette: 'theme', customColors });
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showMessage('', false);
    const mode = document.getElementById('widget-mode').value;
    const usesFloatingWidget = mode === 'floating' || mode === 'both';

    if (usesFloatingWidget) {
      try {
        const granted = await chrome.permissions.request({ origins: OPTIONAL_SITE_ORIGINS });
        if (!granted) {
          showMessage('Website access was not granted, so the floating widget was not enabled.', true);
          return;
        }
      } catch (error) {
        showMessage(`Could not request website access: ${error.message}`, true);
        return;
      }
    }

    const settings = {
      celebrationsEnabled: document.getElementById('celebrations-enabled').checked,
      dailyReminderEnabled: document.getElementById('daily-reminder-enabled').checked,
      dailyReminderTime: document.getElementById('daily-reminder-time').value || '09:00',
      dueDateRemindersEnabled: document.getElementById('due-reminders-enabled').checked,
      widgetMode: mode,
    };

    try {
      await TaskFlowAPI.storageSet({ [SETTINGS_KEY]: settings });
      const result = await chrome.runtime.sendMessage({ type: 'TASKFLOW_APPLY_SETTINGS' });
      if (!result || !result.ok) throw new Error(result && result.error ? result.error : 'Settings could not be applied.');
      if (!usesFloatingWidget) {
        await chrome.permissions.remove({ origins: OPTIONAL_SITE_ORIGINS });
      }
      showMessage('Settings saved.', false);
    } catch (error) {
      showMessage(`Settings could not be applied: ${error.message}`, true);
    }
  });

  async function initialize() {
    try {
      const saved = await TaskFlowAPI.storageGet([SETTINGS_KEY, THEME_KEY, APPEARANCE_KEY]);
      const settings = saved[SETTINGS_KEY] || {};
      if (Object.prototype.hasOwnProperty.call(settings, 'newTabMode')) {
        const currentSettings = { ...settings };
        delete currentSettings.newTabMode;
        await TaskFlowAPI.storageSet({ [SETTINGS_KEY]: currentSettings });
        Object.assign(settings, currentSettings);
      }
      applyTheme(saved[THEME_KEY]);
      applyAppearance(saved[APPEARANCE_KEY]);
      populate({ ...DEFAULTS, ...settings });
    } catch (error) {
      showMessage(`Could not load settings: ${error.message}`, true);
    }
  }

  initialize();
})();
