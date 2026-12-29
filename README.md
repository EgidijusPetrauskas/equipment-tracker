# Equipment Tracker

Equipment Tracker shows which site each piece of equipment and each employee is set to, now and on any past day. Managers record moves and repairs. Accountants open a month and download an Excel file. Admins add users, set roles, and review the activity log.

There is no public sign-up. Employees do not log in.

## How it works

- Every item is one single thing with its own inventory number. There are no quantities.
- Equipment and employees work the same way. Each one is set to a site, or to the warehouse, and is moved with a date. A move can be entered late, as long as it fits the history.
- Moves are never edited or deleted. A mistake is fixed with a correction, and both stay in the history.
- Equipment at a site can also have one employee who has it. This is optional. Equipment in the warehouse has no employee, so returning an item clears the employee.
- An item's site and its employee's site are recorded separately. Moving an employee does not move their equipment. The app lists those items before the move is saved.
- Managers and admins can mark equipment as in repair, and later as back from repair, with a date. The item stays at its site and keeps its employee. It can still be moved, and it stays in repair until it is marked back. A repair record is permanent, like a move, and a mistake is fixed with a correction.
- Equipment can be archived from the warehouse, and not while it is in repair. An employee who still has equipment cannot be archived. A site can be archived when nothing and nobody is there.
- Older records that wrote equipment off stay in the history. New write-offs are no longer recorded.
- The home screen can show the equipment and employees currently at one site, including the warehouse. Search still works inside that choice. The choice stays in the page address.
- Reports cover one chosen month. The first table has one row per day and one column per piece of equipment, with the site at the end of that day. A day in repair shows the site and In repair. The second table counts the days each item spent at each site, including the warehouse, and the days it was in repair. A repairs-only view shows the same two tables for equipment that was in repair on at least one day of the month. Employees have the same day-by-site table. The Excel file uses the same layout, with real dates and numbers, and a frozen header row.

## Roles

| Role | What they can do |
| --- | --- |
| Admin | Everything a manager can do, plus users, roles, password resets, authenticator resets, and the activity log. An admin must use an authenticator app. |
| Manager | Record movements and corrections. Add, edit, and archive equipment, employees, and sites. View records and export reports. |
| Accountant | View records and export reports. |

The last active admin cannot be disabled or demoted.

Sign-in is limited per account, even if the visitor changes the address headers. After 20 failed password attempts, or 20 failed authenticator attempts, that account waits 5 minutes. A second limit of 8 attempts in 15 minutes also applies per address. An unknown email gets the same “too many attempts” response as a real account.

## Languages

The app is in Lithuanian. Each person can switch to English on the account page or the login page. The choice is saved on their user, so it follows them to other devices. Before sign-in it is kept in a cookie. Web addresses are the same in both languages. Screens, repairs, the monthly report, and the Excel file all follow that choice.

All text is in `src/i18n/messages/lt.json` and `src/i18n/messages/en.json`. To add a message, put the same key in both files. A key that is missing from one of them fails `npm run typecheck`. Use `getI18n()` from `src/i18n/server.ts` in server code and `useI18n()` from `src/i18n/client.tsx` in client components. Counted text needs the forms `one`, `few` and `other`. Server code throws errors with a reason from the `errors` section, and the reason is translated when it is shown.

Names and notes that people typed are never translated.

## Run locally with sample data

You need Node.js 20.19 or newer, and Docker for the local MariaDB server.

1. Start MariaDB:

```bash
bash scripts/setup-mariadb.sh
```

MariaDB listens on `127.0.0.1:3307`. The script creates the app database and a separate test database. MySQL 8 also works if you point `DATABASE_URL` at it. If a local MySQL 8 without TLS refuses the connection, add `?allowPublicKeyRetrieval=true` to the end of the address.

2. Copy the example environment file, set a real local secret, and install packages:

```bash
cp .env.example .env
```

Edit `.env` and replace `BETTER_AUTH_SECRET` with a long random string. Then:

```bash
npm install
npm run db:migrate
npm run admin:create -- --email admin@example.com --name "Site Admin" --password "change-me-now"
npm run db:seed
```

`db:migrate` creates the tables. `admin:create` creates the first admin and then refuses to run again. That admin must change the password at first login. `db:seed` loads sample sites, equipment, employees, movements, and the sample logins below. It refuses to run if items already exist. Do not load sample data into a live company database.

3. Start the app:

```bash
npm run dev
```

