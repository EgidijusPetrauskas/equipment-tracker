# Deploy Equipment Tracker on Hostinger

This guide is for the company owner. It walks through putting Equipment Tracker on Hostinger’s managed hosting, creating the first admin, checking that the site works, updating it later, restoring a backup, and keeping a copy of the data outside Hostinger.

You do not need to manage a server. Hostinger builds the app and keeps it running. You do need a Hostinger account, and the app’s code in a GitHub or GitLab repository (or as a zip file).

Hostinger changes its screens from time to time. If a button name on your screen is slightly different from this guide, use the closest match and check the linked Hostinger page. Items this guide could not confirm are listed at the end.

## What you are setting up

- Hosting plan: **Unlimited** (Hostinger’s current name for the plan also sold as **Business** on some pages).
- The app: a Node.js website. In Hostinger’s dashboard this is called a **Web App**.
- The database: Hostinger **MySQL**. Hostinger’s web hosting actually runs **MariaDB**, which works with MySQL apps. See [Which database management system is used at Hostinger](https://www.hostinger.com/support/1583226-which-database-management-system-is-used-at-hostinger/).
- The public address: your own domain, with HTTPS.

Buying the plan and clicking through Hostinger is your part. This guide does not buy hosting for you.

The production build creates the database tables and, when no admin exists yet, the first admin. It never loads sample data. You do not type npm commands on the server. The build and the running app stop if `DATABASE_URL`, `BETTER_AUTH_SECRET`, or `BETTER_AUTH_URL` is missing.

## Before you start

Have these ready:

1. A Hostinger account.
2. The Equipment Tracker code, either in a GitHub or GitLab repository you control, or as a zip of the project. Do not put `node_modules` or a `.env` file with real passwords in that zip or repository.
3. A domain name, or Hostinger’s temporary address while you test. A temporary address looks like `something.hostingersite.com`.
4. A password manager, or another safe place, for the database password, the app’s secret key, the first admin password, and the authenticator backup codes. Hostinger shows the database password only once.
5. An authenticator app on the admin’s phone.

## 1. Choose the plan

1. Open [Hostinger web hosting](https://www.hostinger.com/pricing) and choose **Unlimited**. If your checkout still says **Business**, that is the same tier on the pages that still use the old name. Hostinger’s limits page says Unlimited replaced Business on most web hosting pages from July 2026, and that Unlimited cannot later be downgraded to a cheaper tier. See [New web and cloud hosting limits](https://www.hostinger.com/support/10717644-new-web-and-cloud-hosting-limits-at-hostinger/).
2. Prefer a term that includes the free domain for the first year if you do not already own a domain. Confirm that on the checkout page. Prices change, so use the price shown at checkout.
3. After purchase, open the plan details in your Hostinger dashboard and confirm the limits for **your** plan. Hostinger keeps the limits from the date you bought the plan. New web hosting purchases from 22 September 2026 use the current limits.

For a new Unlimited plan bought under the current limits, Hostinger lists:

- 2 CPU cores, **3 GB memory**, 50 GB storage
- Unlimited websites
- Up to 150 databases, each up to 3 GB
- Daily backups
- SSH access (Premium and higher; not on Single)

The 3 GB memory figure is the plan’s RAM. All websites on the plan share it. Hostinger’s Node.js limits page does not publish a separate Node.js memory cap; it points to the plan parameters page for memory. Older Business plans can have less memory. Check the dashboard for the plan you actually bought.

Sources: [Parameters and limits of hosting plans](https://www.hostinger.com/support/6976044-parameters-and-limits-of-hosting-plans-in-hostinger/), [New web and cloud hosting limits](https://www.hostinger.com/support/10717644-new-web-and-cloud-hosting-limits-at-hostinger/), [Hostinger Node.js limits](https://www.hostinger.com/support/hostinger-node-js-limits-for-web-and-cloud-plans/), [SSH access](https://www.hostinger.com/support/1583245-how-to-connect-to-a-hosting-plan-via-ssh-in-hostinger/).

Why this plan, and not the cheaper ones:

- Premium includes Node.js, but current Premium limits list **weekly** backups. Unlimited lists **daily** backups. See [New web and cloud hosting limits](https://www.hostinger.com/support/10717644-new-web-and-cloud-hosting-limits-at-hostinger/).
- Single does not include SSH. See [How to connect to a hosting plan via SSH](https://www.hostinger.com/support/1583245-how-to-connect-to-a-hosting-plan-via-ssh-in-hostinger/).
- Manual backups need Business or higher. See [Backups](https://docs.hostinger.com/websites/backups).

A VPS is not required for this app. Use a VPS only if Hostinger support tells you the managed plan cannot run a required feature.

Node.js limits that matter for this app, on Business/Unlimited:

- One Next.js app can use about 10–11 processes. The plan’s process limit is 120. `yourdomain.com` and `www.yourdomain.com` each run a separate process.
- A single request is stopped after 120 seconds. A large Excel export must finish inside that time.
- The app cannot accept incoming WebSocket connections, and it cannot run always-on background workers.
- After a quiet period with no visitors, Hostinger stops the app and starts it again on the next visit.
- Builds use separate, higher resource limits than the running app. Dependency install and the build script each have a 15-minute limit.

Sources: [Hostinger Node.js limits](https://www.hostinger.com/support/hostinger-node-js-limits-for-web-and-cloud-plans/), [Node.js hosting overview](https://docs.hostinger.com/node.js/overview), [Build settings](https://docs.hostinger.com/node.js/build-settings).

## 2. Create the website

Hostinger’s help pages use two similar paths. Use whichever your dashboard shows.

Path A, from [How to deploy a Node.js app](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/):

1. Log in and open **Websites**.
2. Click **Add website** on the hosting plan.
3. Select **I need a new site**.
4. Select **Web app**.
5. Choose your domain, or click **Continue with temporary domain**.

Path B, from [Creating a Node.js App](https://docs.hostinger.com/node.js/creating-an-app):

1. Open **Websites** → **Add Website**.
2. Pick **Push your code, we host it**.

Then give Hostinger the code. The recommended way is a Git repository, because later updates deploy when the code is pushed.

### If the code is in GitHub or GitLab

1. Choose **Import your Git repository**.
2. Click **Connect with GitHub** or **Connect with GitLab** and approve access. For GitHub, allow the repository that holds Equipment Tracker.
3. Select that repository and continue.
4. If asked for a branch, choose the branch that holds the finished app. Hostinger’s default is the repository’s default branch.
5. Do not click the final Deploy button until the build settings and environment variables below are filled in. If Hostinger already started a deploy, you can fix the settings and redeploy.

One hosting plan can be connected to one GitHub account at a time. See [How to deploy a Node.js app](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/).

### If you only have a zip file

1. Choose **Upload your files**.
2. Upload a `.zip`, `.tar`, `.tar.gz`, or `.tgz` of the project. Leave out `node_modules` and `.git`.
3. Continue to the build settings.

A zip deploy does not update itself. Each later update needs a new upload. See [How to deploy a Node.js app](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/).

## 3. Set the build and start settings

Hostinger detects Next.js and fills in most settings. Check them before the first deploy. Sources: [Next.js on Hostinger](https://docs.hostinger.com/node.js/overview-1/next), [Build settings](https://docs.hostinger.com/node.js/build-settings), [How to fix Next.js 16 Turbopack build errors](https://www.hostinger.com/support/how-to-fix-next-js-16-turbopack-build-errors-on-hostinger/).

| Setting | What to choose |
| --- | --- |
| Framework preset | Next.js |
| Node.js version | **22**. Hostinger’s default is 22. This app needs Node 20.19 or newer. The panel also offers 18, 20, and 24. Do not choose 18. |
| Runtime | **Node.js**. Do not choose Bun. |
| Package manager | **npm**, because the project includes `package-lock.json`. |
| Build command | The `build` script. That script applies migrations, creates the first admin when needed, then runs `next build --webpack`. On Next.js 16.3.3 and newer, Hostinger requires the webpack build. |
| Output directory | `.next` |
| Entry file | Leave empty. Hostinger ignores this for Next.js and starts the app itself. |
| Root directory | Leave empty, or `/`, if `package.json` is at the top of the repository. |

Hostinger installs the packages and runs the build command. You do not run `npm install` yourself. The build command must not start the website. See [Build settings](https://docs.hostinger.com/node.js/build-settings).

The app’s Next.js config is `next.config.ts` and exports a settings object, which is what Hostinger requires. See [Next.js on Hostinger](https://docs.hostinger.com/node.js/overview-1/next).

## 4. Create the MySQL database

Create the database after the Web App exists, so Hostinger can attach it to the app. Do this before the first successful build, because that build creates the tables.

The simplest path is Hostinger’s database guide. Source: [Connecting a Hostinger MySQL database to a Node.js application](https://www.hostinger.com/support/connecting-a-hostinger-mysql-database-to-a-node-js-application/).

1. Open the website dashboard.
2. Open **Databases**.
3. On the **Hostinger MySQL** card, click **Create**. If the database already exists, click **Assign from plan**.
4. Copy the generated password and save it. Hostinger shows it only this once. You can set your own password instead.
5. Tick **I've saved the password** and click **Add to app**.

Hostinger then adds a `DATABASE_URL` environment variable to the app. The database page should show the connection as **Connected**, with host `127.0.0.1` and port `3306`.

If you create the database yourself instead:

1. On **Databases**, click **Add database**.
2. Choose **Create a new database**.
3. Enter a database name, a username, and a password. The password needs at least 8 characters, with a number and an uppercase and a lowercase letter. Hostinger adds a prefix such as `u123456789_` to the name and username. Use the full names.
4. Click **Create** and save the password.
5. Later, set `DATABASE_URL` yourself, as in the next section. The host must be `127.0.0.1`, not `localhost`.

Sources: [How to create a new MySQL database](https://www.hostinger.com/support/1583542-how-to-create-a-new-mysql-database-in-hostinger/), [Databases](https://docs.hostinger.com/websites/databases).

Leave **External connections** closed for normal use. The app on the same Hostinger account does not need remote access. See [Databases](https://docs.hostinger.com/websites/databases).

## 5. Set the environment variables

Environment variables are private settings the app reads when it builds and when it runs. Set them in Hostinger. Do not put real values in the code repository.

Where to enter them:

- During first deploy: the **Environment variables** section on the build settings screen.
- After deploy: **Environment variables** in the website dashboard.

You can add them one by one, paste `NAME=value` lines, or import a `.env` file. Paste values without surrounding quotes. See [Environment variables](https://docs.hostinger.com/node.js/environment-variables) and [How to add environment variables during deployment](https://www.hostinger.com/support/how-to-add-environment-variables-during-node-js-application-deployment/).

Set these before the first deploy:

| Name | What to enter |
| --- | --- |
| `DATABASE_URL` | The MySQL connection string. If Hostinger already added it, leave that value. If you type it yourself, use `mysql://FULL_USERNAME:PASSWORD@127.0.0.1:3306/FULL_DATABASE_NAME`. If the password contains `@`, `#`, `/`, or `%`, those characters must be encoded in the URL. |
| `BETTER_AUTH_SECRET` | A long random secret, at least 32 characters. Use a password generator. Save it. If you change it later, people who are signed in need to sign in again, and existing authenticator secrets can no longer be read. |
| `BETTER_AUTH_URL` | The full public address of the site, with no path after the host. On the temporary address, use that address, for example `https://something.hostingersite.com`. After you connect your own domain, change this to `https://your-domain` and redeploy. See section 8. |
| `APP_TIMEZONE` | `Europe/Vilnius`, unless the company works in a different timezone. If this is empty, the app uses `Europe/Vilnius`. |
| `ADMIN_EMAIL` | The first admin’s email. Used only when the database has no admin yet. |
| `ADMIN_INITIAL_PASSWORD` | A temporary password for that admin, at least 8 characters. The admin must change it at first login. |
| `ADMIN_NAME` | Optional. The first admin’s name. If you leave it empty, the name is `Admin`. |

Leave `ADMIN_2FA_RESET_EMAIL` and `ADMIN_2FA_RESET_SECRET` unset unless the only admin is locked out. That recovery is in section 7.

Hostinger’s dashboard does not keep a history of environment variable values. Keep your own copy in a safe place. See [How to edit environment variables after deployment](https://www.hostinger.com/support/how-to-edit-or-add-environment-variables-after-deployment/).

Do not add `NODE_ENV` unless Hostinger support tells you to.

After you save variables on a site that is already live:

- Hostinger’s environment-variable reference says saving redeploys the app. See [Environment variables](https://docs.hostinger.com/node.js/environment-variables).
- Another Hostinger page says database passwords and other runtime values apply after a **Restart**, and that a redeploy is needed only for values used during the build. See [How to edit environment variables after deployment](https://www.hostinger.com/support/how-to-edit-or-add-environment-variables-after-deployment/).

`BETTER_AUTH_URL` is used during the build. The build stores that public host so saving records still works if Hostinger’s proxy forwards an internal host name. After you change the public address, click **Redeploy**. If some other value still looks old, open the website dashboard, open the three-dot menu next to **Redeploy**, and choose **Restart**. If that is not enough, click **Redeploy**.

If `DATABASE_URL`, `BETTER_AUTH_SECRET`, or `BETTER_AUTH_URL` is missing, the build or the start stops and names the missing setting. The app does not fall back to a local address.

## 6. First deploy: tables and the first admin

The tables are not created just by uploading the website. The `build` script creates them.

Hostinger’s managed Node.js hosting does not give you a normal way to type `npm run db:migrate` yourself. On web and cloud hosting, npm commands run during deploy and cannot be run through SSH. See [How to deploy a Node.js app](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/). Hostinger’s documented way to change a database during deploy is the build step. See [How to deploy Prisma apps on Hostinger](https://www.hostinger.com/support/how-to-deploy-prisma-apps-on-hostinger-node-js-hosting/).

What the production build does, in order:

1. `db:migrate` creates or updates the tables. It is safe to run on every deploy. A later deploy leaves existing records in place.
2. `admin:ensure` creates the first admin only when no admin exists and both `ADMIN_EMAIL` and `ADMIN_INITIAL_PASSWORD` are set. If an admin already exists, the build leaves that admin unchanged.
3. `next build --webpack` builds the website. This step needs `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL`.

The build does not run `db:seed`. Sample data is never loaded in production.

What you should do:

1. Make sure `DATABASE_URL`, `ADMIN_EMAIL`, and `ADMIN_INITIAL_PASSWORD` are saved **before** the first deploy.
2. Deploy, or click **Redeploy**.
3. Open **Deployments**, open the latest deployment, and read the build log. Confirm the migration step finished, and that the log says the first admin was created. The password is not written to the log.
4. Open **Databases**, open the database, and click **phpMyAdmin**. You should see the app’s tables. An empty database means the migrations did not run.

If the build log says `ADMIN_EMAIL` or `ADMIN_INITIAL_PASSWORD` is not set, no admin was created. Add both variables and redeploy.

If the password is shorter than 8 characters, the build stops with an error. Set a longer password and redeploy.

## 7. First login, backup codes, and one-time variables

There is no public sign-up.

1. Open the site and sign in with `ADMIN_EMAIL` and `ADMIN_INITIAL_PASSWORD`.
2. Choose a new password. The temporary password stops working after this step.
3. Set up the authenticator app. Admins must use one. Scan the QR code, then enter the 6-digit code from the app.
4. **Save the backup codes.** The app shows them once. Store them in the password manager. Each code can be used if the phone is unavailable.
5. After that first successful login, remove `ADMIN_EMAIL`, `ADMIN_INITIAL_PASSWORD`, and `ADMIN_NAME` from the Hostinger environment variables. Then redeploy, or restart if Hostinger applies the change that way. Leaving the initial password in the hosting settings keeps a spare copy of a secret the admin no longer uses. A later deploy will not create a second admin, because an admin already exists.
6. Sign in again with the new password and an authenticator code.
7. In **Admin**, add the managers and accountants. Give each person a temporary password. They must change it at first login.

### If the only admin loses their authenticator

If another admin can still sign in, that admin can reset the locked admin’s authenticator from the admin users screen. Use the hosting recovery only when the only admin cannot sign in.

1. In the hosting environment variables, set `ADMIN_2FA_RESET_EMAIL` to that admin’s email and `ADMIN_2FA_RESET_SECRET` to a new random string of at least 16 characters.
2. Redeploy. The build clears that admin’s authenticator, backup codes, and sessions.
3. Sign in with the admin password. The app then asks the admin to set up a new authenticator.
4. Save the new backup codes.
5. Remove both recovery variables and redeploy again.

The same secret cannot reset two-factor a second time, even if the variables are left in place. Use a new secret if recovery is needed again. A secret shorter than 16 characters stops the build.

## 8. Turn on HTTPS and move from the temporary address

Use your own domain for the live company site.

People can sign in only when `BETTER_AUTH_URL` matches the address in the browser. If the site is opened at a different address, sign-in is refused.

1. If you first deployed on a temporary address, set `BETTER_AUTH_URL` to that temporary address and confirm you can sign in there.
2. Open the website dashboard and click **Connect domain**. Enter the domain and follow the DNS instructions.
3. Wait until the domain points to Hostinger. This can take up to 24 hours.
4. Hostinger says that once a custom domain is connected to a Node.js app, the SSL certificate is installed automatically. See [How to connect a custom domain to a Node.js application](https://www.hostinger.com/support/how-to-connect-a-custom-domain-to-a-node-js-application/).
5. Open **Security** → **SSL**. The status should become **Active**. If it does not, click **Install SSL**. Installation usually takes a few minutes and can take up to an hour. See [SSL certificates](https://docs.hostinger.com/websites/ssl).
6. Hostinger says HTTPS is forced by default once the certificate is installed. If the site still opens as `http://`, open the SSL page, open the three-dot menu next to the domain, and choose **Force HTTPS**. See [How to enable or disable HTTPS](https://www.hostinger.com/support/1583201-how-to-enable-or-disable-https-for-your-website-at-hostinger/).
7. Change `BETTER_AUTH_URL` to the `https://` address of the real domain, with no path after the domain. If people also use `www`, pick one address and use that one.
8. Click **Redeploy**. Changing the variable without a new build is not enough: the build stores the site address used when saving records.
9. Open the real domain and sign in. The temporary address will no longer be accepted for sign-in.

The domain name, including `www` if you use it, must be 64 characters or shorter for Hostinger’s free certificate.

## 9. Check that it works

Do this on a phone and on a computer, on the live domain.

1. Open `https://` plus your domain. The browser should show a padlock, and the address should stay on `https://`.
2. Confirm the sign-in page loads. If the first visit after a quiet period is slow, wait and reload once. Hostinger starts the app again when someone opens it. See [Node.js hosting overview](https://docs.hostinger.com/node.js/overview).
3. Sign in as the first admin, with the authenticator code.
4. Add one site, one employee, and one piece of equipment. The last two forms ask for the site.
5. Record one move, then open the item and confirm the move is in its history.
6. Open the month report, pick this month, and download the Excel file. Open the file and confirm it has two sheets. In Lithuanian they are Dienos and Dienos pagal vietas. In English they are Days and Days per site.
7. Sign out, then sign in again.
8. If something fails, open **Runtime Logs** on the website dashboard and **Deployments** for the build log. A green build can still fail to start if a setting is missing. See [Creating a Node.js App](https://docs.hostinger.com/node.js/creating-an-app).

If the Excel download stops with an error, note how long it ran. Hostinger stops a Node.js request after 120 seconds. See [Hostinger Node.js limits](https://www.hostinger.com/support/hostinger-node-js-limits-for-web-and-cloud-plans/).

## 10. Update the app

Before an update that changes the database or the screens:

1. Open **Files** → **Backups**.
2. On **Manage backups**, click **Create backup**, then **Continue**. A manual backup covers files and databases. You can create one manual backup every 24 hours, and not within 2 hours after another backup. See [Backups](https://docs.hostinger.com/websites/backups).
3. Download a copy as well, using section 12.

Then update the code.

### If the site deploys from Git

1. Put the new code on the branch Hostinger deploys.
2. If **Auto-deployment** is on, Hostinger rebuilds after the push.
3. If it is off, open the website dashboard and click **Redeploy**.
4. Wait until **Deployments** shows the new deployment as completed and marked **Current**.
5. Repeat the checks in section 9.

A later build runs migrations again and leaves the existing admin and records in place. It still does not load sample data.

If a build log says “The database was not updated. Nothing was changed or deleted.”, the database was filled by an early version that stored some items as an amount, such as 40 helmets. The build stops before it changes anything and lists those items. Do not reset a live database. Keep the earlier version running and ask the developer to split each amount into single items first. A new installation never meets this message.

### If the site was uploaded as a zip

1. Open the website dashboard and click **Redeploy**.
2. Choose **Upload new files** and upload the new zip.
3. Check the build settings, then redeploy.

### If the new version is broken

1. Open **Deployments**.
2. Click **Roll back**.
3. Choose one of the earlier deployments and confirm.

Hostinger keeps the live build and up to 2 earlier builds, and only while disk and file-count usage stay under 80% of the plan. Rollback changes the app code. It does not undo database changes. If a migration already changed the database, restore the database backup from the same time as well. See [Deployments](https://docs.hostinger.com/node.js/deployments) and [How to redeploy a Node.js application](https://www.hostinger.com/support/how-to-redeploy-a-node-js-application/).

A Hostinger note from November 2026 says a site that has not been deployed in the last 10 days may have no earlier build to roll back to. Deploy again to create a rollback point. See [Instant rollback for Node.js websites](https://www.hostinger.com/changelog/instant-rollback-for-nodejs-websites).

Do not edit the live app files in File Manager or over SSH. Hostinger replaces those files on every deploy. See [File structure](https://docs.hostinger.com/node.js/file-structure).

## 11. Restore a backup

Restoring replaces current data. Anything entered after the backup date is lost. Download the current files and database first if you might need them.

1. Open the website dashboard.
2. Open **Files** → **Backups**.
3. Open **Restore and download**.
4. Choose what to restore:
   - **Database backup** if the equipment records are wrong and the website itself still opens.
   - **Files backup** if the website files are wrong.
   - **Website backup** if you need both.
5. Choose the backup date and time.
6. Click **Restore database**, **Restore files**, or **Restore website**, and confirm.
7. Check **Restore history** until the restore shows as finished.

Sources: [Backups](https://docs.hostinger.com/websites/backups), [How to restore backups](https://www.hostinger.com/support/4283700-how-to-restore-backups-at-hostinger/).

For lost or damaged equipment records, restore the **database**. The database must still exist on the **Databases** page, with the same name, before you restore it.

After a restore:

1. If you restored the database only, open the site and check a few records. Restart the app if it still shows old data.
2. If you restored files, redeploy the app afterwards. Hostinger’s restore guide says shortcuts (symlinks) are not recreated automatically. This Node.js app uses a shortcut named `hbuilds/current` to find the live build. A redeploy creates that shortcut again. See [How to restore backups](https://www.hostinger.com/support/4283700-how-to-restore-backups-at-hostinger/) and [File structure](https://docs.hostinger.com/node.js/file-structure).
3. Sign in and repeat the checks in section 9.

You can also import a database file you downloaded earlier:

1. Open **Databases** and open the database.
2. Open the three-dot menu and choose **Import data**.
3. Enter the database password.
4. Upload the `.sql` or `.sql.gz` file and click **Import**.

On current Unlimited limits, a dashboard import can be up to 200 MB. See [How to import a database](https://www.hostinger.com/support/how-to-import-a-database-from-the-hostinger-dashboard/) and [Parameters and limits](https://www.hostinger.com/support/6976044-parameters-and-limits-of-hosting-plans-in-hostinger/).

## 12. Keep a copy outside Hostinger

Hostinger’s backups stay inside Hostinger, and they are deleted on a schedule. Daily backups are kept for 7 days. Download a copy and store it somewhere else, such as the company computer or a separate cloud folder that only the owner can open.

Hostinger’s backup pages include:

- All files in the hosting account, including files outside `public_html`
- The databases

They do not include email mailboxes or server configuration. See [Backups](https://docs.hostinger.com/websites/backups).

Download a copy:

1. Open **Files** → **Backups** → **Restore and download**.
2. Choose **Database backups**, pick the database and the date, and click **Download database**. When the file is ready, download it. It is a `.sql.gz` file.
3. Choose **Files backups**, pick the date, and click **Download files**. When the file is ready, download it. It is a `.tar.gz` file.
4. Also save the environment variable values from section 5, in the password manager. A database copy without `BETTER_AUTH_SECRET` and `DATABASE_URL` is harder to put back. Keep the authenticator backup codes with that copy.

See [How to download backups](https://www.hostinger.com/support/5981435-how-to-download-backups-at-hostinger/).

Do this:

- After the first successful go-live
- Before each update
- At least once a week, even though Hostinger also takes daily backups

Keep more than one dated copy. Hostinger’s own daily copies disappear after 7 days.

If the hosting plan expires, Hostinger says to download the latest backup within 30 days. See [How to download backups](https://www.hostinger.com/support/5981435-how-to-download-backups-at-hostinger/).

## If the MySQL database must be reached from outside Hostinger

You do not need this for normal use. The live app connects inside Hostinger.

Hostinger can allow an outside connection:

1. Open **Databases** and open the database.
2. In **External connections**, click **Allow IP**.
3. Choose **Specific IP address** and enter the address of the computer that will connect. Avoid **Any IP address**.
4. Use the hostname or IP shown in that window, port `3306`, and the database username and password.

See [How to set up remote MySQL access](https://www.hostinger.com/support/1583546-how-to-set-up-remote-mysql-access-in-hostinger/) and [Databases](https://docs.hostinger.com/websites/databases).

Remove the allowed IP when the outside work is finished. Anyone who has the password and an allowed address can read and change the company records.

## What could not be confirmed

- Whether a temporary `hostingersite.com` Node.js address is served over HTTPS. Hostinger’s SSL page says free subdomains do not support SSL certificates.
- Whether Hostinger sets `NODE_ENV` during the managed build.
- Whether saving environment variables always redeploys, or only needs a restart. Hostinger’s own pages differ. After changing `BETTER_AUTH_URL`, redeploy.
- Whether Hostinger’s proxy forwards the public host, an internal host, or both. A local HTTPS rehearsal with an internal Host worked both when `X-Forwarded-Host` was the public address and when that header was absent, because the build allows saves from the `BETTER_AUTH_URL` host. Redeploy after changing the public address.
- Whether Hostinger overwrites `X-Real-IP` and `X-Forwarded-For`. The extra per-address limit uses those headers. A separate limit per account ignores them: 20 password attempts, or 20 authenticator attempts, then a 5 minute wait. The per-address limit stays at 8 attempts in 15 minutes.
- The exact MariaDB version on your server. Check it in phpMyAdmin with `SELECT VERSION();` if a database error mentions the version.
- A Node.js-specific backup restore procedure. Hostinger’s restore guide is written mainly around website files and WordPress.
- Whether `node` can be run in the SSH terminal. Hostinger’s Node.js deploy FAQ says npm commands cannot be run through SSH. This app does not need that.

## Hostinger pages used for this guide

- [Node.js hosting overview](https://docs.hostinger.com/node.js/overview)
- [Creating a Node.js App](https://docs.hostinger.com/node.js/creating-an-app)
- [Next.js on Hostinger](https://docs.hostinger.com/node.js/overview-1/next)
- [Build settings](https://docs.hostinger.com/node.js/build-settings)
- [Environment variables](https://docs.hostinger.com/node.js/environment-variables)
- [Deployments](https://docs.hostinger.com/node.js/deployments)
- [File structure](https://docs.hostinger.com/node.js/file-structure)
- [Databases](https://docs.hostinger.com/websites/databases)
- [Backups](https://docs.hostinger.com/websites/backups)
- [SSL certificates](https://docs.hostinger.com/websites/ssl)
- [How to deploy a Node.js app](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/)
- [How to fix Next.js 16 Turbopack build errors](https://www.hostinger.com/support/how-to-fix-next-js-16-turbopack-build-errors-on-hostinger/)
- [How to deploy Prisma apps](https://www.hostinger.com/support/how-to-deploy-prisma-apps-on-hostinger-node-js-hosting/)
- [Connecting a Hostinger MySQL database to a Node.js application](https://www.hostinger.com/support/connecting-a-hostinger-mysql-database-to-a-node-js-application/)
- [How to create a new MySQL database](https://www.hostinger.com/support/1583542-how-to-create-a-new-mysql-database-in-hostinger/)
- [How to set up remote MySQL access](https://www.hostinger.com/support/1583546-how-to-set-up-remote-mysql-access-in-hostinger/)
- [Which database management system is used at Hostinger](https://www.hostinger.com/support/1583226-which-database-management-system-is-used-at-hostinger/)
- [How to add environment variables during deployment](https://www.hostinger.com/support/how-to-add-environment-variables-during-node-js-application-deployment/)
- [How to edit environment variables after deployment](https://www.hostinger.com/support/how-to-edit-or-add-environment-variables-after-deployment/)
- [How to connect a custom domain to a Node.js application](https://www.hostinger.com/support/how-to-connect-a-custom-domain-to-a-node-js-application/)
- [How to enable or disable HTTPS](https://www.hostinger.com/support/1583201-how-to-enable-or-disable-https-for-your-website-at-hostinger/)
- [How to redeploy a Node.js application](https://www.hostinger.com/support/how-to-redeploy-a-node-js-application/)
- [How to restore backups](https://www.hostinger.com/support/4283700-how-to-restore-backups-at-hostinger/)
- [How to download backups](https://www.hostinger.com/support/5981435-how-to-download-backups-at-hostinger/)
- [How to import a database](https://www.hostinger.com/support/how-to-import-a-database-from-the-hostinger-dashboard/)
- [Hostinger Node.js limits](https://www.hostinger.com/support/hostinger-node-js-limits-for-web-and-cloud-plans/)
- [Parameters and limits of hosting plans](https://www.hostinger.com/support/6976044-parameters-and-limits-of-hosting-plans-in-hostinger/)
- [New web and cloud hosting limits](https://www.hostinger.com/support/10717644-new-web-and-cloud-hosting-limits-at-hostinger/)
- [How to connect to a hosting plan via SSH](https://www.hostinger.com/support/1583245-how-to-connect-to-a-hosting-plan-via-ssh-in-hostinger/)
- [Instant rollback for Node.js websites](https://www.hostinger.com/changelog/instant-rollback-for-nodejs-websites)
