# TaskFlow

TaskFlow is a personal task manager with a Node.js/Express API, a React + Vite frontend starter, and a Chrome Manifest V3 extension. The extension includes a toolbar popup, a full dashboard tab, a Chrome side panel, and an optional floating widget for websites.

## Features

- Register, sign in, and manage tasks through the Express API.
- Create, complete, and delete tasks in the extension, with separate To Do and Completed views.
- Use four themes, appearance settings, reminders, and task-completion celebrations.
- Choose To Do and Completed task tabs in the popup, dashboard, side panel, and floating widget.
- Enable the floating widget or side panel from extension settings.

No product screenshots are currently included in the repository.

## Prerequisites

- Node.js 20 or newer and npm.
- Git.
- MongoDB, either a local installation or a MongoDB Atlas account.
- Google Chrome to load and use the extension.

## Get the project

```sh
git clone https://github.com/BRINDAU16/express-mongo-api.git
cd express-mongo-api
```

## Configure MongoDB and the backend

Install the backend dependencies:

```sh
npm ci
```

Create a local environment file from the safe example:

```powershell
Copy-Item .env.example .env
```

On macOS or Linux, use `cp .env.example .env` instead. Edit `.env` on your computer; never commit it or share its values.

The example uses a local MongoDB URI. To use MongoDB Atlas instead:

1. Create a cluster and a database user in Atlas.
2. In **Network Access**, allow the IP address of the computer running the backend. Avoid opening database access to every IP address unless you understand the security implications.
3. Copy the application connection string from Atlas and put it in `MONGO_URI` in `.env`. Replace its username, password, and database name locally; do not put real credentials in source files.
4. Set `JWT_SECRET` in `.env` to a long, unique random value. Keep it private.

The available example variables are `NODE_ENV`, `PORT`, `MONGO_URI`, `JWT_SECRET`, and `JWT_EXPIRES_IN`. The server defaults to port `5000`.

Start the backend:

```sh
npm run dev
```

The API should be available at `http://localhost:5000`; check `http://localhost:5000/health` for a health response. `npm start` starts the server without the development file watcher. The backend tests can be run with `npm test`.

## Run the frontend starter

The `frontend` directory is a Vite/React starter. Its current task interactions use local frontend state; they are not connected to the Express API.

```sh
cd frontend
npm install
npm run dev
```

Use the local URL printed by Vite. To create and check a production build, run `npm run build`; `npm run lint` runs ESLint.

## Install the Chrome extension

1. Open `chrome://extensions` in Chrome and enable **Developer mode**.
2. Select **Load unpacked** and choose this repository's `extension` folder.
3. Pin TaskFlow from Chrome's Extensions menu to access its toolbar popup.
4. Open **Settings** in the extension to configure the theme, reminders, and optional widget modes.

The extension uses the Chrome `storage`, `alarms`, `notifications`, `scripting`, and `sidePanel` permissions. It contacts the configured API host. When the floating widget is enabled, Chrome asks for optional access to websites; grant only the access you want to use. Chrome internal pages and the Chrome Web Store do not allow content-script widgets.

The toolbar popup is available from the extension icon. **Open dashboard** opens the full dashboard in a tab. The extension does not replace Chrome's native New Tab page.

## Connect the extension to a local backend

By default, the extension uses the deployed TaskFlow API. To use the backend running on your computer:

1. Open `extension/api.js` and set `API_BASE` to `http://localhost:5000/api`.
2. Confirm that `extension/manifest.json` includes the `http://localhost:5000/*` host permission.
3. Save the files, then select **Reload** for TaskFlow on `chrome://extensions`.
4. Open the extension and register or sign in against your local backend.

The local API URL is a development setting; do not commit private credentials or tokens. The backend's current CORS configuration allows requests by default unless `CORS_ORIGIN` is set.

## Use the deployed backend

The extension is configured to use `https://express-mongo-api-sgj4.onrender.com/api` by default. Load or reload the unpacked extension, then register or sign in. The first request to a hosted service may take longer if its hosting plan has been idle.

## Troubleshooting

- **Cannot reach the API:** Check that the backend is running, the API base URL is correct, and the extension has permission for that host. For a local backend, make sure it is listening on port `5000`.
- **MongoDB connection fails:** Verify `MONGO_URI`, the Atlas database user's credentials, and the Atlas network access list. Restart the backend after changing `.env`.
- **Sign-in or task requests fail:** Check the backend terminal and the extension's service-worker console at `chrome://extensions`. Sign in again if the saved session has expired.
- **Floating widget is missing:** Enable a floating mode in extension Settings and grant the requested website access. The widget cannot run on restricted Chrome pages.
- **Extension changes do not appear:** Reload the extension from `chrome://extensions`, then refresh the page where the widget should appear.

## API routes used by the extension

The backend exposes `/api/auth/register`, `/api/auth/login`, and authenticated `/api/auth/me` authentication routes. Authenticated task routes include `GET` and `POST /api/tasks`, `GET`, `PATCH`, and `DELETE /api/tasks/:id`, plus `GET /api/tasks/stats`. The health check is `GET /health`.

## Repository hygiene

`.env.example` contains placeholders only. Put real environment values in the ignored `.env` file, and do not commit JWTs, database credentials, tokens, dependency folders, or generated build output.
