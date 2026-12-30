importScripts('api.js');

const SETTINGS_KEY = 'taskflowSettings';
const AUTH_KEY = 'taskflowAuth';
const TASKS_CHANGED_KEY = TaskFlowAPI.tasksChangedKey;
const WIDGET_DISMISSED_TABS_KEY = 'taskflowWidgetDismissedTabs';
const WIDGET_PREFERENCES_KEY = 'taskflowWidgetPreferences';
const CELEBRATION_KEY = 'taskflowLastCelebration';
const DASHBOARD_RETURN_TABS_KEY = 'taskflowDashboardReturnTabs';
const NOTIFIED_DUE_KEY = 'taskflowNotifiedDue';
const DAILY_ALARM = 'taskflow-daily-reminder';
const DUE_PREFIX = 'taskflow-due-';
const WIDGET_SCRIPT_ID = 'taskflow-floating-widget';
const OPTIONAL_SITE_ORIGINS = ['http://*/*', 'https://*/*'];
let celebrationQueue = Promise.resolve();
let configureQueue = Promise.resolve();
let widgetPreferencesQueue = Promise.resolve();
let dashboardOpenQueue = Promise.resolve();

const DEFAULT_SETTINGS = {
  celebrationsEnabled: true,
  dailyReminderEnabled: false,
  dailyReminderTime: '09:00',
  dueDateRemindersEnabled: false,
  widgetMode: 'off',
};
const DEFAULT_WIDGET_PREFERENCES = {
  minimized: false,
  position: null,
  width: 292,
  height: 440,
};

function isWidgetEnabled(settings) {
  return settings.widgetMode === 'floating' || settings.widgetMode === 'both';
}

function isSidePanelEnabled(settings) {
  return settings.widgetMode === 'sidepanel' || settings.widgetMode === 'both';
}

async function getSettings() {
  const saved = await TaskFlowAPI.storageGet(SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS, ...(saved[SETTINGS_KEY] || {}) };
}

function getDashboardUrl() {
  return chrome.runtime.getURL('newtab.html');
}

async function openDashboard(sender) {
  const dashboardUrl = getDashboardUrl();
  const dashboardContexts = await chrome.runtime.getContexts({
    contextTypes: ['TAB'],
    documentUrls: [dashboardUrl],
  });
  const existing = dashboardContexts.find((context) => Number.isInteger(context.tabId) && context.tabId >= 0);
  let returnTabId = sender.tab && sender.tab.id;
  if (returnTabId === undefined || (existing && returnTabId === existing.tabId)) {
    const activeTabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const sourceTab = activeTabs.find((tab) => Number.isInteger(tab.id) && (!existing || tab.id !== existing.tabId));
    returnTabId = sourceTab && sourceTab.id;
  }

  if (existing) {
    if (returnTabId !== undefined && returnTabId !== existing.tabId) {
      const saved = await chrome.storage.session.get(DASHBOARD_RETURN_TABS_KEY);
      const returnTabs = saved[DASHBOARD_RETURN_TABS_KEY] || {};
      returnTabs[String(existing.tabId)] = returnTabId;
      await chrome.storage.session.set({ [DASHBOARD_RETURN_TABS_KEY]: returnTabs });
    }
    if (existing.windowId !== undefined) await chrome.windows.update(existing.windowId, { focused: true });
    await chrome.tabs.update(existing.tabId, { active: true });
    return { ok: true, tabId: existing.tabId, existing: true };
  }

  const dashboardTab = await chrome.tabs.create({ url: dashboardUrl, active: false });
  try {
    if (dashboardTab.id !== undefined && returnTabId !== undefined) {
      const saved = await chrome.storage.session.get(DASHBOARD_RETURN_TABS_KEY);
      const returnTabs = saved[DASHBOARD_RETURN_TABS_KEY] || {};
      returnTabs[String(dashboardTab.id)] = returnTabId;
      await chrome.storage.session.set({ [DASHBOARD_RETURN_TABS_KEY]: returnTabs });
    }
    if (dashboardTab.windowId !== undefined) await chrome.windows.update(dashboardTab.windowId, { focused: true });
    if (dashboardTab.id !== undefined) await chrome.tabs.update(dashboardTab.id, { active: true });
  } catch (error) {
    if (dashboardTab.id !== undefined) await chrome.tabs.remove(dashboardTab.id);
    throw error;
  }
  return { ok: true, tabId: dashboardTab.id, existing: false };
}

