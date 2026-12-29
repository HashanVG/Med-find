# Supabase database

Existing deployments need no SQL changes for this folder reorganization. The numbered files are the previously supplied scripts with new names.

## Setup order

1. [schema.sql](schema.sql) is the original simplified schema for a new project only. It contains DROP TYPE CASCADE. Never rerun it against an existing deployment.
2. [001_delivery_orders.sql](migrations/001_delivery_orders.sql) adds delivery preferences, checkout and inventory updates.
3. [002_pharmacy_messaging.sql](migrations/002_pharmacy_messaging.sql) adds chat preferences, private photo storage and inbox functions.
4. [003_order_chat.sql](migrations/003_order_chat.sql) connects orders and messages and validates status changes.
5. [004_finished_orders.sql](migrations/004_finished_orders.sql) lets customers remove received orders from their own history while retaining pharmacy records and chat.

Use the Supabase SQL Editor for each missing migration in order. The base schema is not a complete production dump. In particular, the admin catalog expects a separate public.medicines table that the original schema does not define. Obtain its definition and access policies from the deployed project when provisioning a new database.

## Manual operations

- [preview_reset.sql](manual/preview_reset.sql) counts records and files without changing anything.
- [reset_all_medfind.sql](manual/reset_all_medfind.sql) permanently clears app records and all Auth accounts including admins. Only use it for an intentional full reset of a dedicated project, after backups and emptying Storage.

Never include the manual directory in automated migrations.
