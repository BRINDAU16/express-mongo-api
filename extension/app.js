(() => {
  const AUTH_KEY = 'taskflowAuth';
  const THEME_KEY = 'taskflowTheme';
  const APPEARANCE_KEY = 'taskflowAppearance';
  const SETTINGS_KEY = 'taskflowSettings';
  const TASKS_CHANGED_KEY = TaskFlowAPI.tasksChangedKey;
  const VALID_THEMES = ['bear', 'flowers', 'classic', 'dark'];
  const VALID_FONTS = ['modern', 'rounded', 'elegant', 'handwritten', 'minimal', 'playful'];
  const VALID_PALETTES = ['theme', 'lavender', 'ocean', 'sage', 'rose', 'custom'];
  const CUSTOM_COLOUR_DEFAULTS = {
    bear: { background: '#F4EDDF', surface: '#FFFAF1', accent: '#896346', primaryText: '#41362B', secondaryText: '#756452', border: '#E8DDCB' },
    flowers: { background: '#FFF0F3', surface: '#FFF8F8', accent: '#A65370', primaryText: '#503C45', secondaryText: '#795766', border: '#F0DCE2' },
    classic: { background: '#F7F5EF', surface: '#FFFEFA', accent: '#6F7666', primaryText: '#35342F', secondaryText: '#6E6D65', border: '#E8E5DC' },
    dark: { background: '#17161D', surface: '#211F29', accent: '#A58AD6', primaryText: '#F1EDF7', secondaryText: '#A39BAD', border: '#3A3545' },
  };
  const CUSTOM_STYLE_PROPERTIES = ['color-scheme', '--page', '--surface', '--surface-raised', '--ink', '--muted', '--line', '--accent', '--accent-hover', '--accent-contrast', '--soft-accent', '--decoration'];
  const DEFAULT_SETTINGS = {
    celebrationsEnabled: true,
    dailyReminderEnabled: false,
    dailyReminderTime: '09:00',
    dueDateRemindersEnabled: false,
    widgetMode: 'off',
  };

  const element = (id) => document.getElementById(id);
  const authView = element('auth-view');
  const dashboardView = element('dashboard-view');
  const authForm = element('auth-form');
  const taskForm = element('task-form');
  const themeSelect = element('theme-select');
  const sidePanelButton = element('open-side-panel-button');
  const sidePanelDashboardButton = element('open-dashboard-from-side-panel');
  const openDashboardButton = element('open-dashboard-button');
  const closeDashboardButton = element('close-dashboard-button');
  let registering = false;
  let tasks = [];
  let activeTaskTab = 'todo';
  let hadIncompleteTasks = false;
  let authToken = null;
  let taskMutations = 0;
  let taskRefreshPending = false;
  let taskLoadSequence = 0;
  let celebrationTimer = null;
  let authUser = null;
  let busy = false;

  function setTheme(theme) {
    const selected = VALID_THEMES.includes(theme) ? theme : 'bear';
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

  function applyCustomColours(target, value) {
    const colours = normalizeCustomColours(value, target.dataset.theme);
    const luminance = (hex) => {
      const channels = hex.slice(1).match(/.{2}/g).map((part) => parseInt(part, 16) / 255);
      const [red, green, blue] = channels.map((channel) => (
        channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
      ));
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };
    const accentLuminance = luminance(colours.accent);
    const contrastWithWhite = 1.05 / (accentLuminance + 0.05);
    const contrastWithBlack = (accentLuminance + 0.05) / 0.05;
    const accentContrast = contrastWithWhite >= contrastWithBlack ? '#FFFFFF' : '#000000';
    target.style.setProperty('color-scheme', luminance(colours.background) > 0.4 ? 'light' : 'dark');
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

  function applyAppearance(value) {
    const appearance = value || {};
    const fontAliases = { system: 'modern', serif: 'elegant' };
    const selectedFont = fontAliases[appearance.fontFamily] || appearance.fontFamily;
    document.documentElement.dataset.font = VALID_FONTS.includes(selectedFont) ? selectedFont : 'modern';
    document.documentElement.dataset.palette = VALID_PALETTES.includes(appearance.palette)
      ? appearance.palette
      : 'theme';
    if (appearance.palette === 'custom') {
      applyCustomColours(document.documentElement, appearance.customColors);
    } else {
      CUSTOM_STYLE_PROPERTIES.forEach((property) => document.documentElement.style.removeProperty(property));
    }
  }

  function applySettings(value) {
    const settings = { ...DEFAULT_SETTINGS, ...(value || {}) };
    if (sidePanelButton) {
      sidePanelButton.hidden = !['sidepanel', 'both'].includes(settings.widgetMode);
    }
  }

  function showMessage(target, message) {
    target.textContent = message;
    target.hidden = !message;
  }

  function setBusy(form, state) {
    busy = state;
    form.querySelectorAll('button, input, select, textarea').forEach((control) => {
      control.disabled = state;
    });
    const submit = form.querySelector('[type="submit"]');
    if (submit) {
      if (form === authForm) submit.textContent = state ? 'Please wait...' : (registering ? 'Create account' : 'Sign in');
      if (form === taskForm) submit.innerHTML = state ? 'Adding...' : '<span aria-hidden="true">+</span> Add task';
    }
  }

  function setAuthMode(isRegistering) {
    registering = isRegistering;
    element('auth-title').textContent = registering ? 'Make yourself at home' : 'Welcome back';
    element('auth-subtitle').textContent = registering
      ? 'A cozy little place to keep your plans.'
      : 'A calmer way to get things done.';
    element('name-field').hidden = !registering;
    authForm.querySelector('[name="name"]').required = registering;
    authForm.elements.password.minLength = registering ? 8 : 1;
    authForm.elements.password.autocomplete = registering ? 'new-password' : 'current-password';
    element('auth-submit').textContent = registering ? 'Create account' : 'Sign in';
    element('auth-switch-copy').textContent = registering ? 'Already have an account?' : 'New to TaskFlow?';
    element('auth-switch').textContent = registering ? 'Sign in' : 'Create an account';
    showMessage(element('auth-error'), '');
  }

  function showAuth() {
    authView.hidden = false;
    dashboardView.hidden = true;
    setAuthMode(false);
  }

  function showDashboard(user) {
    authUser = user || null;
    authView.hidden = true;
    dashboardView.hidden = false;
    const firstName = user && user.name ? user.name.trim().split(/\s+/)[0] : '';
    element('welcome-title').textContent = firstName ? `Your day, ${firstName}.` : 'Your day, gently.';
    const date = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());
    element('today-label').textContent = date.toUpperCase();
    void loadTasks();
  }

  function allTasksDone() {
    return tasks.length > 0 && tasks.every((task) => task.status === 'done');
  }

  function parseTaskDueDate(value) {
    if (typeof value === 'string') {
      const dateOnly = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
      if (dateOnly) return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
    }
    return new Date(value);
  }

  function updateTaskTabs(todoCount, completedCount) {
    element('todo-task-count').textContent = String(todoCount);
    element('completed-task-count').textContent = String(completedCount);
    document.querySelectorAll('.task-tab').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.taskTab === activeTaskTab));
    });
  }

  function selectTaskTab(tab) {
    if (tab !== 'todo' && tab !== 'completed') return;
    activeTaskTab = tab;
    renderTasks();
  }

  function renderTasks() {
    const list = element('task-list');
    list.replaceChildren();
    const todoTasks = tasks.filter((task) => task.status !== 'done');
    const completedTasks = tasks.filter((task) => task.status === 'done');
    const visibleTasks = activeTaskTab === 'completed' ? completedTasks : todoTasks;
    updateTaskTabs(todoTasks.length, completedTasks.length);
    element('task-count').textContent = String(visibleTasks.length);
    element('task-empty-title').textContent = activeTaskTab === 'completed'
      ? 'Nothing completed just yet'
      : (tasks.length ? 'All caught up' : 'A little room to breathe');
    element('task-empty-copy').textContent = activeTaskTab === 'completed'
      ? 'Tasks you finish will show up here.'
      : (tasks.length ? 'Switch to Completed to review your finished tasks.' : 'Add a task when you’re ready.');
    element('task-summary').textContent = todoTasks.length === 0
      ? (tasks.length === 0 ? 'A fresh page is waiting whenever you are.' : 'You’re all caught up. Enjoy the breathing room.')
      : `${todoTasks.length} ${todoTasks.length === 1 ? 'thing' : 'things'} to focus on, at your own pace.`;

    visibleTasks.forEach((task) => {
      const card = document.createElement('article');
      const completed = task.status === 'done';
      card.className = `task-card${completed ? ' is-done' : ''}`;
      card.dataset.id = task._id;

      const main = document.createElement('div');
      main.className = 'task-main';
      const title = document.createElement('h3');
      title.textContent = task.title;
      main.append(title);
      if (task.description) {
        const description = document.createElement('p');
        description.className = 'task-description';
        description.textContent = task.description;
        main.append(description);
      }

      const meta = document.createElement('div');
      meta.className = 'task-meta';
      if (task.dueDate) {
        const dueDate = parseTaskDueDate(task.dueDate);
        if (!Number.isNaN(dueDate.getTime())) {
          const dueBadge = document.createElement('span');
          dueBadge.className = 'tag-badge';
          dueBadge.textContent = `Due ${new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(dueDate)}`;
          meta.append(dueBadge);
        }
      }
      (task.tags || []).forEach((tag) => {
        const tagBadge = document.createElement('span');
        tagBadge.className = 'tag-badge';
        tagBadge.textContent = tag;
        meta.append(tagBadge);
      });
      main.append(meta);

      const controls = document.createElement('div');
      controls.className = 'task-controls';
      const checkLabel = document.createElement('label');
      checkLabel.className = 'task-checkbox';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = completed;
      checkbox.setAttribute('aria-label', `${completed ? 'Mark incomplete' : 'Mark complete'}: ${task.title}`);
      const checkboxVisual = document.createElement('span');
      checkboxVisual.className = 'task-checkbox-visual';
      checkboxVisual.setAttribute('aria-hidden', 'true');
      checkLabel.append(checkbox, checkboxVisual);
      checkbox.addEventListener('change', () => updateTask(
        task,
        { status: checkbox.checked ? 'done' : 'todo' },
        checkbox,
      ));

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'delete-button';
      remove.setAttribute('aria-label', `Delete ${task.title}`);
      remove.title = 'Delete task';
      remove.textContent = '×';
      remove.addEventListener('click', () => deleteTask(task, remove));
      controls.append(checkLabel, remove);
      card.append(main, controls);
      list.append(card);
    });
    element('task-loading').hidden = true;
    element('task-empty').hidden = visibleTasks.length > 0;
  }

  function finishTaskMutation() {
    taskMutations = Math.max(0, taskMutations - 1);
    if (taskMutations === 0 && taskRefreshPending && !dashboardView.hidden) {
      taskRefreshPending = false;
      void loadTasks();
    }
  }

  async function loadTasks() {
    const requestId = ++taskLoadSequence;
    const requestToken = authToken;
    element('task-loading').hidden = false;
    element('task-list').replaceChildren();
    element('task-empty').hidden = true;
    showMessage(element('dashboard-error'), '');
    try {
      const currentTasks = await TaskFlowAPI.listTasks();
      if (requestId !== taskLoadSequence) return;
      tasks = currentTasks;
      hadIncompleteTasks = tasks.length > 0 && tasks.some((task) => task.status !== 'done');
      renderTasks();
    } catch (error) {
      if (requestId !== taskLoadSequence) return;
      element('task-loading').hidden = true;
      showMessage(element('dashboard-error'), error.message);
      if (error.message.includes('session expired') && authToken === requestToken) showAuth();
    }
  }

  async function requestCelebration() {
    if (!allTasksDone()) return;
    try {
      const result = await chrome.runtime.sendMessage({
        type: 'TASKFLOW_CELEBRATE',
        tasks: tasks.map(({ _id, status, updatedAt }) => ({ _id, status, updatedAt })),
      });
      if (result && result.ok && result.celebrate) playCelebration();
    } catch (error) {
      console.warn('Unable to show TaskFlow celebration:', error.message);
    }
  }

  function playCelebration() {
    if (celebrationTimer !== null) window.clearTimeout(celebrationTimer);
    dashboardView.querySelectorAll('.celebration-announcement').forEach((announcement) => announcement.remove());
    document.documentElement.querySelectorAll('.taskflow-celebration-particles').forEach((layer) => layer.remove());

    const theme = VALID_THEMES.includes(document.documentElement.dataset.theme)
      ? document.documentElement.dataset.theme
      : 'bear';
    const announcement = document.createElement('div');
    announcement.className = `celebration-announcement celebration-${theme}`;
    announcement.setAttribute('role', 'status');
    announcement.setAttribute('aria-live', 'polite');
    const icon = document.createElement('span');
    icon.className = 'celebration-announcement-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = { bear: '🐻', flowers: '✿', classic: '✓', dark: '★' }[theme];
    const message = document.createElement('strong');
    message.textContent = 'All tasks complete. Well done!';
    announcement.append(icon, message);
    dashboardView.prepend(announcement);

    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const layer = document.createElement('div');
      layer.className = 'taskflow-celebration-particles';
      layer.dataset.theme = theme;
      layer.setAttribute('aria-hidden', 'true');
      addParticles(layer, theme);
      document.documentElement.append(layer);
    }

    celebrationTimer = window.setTimeout(() => {
      announcement.remove();
      document.documentElement.querySelectorAll('.taskflow-celebration-particles').forEach((layer) => layer.remove());
      celebrationTimer = null;
    }, 3400);
  }

  function addParticles(container, theme) {
    const symbols = {
      bear: ['🐾', '✦', '✧', '⋆', '♡', '🐾', '✦', '✧', '•', '⋆', '✦', '♡'],
      flowers: ['✿', '❀', '❁', '✾', '🌸', '✿', '❀', '🌼', '✾', '✿', '🌷', '❀'],
      classic: ['✦', '•', '✧', '⋆', '✶', '•', '✦', '✧', '•', '✶', '⋆', '✦'],
      dark: ['✦', '✧', '★', '⋆', '✴', '✦', '⋆', '★', '✧', '✦', '✶', '⋆'],
    }[theme];
    symbols.forEach((symbol, index) => {
      const particle = document.createElement('span');
      particle.className = `celebration-particle${theme === 'dark' && index % 4 === 0 ? ' is-shooting-star' : ''}`;
      particle.textContent = symbol;
      particle.style.setProperty('--particle-x', `${(index * 37 + 7) % 96}%`);
      particle.style.setProperty('--particle-drift', `${(index % 2 ? 1 : -1) * (18 + index % 4 * 13)}px`);
      particle.style.setProperty('--particle-delay', `${index % 5 * 0.07}s`);
      particle.style.setProperty('--particle-duration', `${2.35 + index % 4 * 0.15}s`);
      container.append(particle);
    });
  }

  async function updateTask(task, changes, control) {
    const requestToken = authToken;
    control.disabled = true;
    showMessage(element('dashboard-error'), '');
    taskMutations += 1;
    let updatedTask;
    try {
      updatedTask = await TaskFlowAPI.updateTask(task._id, changes);
      tasks = await TaskFlowAPI.listTasks();
      const nowAllDone = allTasksDone();
      renderTasks();
      if (hadIncompleteTasks && nowAllDone) await requestCelebration();
      hadIncompleteTasks = tasks.length > 0 && tasks.some((item) => item.status !== 'done');
    } catch (error) {
      if (updatedTask) {
        tasks = tasks.map((item) => item._id === task._id ? updatedTask : item);
        hadIncompleteTasks = tasks.length > 0 && tasks.some((item) => item.status !== 'done');
        renderTasks();
        showMessage(element('dashboard-error'), `Task updated, but the latest task list could not be verified. No completion celebration was triggered. ${error.message}`);
      } else {
        control.disabled = false;
        control.checked = task.status === 'done';
        showMessage(element('dashboard-error'), error.message);
      }
      if (error.message.includes('session expired') && authToken === requestToken) showAuth();
    } finally {
      finishTaskMutation();
    }
  }

  async function deleteTask(task, button) {
    const requestToken = authToken;
    button.disabled = true;
    showMessage(element('dashboard-error'), '');
    taskMutations += 1;
    try {
      await TaskFlowAPI.deleteTask(task._id);
      tasks = tasks.filter((item) => item._id !== task._id);
      hadIncompleteTasks = tasks.length > 0 && tasks.some((item) => item.status !== 'done');
      renderTasks();
    } catch (error) {
      button.disabled = false;
      showMessage(element('dashboard-error'), error.message);
      if (error.message.includes('session expired') && authToken === requestToken) showAuth();
    } finally {
      finishTaskMutation();
    }
  }

  themeSelect.addEventListener('change', async () => {
    setTheme(themeSelect.value);
    try {
      await TaskFlowAPI.storageSet({ [THEME_KEY]: themeSelect.value });
    } catch (error) {
      console.error('Unable to save TaskFlow theme:', error.message);
    }
  });

  document.querySelectorAll('.task-tab').forEach((button) => {
    button.addEventListener('click', () => selectTaskTab(button.dataset.taskTab));
  });

  if (sidePanelButton) {
    sidePanelButton.addEventListener('click', () => {
      chrome.sidePanel.open({ windowId: chrome.windows.WINDOW_ID_CURRENT }).catch((error) => {
        const target = dashboardView.hidden ? element('auth-error') : element('dashboard-error');
        showMessage(target, `Could not open the side panel: ${error.message}`);
      });
    });
  }

  if (openDashboardButton) {
    openDashboardButton.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'TASKFLOW_OPEN_DASHBOARD' }).then((result) => {
        if (!result || !result.ok) throw new Error(result && result.error ? result.error : 'Could not open the dashboard.');
      }).catch((error) => {
        const target = dashboardView.hidden ? element('auth-error') : element('dashboard-error');
        showMessage(target, `Could not open the dashboard: ${error.message}`);
      });
    });
  }

  if (sidePanelDashboardButton) {
    sidePanelDashboardButton.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'TASKFLOW_OPEN_DASHBOARD' }).then((result) => {
        if (!result || !result.ok) throw new Error(result && result.error ? result.error : 'Could not open the dashboard.');
      }).catch((error) => {
        showMessage(element('dashboard-error'), `Could not open the dashboard: ${error.message}`);
      });
    });
  }

  if (closeDashboardButton) {
    closeDashboardButton.addEventListener('click', () => {
      closeDashboardButton.disabled = true;
      chrome.tabs.getCurrent((tab) => {
        if (!tab || !Number.isInteger(tab.id)) {
          closeDashboardButton.disabled = false;
          showMessage(element('dashboard-error'), 'Could not identify this dashboard tab.');
          return;
        }
        chrome.runtime.sendMessage({ type: 'TASKFLOW_CLOSE_DASHBOARD', tabId: tab.id }).then((result) => {
          if (!result || !result.ok) throw new Error(result && result.error ? result.error : 'Could not close the dashboard.');
        }).catch((error) => {
          closeDashboardButton.disabled = false;
          showMessage(element('dashboard-error'), `Could not close the dashboard: ${error.message}`);
        });
      });
    });
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (changes[THEME_KEY]) setTheme(changes[THEME_KEY].newValue);
    if (changes[APPEARANCE_KEY]) applyAppearance(changes[APPEARANCE_KEY].newValue);
    if (changes[SETTINGS_KEY]) applySettings(changes[SETTINGS_KEY].newValue);
    if (changes[AUTH_KEY]) {
      const auth = changes[AUTH_KEY].newValue;
      const nextToken = auth && auth.token ? auth.token : null;
      if (nextToken !== authToken) {
        authToken = nextToken;
        authUser = auth && auth.user ? auth.user : null;
        if (authToken) showDashboard(auth.user);
        else showAuth();
      }
    }
    if (changes[TASKS_CHANGED_KEY] && !dashboardView.hidden) {
      if (taskMutations > 0) taskRefreshPending = true;
      else void loadTasks();
    }
  });

  element('auth-switch').addEventListener('click', () => setAuthMode(!registering));

  authForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(authForm);
    const credentials = {
      email: String(data.get('email')).trim(),
      password: String(data.get('password')),
    };
    if (registering) credentials.name = String(data.get('name')).trim();
    showMessage(element('auth-error'), '');
    setBusy(authForm, true);
    try {
      const payload = await TaskFlowAPI.authenticate(
        registering ? '/auth/register' : '/auth/login',
        credentials,
      );
      authToken = payload.token;
      authUser = payload.user || null;
      await TaskFlowAPI.storageSet({ [AUTH_KEY]: { token: payload.token, user: payload.user } });
      authForm.reset();
      showDashboard(payload.user);
    } catch (error) {
      showMessage(element('auth-error'), error.message);
    } finally {
      setBusy(authForm, false);
    }
  });

  taskForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(taskForm);
    const task = {
      title: String(data.get('title')).trim(),
    };
    const description = String(data.get('description') || '').trim();
    const dueDate = String(data.get('dueDate') || '');
    if (description) task.description = description;
    if (dueDate) task.dueDate = dueDate;
    showMessage(element('task-error'), '');
    setBusy(taskForm, true);
    taskMutations += 1;
    const requestToken = authToken;
    try {
      const created = await TaskFlowAPI.createTask(task);
      tasks.unshift(created);
      hadIncompleteTasks = true;
      activeTaskTab = 'todo';
      taskForm.reset();
      renderTasks();
      element('task-title').focus();
    } catch (error) {
      showMessage(element('task-error'), error.message);
      if (error.message.includes('session expired') && authToken === requestToken) showAuth();
    } finally {
      setBusy(taskForm, false);
      finishTaskMutation();
    }
  });

  element('logout-button').addEventListener('click', async () => {
    try {
      await TaskFlowAPI.storageRemove(AUTH_KEY);
      authToken = null;
      authUser = null;
      tasks = [];
      hadIncompleteTasks = false;
      showAuth();
    } catch (error) {
      showMessage(element('dashboard-error'), error.message);
    }
  });

  async function initialize() {
    try {
      const saved = await TaskFlowAPI.storageGet([AUTH_KEY, THEME_KEY, APPEARANCE_KEY, SETTINGS_KEY]);
      setTheme(saved[THEME_KEY]);
      applyAppearance(saved[APPEARANCE_KEY]);
      applySettings(saved[SETTINGS_KEY]);
      const auth = saved[AUTH_KEY];
      authToken = auth && auth.token ? auth.token : null;
      authUser = auth && auth.user ? auth.user : null;
      if (auth && auth.token) {
        showDashboard(auth.user);
      } else {
        showAuth();
      }
    } catch (error) {
      showAuth();
      showMessage(element('auth-error'), `Could not load saved settings: ${error.message}`);
    }
  }

  initialize();
})();
