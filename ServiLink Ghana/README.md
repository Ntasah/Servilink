# ServiLink Ghana — Complete Starter Application

A centrally managed home and local services connection platform. Customers submit a request without creating an account. Only authorised administrators can register professionals, review requests, find matching nearby professionals, manually select one, and record customer callbacks.

## Important design rules

- No public professional registration.
- No customer account required.
- Only authenticated administrators can create, edit, verify, suspend and manage professionals.
- Administrators manually choose professionals. The system only filters matching verified, available professionals by skill and region and sorts by distance when coordinates exist.
- The app sets a callback deadline ten minutes after request submission and flags overdue requests. Staff must actually make the call; the app cannot guarantee human response.
- SMS is optional until a Ghana-compatible provider account and credentials are configured.
- SQLite is the live database. Excel exports are provided for reporting and backup workflows. Do not use an Excel workbook as the live multi-user database.

## Requirements

- Windows 10/11, macOS or Linux
- Node.js 20 or newer (includes npm)
- Internet connection for first-time package installation
- A modern browser

## Run locally (Windows)

1. Install Node.js LTS from https://nodejs.org/ . Restart your terminal after installation.
2. Extract the ZIP file to a normal folder, for example `C:\ServiLink_Ghana`.
3. Open the extracted folder.
4. In File Explorer, click the address bar, type `cmd`, and press Enter. This opens Command Prompt in the project folder.
5. Run:
   ```bash
   npm install
   ```
   Wait for installation to finish. This version uses a WebAssembly SQLite engine and does not require Visual Studio C++ build tools or native SQLite compilation.
6. Copy `.env.example` to a new file named `.env`.
7. Open `.env` and set:
   - `SESSION_SECRET` to a long random secret (at least 32 characters).
   - `ADMIN_EMAIL` to your own admin email.
   - `ADMIN_PASSWORD` to a unique password of at least 12 characters.
   - `APP_BASE_URL=http://localhost:3000`
8. Create the administrator (the admin table is created by this command; the rest of the database is initialised when the server starts):
   ```bash
   npm run seed-admin
   ```
9. Start the app:
   ```bash
   npm start
   ```
10. Open `http://localhost:3000` for the customer website.
11. Open `http://localhost:3000/admin` for the administrator login.
12. Sign in with the email and password configured in `.env`.

## Run in development mode

```bash
npm run dev
```

## First setup checklist

1. Sign in to `/admin`.
2. Open Professionals → Add professional.
3. Enter only people you have personally contacted and checked.
4. Set verification to `verified` only after checking identity, skill, references and relevant qualifications.
5. Set availability accurately.
6. Add the professional's region, city, community and service areas.
7. Add coordinates if known. They enable distance sorting. Without coordinates, matching professionals are still listed by location fields.
8. Submit a test request from the public site.
9. Open the request in Admin → Service requests.
10. Review matches, select a professional manually, call the customer and record the callback.
11. Update the request status as the service progresses.

## SMS configuration

The project stores every SMS attempt in the notifications table. With no provider configured, requests still work and the on-screen confirmation is shown; the SMS attempt is recorded as `not_configured`.

The included optional Hubtel adapter is a starting integration. Before production use:
1. Obtain an SMS account and API credentials directly from Hubtel.
2. Confirm the current API endpoint, authentication method, sender ID approval and Ghana delivery rules with Hubtel documentation/support.
3. Put credentials in `.env` (never in frontend JavaScript).
4. Set `SMS_PROVIDER=hubtel`, `HUBTEL_CLIENT_ID`, `HUBTEL_CLIENT_SECRET`, and an approved `HUBTEL_SENDER_ID`.
5. Test with numbers you control and inspect the notifications table/provider response.
6. Confirm delivery receipts and account balance with the provider. A successful HTTP response is not proof that a handset received the SMS.

SMS providers can change API specifications. Verify the endpoint and parameters against your active Hubtel account before relying on it for customer promises.

