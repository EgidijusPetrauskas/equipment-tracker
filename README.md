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

`admin:create` runs once. It refuses to create another admin after one exists.

5. Start the app:

```bash
npm run dev
```

Open [http://127.0.0.1:43147](http://127.0.0.1:43147).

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
