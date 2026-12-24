# VaultSync — Secure Cloud-Based Real-Time Data Backup and Recovery Management System

A local-first, three-tier academic project using React, Express/Node.js and MySQL. The application provides authenticated backup-policy management, dashboard reporting, backup activity history and restore-request tracking.

## What is included

### Overview dashboard
- Total backup policies, enabled policies, completed jobs and failed jobs.
- Backup completion ratio and protection-health summary.
- Catalogued backup-size metric (based on `size_mb` metadata in MySQL).
- Recent backup policy list and audit/activity timeline.

### Backup management
- Create backup policies with name, source, backup method, schedule and retention days.
- Search and filter by run status and enabled/paused state.
- Enable or pause a policy.
- Queue a manual run request and view the event in the activity timeline.
- Delete a policy.

### Recovery center
- Submit a restore request for a completed backup record owned by the signed-in user.
- Review recovery-request history.

### Backend / security
- JWT authentication and bcrypt password hashing.
- User-scoped database queries and parameterized SQL.
- Helmet security headers, CORS and login rate limiting.
- MySQL additive schema migration. `npm run db:init` creates missing tables/columns without dropping existing data.
- Backup activity audit table and dashboard statistics endpoint.

## Important implementation boundary

This academic/local version stores backup **policy and operation metadata**. `Run now` queues a manual run request in MySQL; it does not copy actual files. Scheduled policy values and `next_run_at` are stored, but no scheduler/background worker is included. Actual backup and restore execution requires a worker, filesystem/object-storage adapter (such as S3), encryption/key management, checksum verification and restore testing. The storage-size metric reflects recorded `size_mb` values only; it is not a live cloud capacity measurement.

## Requirements
- Node.js 20 LTS or newer and npm.
- MySQL Server 8.x running locally.
- VS Code and a modern browser.

## Setup on Windows

1. Extract the ZIP and open the `secure-cloud-backup-recovery` folder in VS Code.
2. Copy `backend/.env.example` to `backend/.env` and configure your MySQL credentials and a private JWT secret.
3. Open a terminal in `backend`:

   ```bash
   npm install
   npm run db:init
   npm run dev
   ```

4. Open a second terminal in `frontend`:

   ```bash
   npm install
   npm run dev
   ```

5. Open `http://localhost:5173`. The API runs at `http://localhost:5000`.

Default demo login (created only if absent): `admin@backup.local` / `ChangeMe123!`. Change it after first login; alternatively register a new account.

## Environment configuration

Edit only `backend/.env` for the database connection:

```env
PORT=5000
CLIENT_ORIGIN=http://localhost:5173
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=YOUR_MYSQL_PASSWORD
DB_NAME=secure_backup_db
JWT_SECRET=USE_A_PRIVATE_RANDOM_SECRET_OF_AT_LEAST_32_CHARACTERS
JWT_EXPIRES_IN=8h
```

The frontend uses `VITE_API_URL=http://localhost:5000/api` in `frontend/.env` (copy from `.env.example` if you need to change it). Never put DB credentials or JWT secrets in frontend variables.

## API overview

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Register |
| POST | `/api/auth/login` | Login / JWT |
| GET | `/api/health` | API + database health |
| GET | `/api/dashboard/stats` | Overview statistics |
| GET | `/api/backups` | List/search/filter policies |
| POST | `/api/backups` | Create policy |
| PATCH | `/api/backups/:id` | Update policy metadata/status |
| PATCH | `/api/backups/:id/toggle` | Enable / pause policy |
| POST | `/api/backups/:id/run` | Queue manual run request |
| GET | `/api/backups/activity` | Latest activity events |
| DELETE | `/api/backups/:id` | Delete policy |
| GET | `/api/restores` | List recovery requests |
| POST | `/api/restores` | Create recovery request |

Protected endpoints require `Authorization: Bearer <JWT>`.

## Existing database upgrade

If you already used an earlier VaultSync ZIP, keep your existing `backend/.env`. Extract this project to a new folder, copy your existing `.env` into the new `backend` folder, run `npm install`, then `npm run db:init`. The initializer adds `retention_days`, `is_enabled`, `description`, `next_run_at` and the `backup_activity` table if missing. It does not drop existing user or backup data.

## Validation note

Backend JavaScript syntax and project packaging were checked. Full browser-to-MySQL execution could not be verified in this environment because the user's local MySQL service and credentials are not available. Install dependencies locally and run the setup steps above.