## Production deployment

Do not expose the local development server directly to the public internet. For production:

1. Choose a Node.js hosting provider that supports persistent storage or attach a managed persistent volume.
2. Deploy the project using Node.js 20+.
3. Set `NODE_ENV=production`, `PORT`, `APP_BASE_URL`, a unique `SESSION_SECRET`, and database path in the hosting environment variables.
4. Run `npm install --omit=dev`.
5. Run `npm run seed-admin` once to create the first administrator. Do not leave the sample credentials in place.
6. Configure HTTPS at the hosting provider/reverse proxy. Secure session cookies are enabled in production.
7. Ensure the `data/` directory is on persistent storage and is included in encrypted backups.
8. Test login, request submission, SMS, manual matching, Excel export, logout and backup restoration.
9. Restrict server/database access to authorised operators.
10. Establish a privacy notice, retention schedule, incident process and compliance review under Ghana's applicable data protection requirements before launch.

For higher traffic or multiple server instances, move from local SQLite to managed PostgreSQL with PostGIS and a shared session store. SQLite is appropriate for a modest initial deployment on one persistent server, not a multi-instance horizontally scaled deployment.

## Excel exports

After signing in:
- Service requests → Export Excel
- Professionals → Export Excel

These download `.xlsx` reports. Keep exported files private because they contain customer phone numbers and professional contact details. Do not email or share them publicly.

## Main folders

```text
ServiLink_Ghana/
  server.js
  package.json
  .env.example
  README.md
  database/
    schema.sql
  scripts/
    create-admin.js
  public/
    index.html
    app.js
    styles.css
    admin.html
    admin.js
    admin.css
  data/                 created automatically
```

## Security notes and limitations

- Passwords are hashed with bcrypt.
- Admin routes require a server-side session.
- Sessions use HTTP-only, same-site cookies and file-backed session storage.
- Helmet security headers, rate limiting, request validation, parameterised SQL and role checks are included.
- No public endpoint lists professionals.
- The app does not currently provide image uploads, automated WhatsApp, payment collection, customer self-service tracking, or multi-admin invitation/reset workflows.
- No production security system is perfectly secure. Arrange an independent security review, test backups, configure HTTPS, keep dependencies updated and protect server secrets before launch.
- Professional identity checks and licences/certificates are operational responsibilities; the software records verification status but does not independently verify a person.

## Troubleshooting

**`npm` is not recognised:** Install Node.js LTS, close and reopen Command Prompt.

**Native build tools:** This version does not use native SQLite modules. If npm still reports `better-sqlite3`, `sqlite3`, or `node-gyp`, you are running commands inside the older project folder. Extract this updated ZIP into a new folder and run `npm install` there.

**Port already in use:** Change `PORT=3001` in `.env` and visit `http://localhost:3001`.

**Cannot log in:** Confirm `.env` values, run `npm run seed-admin` again, then restart the server.

**SMS not sent:** The app works without SMS. Confirm provider account credentials, approved sender ID, API settings, balance and provider delivery logs.

**Database backup:** Stop the server, copy `data/servilink.sqlite` to a secure backup location, then restart. For live backups, use a tested database backup process rather than copying a database file while it is being written. This WebAssembly-backed SQLite setup is intended for a modest, single-server launch; move to managed PostgreSQL for heavier or multi-instance production use.


## GitHub Pages note

The `docs/` folder is included for publishing the static frontend through GitHub Pages (Settings → Pages → Deploy from a branch → `main` → `/docs`). GitHub Pages cannot run this project's Express/Node.js backend. Consequently, customer request submission, admin authentication, admin data, API calls, database writes and Excel exports will not work on Pages alone. For a fully functional deployment, host the Node.js backend separately with persistent storage and configure the frontend API base URL/CORS and session settings for that host. Do not publish `.env`, database files, or session data.
