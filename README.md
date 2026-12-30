# TaskFlow

TaskFlow is a personal task manager with a Chrome extension, an Express API, and a React + Vite frontend starter. The extension includes a toolbar popup, a full dashboard tab, a Chrome side panel, and an optional floating widget for websites.

## Features

- Create an account, sign in, and manage tasks through the TaskFlow API.
- Create, edit, complete, and delete tasks, with separate **To Do** and **Completed** tabs.
- Choose Bear, Flowers, Classic, or Dark; customise colours, fonts, reminders, and widget behaviour.
- Resize and reposition the floating widget; its size and position are saved.
- Use task reminders and completion celebrations.
- Keep Chrome's native New Tab page unchanged.

No product screenshots are currently included in this repository.

## Install the Chrome extension

### Install from GitHub

1. Open the [TaskFlow GitHub repository](https://github.com/BRINDAU16/express-mongo-api).
2. Select **Code > Download ZIP**, then extract the downloaded repository.
3. In Chrome, open `chrome://extensions` and enable **Developer mode**.
4. Select **Load unpacked** and choose the extracted `extension` folder (the folder containing `manifest.json`).
5. Pin TaskFlow from Chrome's Extensions menu to keep its toolbar button handy.

When a versioned release is available, you can instead download its `TaskFlow-vX.Y.Z.zip` asset from the repository's **Releases** page. Extract it and load the extracted folder containing `manifest.json`.

### First use

1. Select the TaskFlow toolbar icon to open the compact popup.
2. Choose **Register** to create an account, or **Login** if you already have one.
3. After signing in, add tasks and switch between **To Do** and **Completed**.
4. Use **Dashboard** in the popup to open the full dashboard in a tab.
5. Open extension settings to choose a theme, configure reminders, and enable the side panel or floating widget.
6. To use the side panel, open it from Chrome's side-panel controls after enabling it in TaskFlow settings. The floating widget can be enabled for websites where you grant the requested site access.

The extension uses the deployed TaskFlow API by default, so no backend setup is needed for normal use. The first request may take longer if the hosting service has been idle. Chrome restricts extensions on pages such as `chrome://` pages and the Chrome Web Store; the floating widget cannot run there.

## Get updates

Watch the repository or check its **Releases** page for new versions. For an unpacked installation, download and extract the updated source or release ZIP, then open `chrome://extensions` and select **Reload** for TaskFlow after replacing the extension files. Chrome does not automatically update an unpacked extension from GitHub. If you changed the local API setting, reapply that change to the new files before reloading.

## Use a local backend (optional)

The extension is configured for the deployed API at `https://express-mongo-api-sgj4.onrender.com/api`. To point it at a local backend, edit `extension/api.js` and set `API_BASE` to `http://localhost:5000/api`. The manifest already permits that local host. Save the change and select **Reload** for TaskFlow at `chrome://extensions`.

### Backend prerequisites

- Node.js 20 or newer and npm.
- MongoDB locally, or a MongoDB Atlas account.
- Git.

Clone the repository and install backend dependencies:

```sh
git clone https://github.com/BRINDAU16/express-mongo-api.git
cd express-mongo-api
npm ci
```

Create a local environment file from the placeholder example:

```powershell
Copy-Item .env.example .env
```

On macOS or Linux, run `cp .env.example .env`. Update `.env` on your own computer; never commit or share its values. Set `MONGO_URI` to your local MongoDB connection string or an Atlas connection string. For Atlas, create a database user and allow the backend computer's IP address in **Network Access**. Set `JWT_SECRET` to a long, unique private value.

The example lists `NODE_ENV`, `PORT`, `MONGO_URI`, `JWT_SECRET`, and `JWT_EXPIRES_IN`. The server defaults to port `5000`.

Run the backend:

```sh
npm run dev
```

The local API is available at `http://localhost:5000`; `http://localhost:5000/health` provides a health check. Use `npm start` to run without the development file watcher, and `npm test` to run the backend test suite.

## Frontend starter (optional)

The `frontend` folder is a separate Vite/React starter. Its current task interactions use local frontend state and are not connected to the Express API.

```sh
cd frontend
npm install
npm run dev
```

Use the local URL printed by Vite. Run `npm run build` for a production build or `npm run lint` for ESLint.

## Permissions and privacy

The extension requests Chrome's `storage`, `alarms`, `notifications`, `scripting`, and `sidePanel` permissions. It contacts the deployed TaskFlow API and can optionally request access to websites for the floating widget. Grant website access only where you want the widget to run. The extension stores its signed-in session and preferences in Chrome's local extension storage; do not share exported browser data or account credentials.

## Troubleshooting

- **The extension does not appear:** Confirm that Developer mode is enabled and that you loaded the folder containing `manifest.json`. Check `chrome://extensions` for an error, then reload TaskFlow.
- **The API is unavailable:** Check your internet connection. If using the local backend, confirm it is running on port `5000` and that `extension/api.js` points to `http://localhost:5000/api`. A hosted service may take a little time to wake up.
- **Login or task actions fail:** Check that the account credentials are correct and sign in again if the saved session expired. For a local backend, check its terminal output and MongoDB connection.
- **The floating widget is missing:** Enable floating mode in TaskFlow settings and grant site access when Chrome asks. Refresh the website after granting access.
- **The side panel is unavailable:** Enable side-panel mode in TaskFlow settings, then open the panel using Chrome's side-panel controls.
- **Changes do not show up:** Select **Reload** for TaskFlow at `chrome://extensions`; refresh any website where the floating widget should appear.

## Repository hygiene

`.env.example` contains placeholders only. Keep real environment values in the ignored `.env` file. `.gitignore` excludes environment files, dependencies, logs, build output, and ZIP archives. Never commit JWTs, database credentials, tokens, or generated files.
