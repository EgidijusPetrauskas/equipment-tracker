# Equipment Tracker

Tracks equipment movements so you can see where every item was on any date.

## Run locally

1. Install Node.js 20.19 or newer, plus Docker for the local MariaDB server.
2. Start MariaDB:

```bash
bash scripts/setup-mariadb.sh
```

MariaDB listens on `127.0.0.1:3307`. MySQL 8 also works with the same schema if you point `DATABASE_URL` at it.

3. Copy the example environment file and install packages:

```bash
cp .env.example .env
npm install
```

4. Apply the schema, create the first admin, and load sample data:

```bash
npm run db:migrate
npm run admin:create -- --email admin@example.com --name "Site Admin" --password "change-me-now"
npm run db:seed
```

`admin:create` runs once. It refuses to create another admin after one exists. That first admin must change the password and set up an authenticator app at first login.

5. Start the app:

```bash
npm run dev
```

Open [http://127.0.0.1:43147](http://127.0.0.1:43147). There is no public sign-up.

## Local sample logins

These accounts exist only after `npm run db:seed`. Do not load them into a live company database.

| Role | Email | Password | Notes |
| --- | --- | --- | --- |
| Admin | `admin@example.local` | `sample-admin` | Authenticator required. Backup code: `LOCAL-ADMIN-BACKUP` |
| Manager | `manager@example.local` | `sample-manager` | |
| Accountant | `accountant@example.local` | `sample-accountant` | View and export only |
| Manager | `pending@example.local` | `sample-temp-pass` | Must change password at login |

For local tests, print the current admin authenticator code:

```bash
npm run auth:totp -- --email admin@example.local
```

Useful checks:

```bash
npm run lint
npm run typecheck
npm test
npm run build:app
npm start
```

`npm run build` applies migrations, creates the first admin when `ADMIN_EMAIL` and `ADMIN_INITIAL_PASSWORD` are set, then builds the app. It does not load sample data.

Tests use `TEST_DATABASE_URL` and a real MariaDB database. They do not use the sample-data database.

## Admin screens

Only admins can open `/admin`. From there they can add users, change roles, disable or enable access, reset a password, and reset an authenticator for someone who lost their phone. A temporary password is shown once, with a copy button. The last active admin cannot be disabled or demoted, because the company would then have no one who can manage users.

The company timezone is shown on the admin overview. Change it with `APP_TIMEZONE` on the hosting. There is no timezone editor in the app.

The activity log lists readable sentences, newest first, with filters for person, type, and date.

## If the only admin loses their authenticator

The owner cannot run commands on Hostinger. Recovery uses the same build step that creates the first admin:

1. In the hosting environment variables, set `ADMIN_2FA_RESET_EMAIL` to the admin’s email and `ADMIN_2FA_RESET_SECRET` to a new random string of at least 16 characters.
2. Redeploy. The build clears that admin’s authenticator, backup codes, and sessions.
3. Sign in with the admin password. The app then asks the admin to set up a new authenticator.
4. Remove both recovery variables and redeploy again.

The same secret cannot reset two-factor a second time, even if the variables are left in place. Use a new secret if recovery is needed again.

## Auth notes for Hostinger

Set `BETTER_AUTH_URL` to the public `https://` site address. Better Auth checks the browser `Origin` against that URL, not against the proxy `Host` header. State-changing requests are refused when `Sec-Fetch-Site` is present and is neither `same-origin` nor `none`. Login limits live in the `rate_limit` table and read the client IP from `X-Real-IP` or the first `X-Forwarded-For` hop.
