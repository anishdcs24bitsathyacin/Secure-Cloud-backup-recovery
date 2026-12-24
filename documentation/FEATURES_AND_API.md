# VaultSync feature and API reference

## Overview dashboard
The dashboard reads its metrics from `GET /api/dashboard/stats` and its recent policy/activity panels from `GET /api/backups` and `GET /api/backups/activity`.

## Backup policy fields
- `name`: policy display name.
- `source_label`: source folder/database label (metadata only in this build).
- `backup_type`: `Full`, `Incremental` or `Differential`.
- `schedule_label`: `Manual`, `Hourly`, `Daily` or `Weekly`.
- `retention_days`: integer from 1 through 3650.
- `description`: optional notes.
- `is_enabled`: whether the policy is enabled or paused.
- `next_run_at`: next schedule marker stored in MySQL; no scheduler worker currently consumes it.
- `status`: `Queued`, `Running`, `Completed` or `Failed` tracking field.

## API requests
All backup endpoints below require a valid JWT bearer token.

### Create a policy
`POST /api/backups`
```json
{
  "name": "Customer database daily",
  "source_label": "D:/data/customer-db",
  "backup_type": "Full",
  "schedule_label": "Daily",
  "retention_days": 30,
  "description": "Daily protection policy"
}
```

### Search and filter
`GET /api/backups?q=customer&status=Queued&enabled=true`

### Pause / enable
`PATCH /api/backups/:id/toggle`

### Queue a manual run
`POST /api/backups/:id/run`
This stores a `run_queued` event and changes the metadata status to `Queued`. It does not run a file copy without a separate worker.

### Activity history
`GET /api/backups/activity`

### Dashboard statistics
`GET /api/dashboard/stats`
Returns totals, enabled policy count, status counts, restore-request count, run requests in the last 24 hours and the sum of recorded `size_mb` values.

## Database additions
The idempotent initializer adds these columns to existing `backup_jobs` tables when absent:
- `retention_days INT UNSIGNED NOT NULL DEFAULT 30`
- `is_enabled TINYINT(1) NOT NULL DEFAULT 1`
- `description VARCHAR(500) NOT NULL DEFAULT ''`
- `next_run_at DATETIME NULL`

It also creates `backup_activity` with user and backup references. Existing application data is not dropped.