function queueOpenDashboard(sender) {
  const result = dashboardOpenQueue.catch(() => undefined).then(() => openDashboard(sender));
  dashboardOpenQueue = result.then(() => undefined, () => undefined);
  return result;
}

async function closeDashboard(message, sender) {
  const dashboardTabId = sender.tab && sender.tab.id !== undefined ? sender.tab.id : message.tabId;
  const dashboardUrl = getDashboardUrl();
  if (dashboardTabId === undefined || !sender.url || !sender.url.startsWith(dashboardUrl)) {
    throw new Error('Only a TaskFlow dashboard tab can be closed this way.');
  }
  const dashboardContexts = await chrome.runtime.getContexts({
    contextTypes: ['TAB'],
    documentUrls: [dashboardUrl],
  });
  if (!dashboardContexts.some((context) => context.tabId === dashboardTabId)) {
    throw new Error('Only a TaskFlow dashboard tab can be closed this way.');
  }

  const saved = await chrome.storage.session.get(DASHBOARD_RETURN_TABS_KEY);
  const returnTabs = saved[DASHBOARD_RETURN_TABS_KEY] || {};
  const returnTabId = returnTabs[String(dashboardTabId)];
  delete returnTabs[String(dashboardTabId)];
  await chrome.storage.session.set({ [DASHBOARD_RETURN_TABS_KEY]: returnTabs });

  if (Number.isInteger(returnTabId) && returnTabId !== dashboardTabId) {
    try {
      const previousTab = await chrome.tabs.get(returnTabId);
      if (previousTab.windowId !== undefined) await chrome.windows.update(previousTab.windowId, { focused: true });
      await chrome.tabs.update(returnTabId, { active: true });
    } catch (error) {
      if (!/no tab with id/i.test(error.message || '')) throw error;
    }
  }
  await chrome.tabs.remove(dashboardTabId);
  return { ok: true };
}

function getLocalDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function parseReminderTime(value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value || '');
  if (!match) return { hour: 9, minute: 0 };
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

function taskDueDate(value) {
  if (typeof value === 'string') {
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (dateOnly) return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
  }
  return new Date(value);
}

function nextReminderTime(time) {
  const { hour, minute } = parseReminderTime(time);
  const target = new Date();
  target.setHours(hour, minute, 0, 0);
  if (target.getTime() <= Date.now()) target.setDate(target.getDate() + 1);
  return target.getTime();
}

async function clearReminderAlarms() {
  const alarms = await chrome.alarms.getAll();
  await Promise.all(alarms
    .filter((alarm) => alarm.name === DAILY_ALARM || alarm.name.startsWith(DUE_PREFIX))
    .map((alarm) => chrome.alarms.clear(alarm.name)));
}

async function clearDismissedWidgetTabs() {
  await chrome.storage.session.remove(WIDGET_DISMISSED_TABS_KEY);
}

async function syncReminderAlarms(settings) {
  await clearReminderAlarms();
  const authData = await TaskFlowAPI.storageGet(AUTH_KEY);
  if (!authData[AUTH_KEY] || !authData[AUTH_KEY].token) return;

  if (settings.dailyReminderEnabled) {
    await chrome.alarms.create(DAILY_ALARM, { when: nextReminderTime(settings.dailyReminderTime) });
  }

  if (!settings.dueDateRemindersEnabled) return;
  const tasks = await TaskFlowAPI.listTasks();
  const savedDueNotifications = await TaskFlowAPI.storageGet(NOTIFIED_DUE_KEY);
  const notified = savedDueNotifications[NOTIFIED_DUE_KEY] || {};
  const { hour, minute } = parseReminderTime(settings.dailyReminderTime);
  const now = Date.now();
  const dueTasks = tasks.filter((task) => task.status !== 'done' && task.dueDate);
  await Promise.all(dueTasks.map(async (task) => {
    const due = taskDueDate(task.dueDate);
    if (Number.isNaN(due.getTime())) return;
    const dateKey = getLocalDateKey(due);
    if (notified[`${task._id}-${dateKey}`]) return;
    const dueAt = new Date(due.getFullYear(), due.getMonth(), due.getDate(), hour, minute, 0, 0);
    const name = `${DUE_PREFIX}${task._id}-${dateKey}`;
    if (dueAt.getTime() <= now) {
      if (getLocalDateKey(due) !== getLocalDateKey(new Date(now))) return;
      dueAt.setTime(now + 5000);
    }
    await chrome.alarms.create(name, { when: dueAt.getTime() });
  }));
}

