(() => {
  const API_BASE = 'https://express-mongo-api-sgj4.onrender.com/api';
  const AUTH_KEY = 'taskflowAuth';
  const TASKS_CHANGED_KEY = 'taskflowTasksChanged';

  function storageGet(keys) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.get(keys, (result) => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(result);
      });
    });
  }

  function storageSet(values) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.set(values, () => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve();
      });
    });
  }

  function storageRemove(keys) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.remove(keys, () => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve();
      });
    });
  }

  async function request(path, options = {}) {
    const saved = await storageGet(AUTH_KEY);
    const auth = saved[AUTH_KEY];
    const requestToken = auth && auth.token;
    const headers = new Headers(options.headers || {});
    if (options.body) headers.set('Content-Type', 'application/json');
    if (requestToken) headers.set('Authorization', `Bearer ${requestToken}`);

    let response;
    try {
      response = await fetch(`${API_BASE}${path}`, { ...options, headers });
    } catch (error) {
      throw new Error('Could not reach TaskFlow. Check your connection and try again.');
    }

    if (response.status === 401 && path !== '/auth/login' && path !== '/auth/register') {
      const current = await storageGet(AUTH_KEY);
      const currentToken = current[AUTH_KEY] && current[AUTH_KEY].token;
      if (requestToken && currentToken === requestToken) {
        await storageRemove(AUTH_KEY);
      } else if (currentToken !== requestToken) {
        throw new Error('Your TaskFlow sign-in changed during that request. Please try again.');
      }
      throw new Error('Your session expired. Please sign in again.');
    }
    if (response.status === 204) return null;

    let payload;
    try {
      payload = await response.json();
    } catch (error) {
      throw new Error(`The server returned an unreadable response (${response.status}).`);
    }
    if (!response.ok) {
      const message = payload && (payload.message || payload.error);
      throw new Error(message || `Request failed (${response.status}).`);
    }
    return payload;
  }

  function notifyTasksChanged() {
    return new Promise((resolve, reject) => {
      const signal = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      chrome.storage.local.set({ [TASKS_CHANGED_KEY]: signal }, () => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve();
      });
    });
  }

  function announceTaskChange() {
    void notifyTasksChanged().catch((error) => {
      console.warn('Unable to notify TaskFlow surfaces about a task change:', error.message);
    });
  }

  async function listTasks() {
    const firstPage = await request('/tasks?limit=100&page=1&sort=-createdAt');
    const tasks = firstPage.tasks || [];
    const totalPages = firstPage.pagination && firstPage.pagination.totalPages
      ? firstPage.pagination.totalPages
      : 1;
    for (let page = 2; page <= totalPages; page += 1) {
      const result = await request(`/tasks?limit=100&page=${page}&sort=-createdAt`);
      tasks.push(...(result.tasks || []));
    }
    return tasks;
  }

  async function createTask(task, options = {}) {
    const result = await request('/tasks', {
      method: 'POST',
      body: JSON.stringify(task),
    });
    if (options.notify !== false) announceTaskChange();
    return result.task;
  }

  async function updateTask(id, changes, options = {}) {
    const result = await request(`/tasks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(changes),
    });
    if (options.notify !== false) announceTaskChange();
    return result.task;
  }

  async function deleteTask(id, options = {}) {
    await request(`/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (options.notify !== false) announceTaskChange();
  }

  async function authenticate(path, credentials) {
    return request(path, {
      method: 'POST',
      body: JSON.stringify(credentials),
    });
  }

  globalThis.TaskFlowAPI = {
    authenticate,
    createTask,
    deleteTask,
    listTasks,
    request,
    storageGet,
    storageRemove,
    storageSet,
    notifyTasksChanged,
    tasksChangedKey: TASKS_CHANGED_KEY,
    updateTask,
  };
})();