Open [http://127.0.0.1:43147](http://127.0.0.1:43147).

### Sample logins

These accounts exist only after `npm run db:seed`.

| Role | Email | Password | Notes |
| --- | --- | --- | --- |
| Admin | `admin@example.local` | `sample-admin` | Authenticator required. Backup code: `LOCAL-ADMIN-BACKUP` |
| Manager | `manager@example.local` | `sample-manager` | |
| Accountant | `accountant@example.local` | `sample-accountant` | View and export only |
| Manager | `pending@example.local` | `sample-temp-pass` | Must change the password at login |

The sample admin already has an authenticator. For local use, print the current 6-digit code:

```bash
npm run auth:totp -- --email admin@example.local
```

The command prints one code and then exits. Codes change every 30 seconds. Enter the printed code on the authenticator step. You can use the backup code `LOCAL-ADMIN-BACKUP` once. `auth:totp` refuses to run when `NODE_ENV` is `production`.

The admin created by `admin:create` is a separate account from the sample admin. Sign in as `admin@example.com` with `change-me-now`, choose a new password, then set up an authenticator. Save the backup codes the app shows. They are shown once.

## Update a local copy

```bash
git pull
npm install
npm run db:migrate
```

Earlier versions stored some items as an amount, such as 40 helmets. This version does not. If your local database still has such items, `db:migrate` stops, lists them, and changes nothing. The old sample data has them. Delete the local data and load the new sample data:

```bash
npm run db:reset
npm run db:seed
```

`db:reset` deletes everything in the local database, including users. It asks you to type the database name first, and it refuses to run against a database on another computer. Afterwards, sign in with the sample logins, or run `admin:create` again before `db:seed` if you want your own first admin.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server at `http://127.0.0.1:43147` |
| `npm run db:migrate` | Apply database migrations |
| `npm run admin:create` | Create the first admin. Local use. |
| `npm run db:seed` | Load sample data. Local use only. |
| `npm run db:reset` | Delete everything in the local database and create empty tables. Local use only. |
| `npm run auth:totp` | Print a local authenticator code |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Generate Next.js route types, then run TypeScript. This works on a fresh clone. |
| `npm test` | Run the test suite against `TEST_DATABASE_URL` |
| `npm run build` | Production build: migrate, create the first admin if needed, then `next build --webpack`. Does not load sample data. Stops if `DATABASE_URL`, `BETTER_AUTH_SECRET`, or `BETTER_AUTH_URL` is missing. |
| `npm run build:app` | Build the Next.js app only. Needs `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL`. Does not need a database. |
| `npm start` | Start the standalone production server, with its static files, on `127.0.0.1:43147`. Stops if `DATABASE_URL`, `BETTER_AUTH_SECRET`, or `BETTER_AUTH_URL` is missing. |
| `npm run start:standalone` | Same as `npm start` |
| `npm run admin:ensure` | Used by the production build. Creates the first admin from environment variables when none exists, and can reset a locked-out admin authenticator. |

## Tests

Tests need the MariaDB server from `scripts/setup-mariadb.sh` and `TEST_DATABASE_URL` in `.env`. They use `equipment_tracker_test`, not the sample-data database.

```bash
npm test
```

## Environment variables

Copy `.env.example` to `.env` for local work. Do not commit `.env`.

| Name | Purpose |
| --- | --- |
| `DATABASE_URL` | MariaDB or MySQL connection string. Use `127.0.0.1`, not `localhost`. |
| `TEST_DATABASE_URL` | Database used by `npm test` |
| `BETTER_AUTH_SECRET` | Long random secret for sign-in sessions. Use at least 32 characters. |
| `BETTER_AUTH_URL` | Public URL of the app. Required for build and start. Local value in `.env.example` is `http://127.0.0.1:43147`. There is no fallback if this is missing. |
| `APP_TIMEZONE` | Company timezone for dates on screen. Defaults to `Europe/Vilnius`. Stored times stay UTC. |
| `ADMIN_EMAIL` | Production build: email of the first admin |
| `ADMIN_INITIAL_PASSWORD` | Production build: temporary password for the first admin, at least 8 characters |
| `ADMIN_NAME` | Optional name for that first admin. Defaults to `Admin`. |
| `ADMIN_2FA_RESET_EMAIL` | One-time recovery email if the only admin lost their authenticator |
| `ADMIN_2FA_RESET_SECRET` | One-time recovery secret, at least 16 characters. The same secret cannot be used twice. |

On Hostinger, the production build creates the first admin when `ADMIN_EMAIL` and `ADMIN_INITIAL_PASSWORD` are set and no admin exists yet. Sample data is never loaded by that build. See [docs/deployment.md](docs/deployment.md).

## Project layout

```
docs/deployment.md    Hostinger deployment guide
drizzle/              SQL migrations
scripts/              Local MariaDB setup, authenticator code printer, standalone start
src/app/              Screens and server actions
src/components/       UI
src/i18n/             Languages, messages, formats
src/db/               Schema, migrations, seed, first admin
src/lib/              Auth, permissions, movements, reports
tests/                Automated tests
```

## Deploy

The Hostinger guide is in [docs/deployment.md](docs/deployment.md). It covers the Unlimited plan, the first admin, updates, backups, and changing the site from a temporary address to your own domain.