async function configureExtensions() {
  const settings = await getSettings();
  await chrome.sidePanel.setOptions({
    path: 'sidepanel.html',
    enabled: isSidePanelEnabled(settings),
  });

  const hasSiteAccess = await chrome.permissions.contains({ origins: OPTIONAL_SITE_ORIGINS });
  if (isWidgetEnabled(settings) && hasSiteAccess) {
    const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [WIDGET_SCRIPT_ID] });
    if (registered.length === 0) {
      await chrome.scripting.registerContentScripts([{
        id: WIDGET_SCRIPT_ID,
        matches: OPTIONAL_SITE_ORIGINS,
        js: ['widget-content.js'],
        runAt: 'document_idle',
        allFrames: false,
        persistAcrossSessions: true,
      }]);
    }
    const tabs = await chrome.tabs.query({});
    await Promise.all(tabs
      .filter((tab) => tab.id !== undefined && /^https?:\/\//i.test(tab.url || ''))
      .map((tab) => chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['widget-content.js'],
      }).catch(() => undefined)));
  } else {
    const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [WIDGET_SCRIPT_ID] });
    if (registered.length > 0) {
      await chrome.scripting.unregisterContentScripts({ ids: [WIDGET_SCRIPT_ID] });
    }
    const tabs = await chrome.tabs.query({});
    await Promise.all(tabs
      .filter((tab) => tab.id !== undefined)
      .map((tab) => chrome.tabs.sendMessage(tab.id, { type: 'TASKFLOW_WIDGET_REMOVE' }).catch(() => undefined)));
    if (!isWidgetEnabled(settings) && hasSiteAccess) {
      await chrome.permissions.remove({ origins: OPTIONAL_SITE_ORIGINS });
    }
  }

  await syncReminderAlarms(settings);
}

function queueConfigure() {
  configureQueue = configureQueue
    .catch(() => undefined)
    .then(() => configureExtensions());
  return configureQueue;
}

async function broadcastWidgetRefresh() {
  const tabs = await chrome.tabs.query({});
  await Promise.all(tabs
    .filter((tab) => tab.id !== undefined && /^https?:\/\//i.test(tab.url || ''))
    .map((tab) => chrome.tabs.sendMessage(tab.id, { type: 'TASKFLOW_WIDGET_REFRESH' }).catch(() => undefined)));
}

function refreshAfterBackgroundTaskChange() {
  void TaskFlowAPI.notifyTasksChanged().catch((error) => {
    console.error('TaskFlow task refresh signal failed:', error.message);
  });
}

async function createNotification(id, title, message) {
  await chrome.notifications.create(id, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icon-128.png'),
    title,
    message,
    priority: 1,
  });
}

async function refreshDueAlarm(name) {
  const match = new RegExp(`^${DUE_PREFIX}([a-f\\d]{24})-(\\d{4}-\\d{2}-\\d{2})$`, 'i').exec(name);
  if (!match) return;
  const [, taskId, dateKey] = match;
  const settings = await getSettings();
  if (!settings.dueDateRemindersEnabled) return;
  const authData = await TaskFlowAPI.storageGet(AUTH_KEY);
  if (!authData[AUTH_KEY] || !authData[AUTH_KEY].token) return;
  const tasks = await TaskFlowAPI.listTasks();
  const task = tasks.find((item) => item._id === taskId);
  if (!task || task.status === 'done' || !task.dueDate) return;
  const dueDate = taskDueDate(task.dueDate);
  if (Number.isNaN(dueDate.getTime())) return;
  if (getLocalDateKey(dueDate) !== dateKey) {
    await queueConfigure();
    return;
  }

  const saved = await TaskFlowAPI.storageGet(NOTIFIED_DUE_KEY);
  const notified = saved[NOTIFIED_DUE_KEY] || {};
  const notificationKey = `${taskId}-${dateKey}`;
  if (notified[notificationKey]) return;
  notified[notificationKey] = Date.now();
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  Object.keys(notified).forEach((key) => {
    if (notified[key] < cutoff) delete notified[key];
  });
  await TaskFlowAPI.storageSet({ [NOTIFIED_DUE_KEY]: notified });
  await createNotification(`taskflow-due-${notificationKey}`, 'TaskFlow reminder', `${task.title} is due today.`);
}

