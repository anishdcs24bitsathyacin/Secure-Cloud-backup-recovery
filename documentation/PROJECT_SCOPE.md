# VaultSync project scope and architecture

## Objective
Build a secure, local-first three-tier web application for managing backup policies, reviewing backup activity and tracking recovery requests.

## Architecture
1. **Presentation tier:** React, React Router, Axios and responsive CSS.
2. **Application tier:** Node.js, Express REST API, JWT authentication, validation and backup-policy business logic.
3. **Data tier:** MySQL tables for users, backup_jobs, restore_requests and backup_activity.

## Implemented modules
- Authentication: registration, login, bcrypt password hashing and JWT-protected APIs.
- Overview dashboard: policy counts, enabled policy count, status counts, completion ratio, recorded storage metadata and activity timeline.
- Backup policy management: create policies, select backup type, choose schedule label, set retention days, search/filter, pause/enable, queue manual run requests and delete policies.
- Activity trail: records policy creation, updates, enable/disable, run-queue and delete events.
- Recovery management: create restore requests for completed backup records owned by the signed-in user and view request history.
- Safe database initialization: create missing tables and add new columns without dropping existing records.

## Implementation boundary
This academic version manages backup and recovery **metadata/workflows**. The manual run endpoint queues a request and records it in MySQL; it does not copy actual files. Schedule values and next-run markers are stored but no background scheduler/worker is included. Actual backup and restore execution needs a worker, a filesystem/cloud object-storage adapter, encryption and key management, checksum verification, retention enforcement and tested restore procedures.