async function handleAlarm(alarm) {
  if (alarm.name === DAILY_ALARM) {
    const settings = await getSettings();
    const authData = await TaskFlowAPI.storageGet(AUTH_KEY);
    if (settings.dailyReminderEnabled && authData[AUTH_KEY] && authData[AUTH_KEY].token) {
      await chrome.alarms.create(DAILY_ALARM, { when: nextReminderTime(settings.dailyReminderTime) });
      await createNotification('taskflow-daily', 'A gentle TaskFlow reminder', 'Take a moment to check in on your tasks.');
    }
    return;
  }
  if (alarm.name.startsWith(DUE_PREFIX)) await refreshDueAlarm(alarm.name);
}

async function getWidgetTasks() {
  await requireWidgetAuth();
  const tasks = await TaskFlowAPI.listTasks();
  return tasks.map((task) => ({
    _id: task._id,
    title: task.title,
    description: task.description,
    status: task.status,
    dueDate: task.dueDate,
    tags: task.tags || [],
  }));
}

async function requireWidgetAuth() {
  const saved = await TaskFlowAPI.storageGet(AUTH_KEY);
  if (!saved[AUTH_KEY] || !saved[AUTH_KEY].token) {
    const error = new Error('Sign in to TaskFlow to view and manage your tasks.');
    error.code = 'AUTH_REQUIRED';
    throw error;
  }
}

function widgetError(error) {
  const message = error && error.message ? error.message : 'TaskFlow could not complete that request.';
  const authRequired = (error && error.code === 'AUTH_REQUIRED')
    || /session expired|authentication required|\b401\b/i.test(message);
  return {
    ok: false,
    code: authRequired ? 'AUTH_REQUIRED' : 'REQUEST_FAILED',
    error: authRequired ? 'Your TaskFlow session expired. Sign in again to continue.' : message,
  };
}

async function canShowWidget(tabId) {
  if (tabId === undefined) return false;
  const settings = await getSettings();
  if (!isWidgetEnabled(settings)) return false;
  const saved = await chrome.storage.session.get(WIDGET_DISMISSED_TABS_KEY);
  const dismissed = saved[WIDGET_DISMISSED_TABS_KEY] || {};
  return dismissed[String(tabId)] !== true;
}

async function dismissWidget(tabId) {
  if (tabId === undefined) throw new Error('Could not identify the current browser tab.');
  const saved = await chrome.storage.session.get(WIDGET_DISMISSED_TABS_KEY);
  const dismissed = saved[WIDGET_DISMISSED_TABS_KEY] || {};
  dismissed[String(tabId)] = true;
  await chrome.storage.session.set({ [WIDGET_DISMISSED_TABS_KEY]: dismissed });
}

function updateWidgetPreferences(patch) {
  const validPatch = {};
  if (typeof patch.minimized === 'boolean') validPatch.minimized = patch.minimized;
  if (patch.position && Number.isFinite(patch.position.left) && Number.isFinite(patch.position.top)) {
    validPatch.position = {
      left: Math.max(0, patch.position.left),
      top: Math.max(0, patch.position.top),
    };
  }
  if (Number.isFinite(patch.width)) {
    validPatch.width = Math.round(Math.max(280, Math.min(720, patch.width)));
  }
  if (Number.isFinite(patch.height)) {
    validPatch.height = Math.round(Math.max(260, Math.min(800, patch.height)));
  }
  if (Object.keys(validPatch).length === 0) {
    return Promise.reject(new Error('Invalid widget preferences.'));
  }
  widgetPreferencesQueue = widgetPreferencesQueue
    .catch(() => undefined)
    .then(async () => {
      const saved = await TaskFlowAPI.storageGet(WIDGET_PREFERENCES_KEY);
      const preferences = {
        ...DEFAULT_WIDGET_PREFERENCES,
        ...(saved.taskflowWidgetPreferences || {}),
        ...validPatch,
      };
      await TaskFlowAPI.storageSet({ [WIDGET_PREFERENCES_KEY]: preferences });
      return preferences;
    });
  return widgetPreferencesQueue;
}

function handleCelebration(message) {
  celebrationQueue = celebrationQueue.catch(() => false).then(async () => {
    const settings = await getSettings();
    if (!settings.celebrationsEnabled || !Array.isArray(message.tasks) || message.tasks.length === 0) return false;
    if (message.tasks.some((task) => task.status !== 'done')) return false;
    const authData = await TaskFlowAPI.storageGet(AUTH_KEY);
    const user = authData[AUTH_KEY] && authData[AUTH_KEY].user;
    const userId = user && (user._id || user.id || user.email);
    if (!userId) return false;
    const currentTasks = await TaskFlowAPI.listTasks();
    if (currentTasks.length === 0 || currentTasks.some((task) => task.status !== 'done')) return false;
    const version = currentTasks
      .map((task) => `${task._id}:${task.updatedAt || ''}`)
      .sort()
      .join('|');
    const key = `${userId}:${version}`;
    const saved = await TaskFlowAPI.storageGet(CELEBRATION_KEY);
    if (saved[CELEBRATION_KEY] === key) return false;
    await TaskFlowAPI.storageSet({ [CELEBRATION_KEY]: key });
    return true;
  });
  return celebrationQueue;
}

chrome.runtime.onInstalled.addListener(() => {
  void queueConfigure().catch((error) => console.error('TaskFlow configuration failed:', error.message));
});
chrome.runtime.onStartup.addListener(() => {
  void queueConfigure().catch((error) => console.error('TaskFlow configuration failed:', error.message));
});
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;
  const settingsChanged = Boolean(changes[SETTINGS_KEY]);
  const authChanged = Boolean(changes[AUTH_KEY]);
  const tasksChanged = Boolean(changes[TASKS_CHANGED_KEY]);
  let resetDismissals = Promise.resolve();
  if (settingsChanged) {
    const previous = { ...DEFAULT_SETTINGS, ...(changes[SETTINGS_KEY].oldValue || {}) };
    const next = { ...DEFAULT_SETTINGS, ...(changes[SETTINGS_KEY].newValue || {}) };
    if (!isWidgetEnabled(next) || (!isWidgetEnabled(previous) && isWidgetEnabled(next))) {
      resetDismissals = clearDismissedWidgetTabs();
    }
  }
  if (settingsChanged || authChanged || tasksChanged) {
    let update = resetDismissals;
    if (settingsChanged || authChanged) {
      update = resetDismissals
      .catch((error) => console.error('TaskFlow widget state update failed:', error.message))
        .then(() => queueConfigure());
    }
    void update
      .then(() => tasksChanged ? broadcastWidgetRefresh() : undefined)
      .catch((error) => console.error('TaskFlow widget update failed:', error.message));
  }
});
chrome.tabs.onRemoved.addListener((tabId) => {
  void (async () => {
    const saved = await chrome.storage.session.get([WIDGET_DISMISSED_TABS_KEY, DASHBOARD_RETURN_TABS_KEY]);
    const dismissed = saved[WIDGET_DISMISSED_TABS_KEY] || {};
    const returnTabs = saved[DASHBOARD_RETURN_TABS_KEY] || {};
    let changed = false;
    if (Object.prototype.hasOwnProperty.call(dismissed, String(tabId))) {
      delete dismissed[String(tabId)];
      changed = true;
    }
    if (Object.prototype.hasOwnProperty.call(returnTabs, String(tabId))) {
      delete returnTabs[String(tabId)];
      changed = true;
    }
    if (changed) {
      await chrome.storage.session.set({
        [WIDGET_DISMISSED_TABS_KEY]: dismissed,
        [DASHBOARD_RETURN_TABS_KEY]: returnTabs,
      });
    }
  })().catch((error) => console.error('TaskFlow tab state cleanup failed:', error.message));
});
chrome.permissions.onRemoved.addListener((removed) => {
  if (!removed.origins || !removed.origins.some((origin) => OPTIONAL_SITE_ORIGINS.includes(origin))) return;
  void (async () => {
    const settings = await getSettings();
    if (!isWidgetEnabled(settings)) return;
    settings.widgetMode = settings.widgetMode === 'both' ? 'sidepanel' : 'off';
    await TaskFlowAPI.storageSet({ [SETTINGS_KEY]: settings });
  })().catch((error) => console.error('TaskFlow site permission update failed:', error.message));
});
chrome.alarms.onAlarm.addListener((alarm) => {
  void handleAlarm(alarm).catch((error) => console.error('TaskFlow reminder failed:', error.message));
});
chrome.notifications.onClicked.addListener(() => {
  void chrome.tabs.create({ url: chrome.runtime.getURL('newtab.html') });
});
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') return false;
  if (message.type === 'TASKFLOW_WIDGET_CAN_SHOW') {
    void canShowWidget(sender.tab && sender.tab.id)
      .then((show) => sendResponse({ show }))
      .catch((error) => sendResponse({ show: false, error: error.message }));
    return true;
  }
  if (message.type === 'TASKFLOW_WIDGET_DISMISS') {
    void dismissWidget(sender.tab && sender.tab.id)
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message.type === 'TASKFLOW_WIDGET_UPDATE_PREFERENCES') {
    void updateWidgetPreferences(message.patch || {})
      .then((preferences) => sendResponse({ ok: true, preferences }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message.type === 'TASKFLOW_OPEN_DASHBOARD') {
    void queueOpenDashboard(sender)
      .then(sendResponse)
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message.type === 'TASKFLOW_CLOSE_DASHBOARD') {
    void closeDashboard(message, sender)
      .then(sendResponse)
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message.type === 'TASKFLOW_OPEN_LOGIN') {
    void chrome.tabs.create({ url: chrome.runtime.getURL('newtab.html') })
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message.type === 'TASKFLOW_TASKS_CHANGED') {
    void broadcastWidgetRefresh()
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message.type === 'TASKFLOW_APPLY_SETTINGS') {
    void queueConfigure().then(() => sendResponse({ ok: true })).catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message.type === 'TASKFLOW_CELEBRATE') {
    void handleCelebration(message)
      .then((celebrate) => sendResponse({ ok: true, celebrate }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message.type === 'TASKFLOW_WIDGET_GET_TASKS') {
    void getWidgetTasks()
      .then((tasks) => sendResponse({ ok: true, tasks }))
      .catch((error) => sendResponse(widgetError(error)));
    return true;
  }
  if (message.type === 'TASKFLOW_WIDGET_CREATE_TASK') {
    const title = typeof message.title === 'string' ? message.title.trim() : '';
    if (!title || title.length > 100) {
      sendResponse({ ok: false, error: 'Enter a task title up to 100 characters.' });
      return false;
    }
    void TaskFlowAPI.createTask({ title }, { notify: false })
      .then((task) => {
        refreshAfterBackgroundTaskChange();
        sendResponse({ ok: true, task: { _id: task._id, title: task.title, status: task.status } });
      })
      .catch((error) => sendResponse(widgetError(error)));
    return true;
  }
  if (message.type === 'TASKFLOW_WIDGET_COMPLETE_TASK') {
    if (typeof message.id !== 'string') {
      sendResponse({ ok: false, error: 'Invalid task.' });
      return false;
    }
    if (typeof message.completed !== 'boolean') {
      sendResponse({ ok: false, error: 'Invalid completion state.' });
      return false;
    }
    const nextStatus = message.completed ? 'done' : 'todo';
    void TaskFlowAPI.updateTask(message.id, { status: nextStatus }, { notify: false })
      .then(async () => {
        refreshAfterBackgroundTaskChange();
        const tasks = await TaskFlowAPI.listTasks();
        const celebrate = nextStatus === 'done' && await handleCelebration({ tasks });
        sendResponse({ ok: true, celebrate });
      })
      .catch((error) => sendResponse(widgetError(error)));
    return true;
  }
  if (message.type === 'TASKFLOW_WIDGET_DELETE_TASK') {
    if (typeof message.id !== 'string') {
      sendResponse({ ok: false, error: 'Invalid task.' });
      return false;
    }
    void TaskFlowAPI.deleteTask(message.id, { notify: false })
      .then(() => {
        refreshAfterBackgroundTaskChange();
        sendResponse({ ok: true });
      })
      .catch((error) => sendResponse(widgetError(error)));
    return true;
  }
  return false;
});
