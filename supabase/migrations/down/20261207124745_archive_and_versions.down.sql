-- Reverts 20261207102000 without losing anything: old row versions move to app.dataset_row_history, archived items
-- stay with archived_at set (and become visible again), added columns are kept.
drop function if exists api.approve_hard_delete(uuid), api.request_hard_delete(text, uuid, text), api.archive(),
  api.restore_dashboard(uuid), api.restore_dataset(uuid), api.archive_dataset(uuid, text), api.dataset_versions(uuid),
  api.restore_dataset_version(uuid, int) cascade;
drop function if exists public.api_approve_hard_delete(uuid), public.api_request_hard_delete(text, uuid, text), public.api_archive(),
  public.api_restore_dashboard(uuid), public.api_restore_dataset(uuid), public.api_archive_dataset(uuid, text),
  public.api_dataset_versions(uuid), public.api_restore_dataset_version(uuid, int);
drop view app.dataset_row; drop view app.dataset; drop view app.dashboard;
create table if not exists app.dataset_row_history as select * from app.dataset_row_all where version_to is not null;
alter table app.dataset_row_history enable row level security;
delete from app.dataset_row_all where version_to is not null;  -- copied to dataset_row_history above
alter table app.dataset_row_all drop constraint dataset_row_all_pkey;
drop index if exists app.dataset_row_live;
alter table app.dataset_row_all add constraint dataset_row_pkey primary key (dataset_id, row_no);
alter table app.dataset_row_all rename to dataset_row;
alter table app.dataset_all rename to dataset;
alter table app.dashboard_all rename to dashboard;
-- api.edit_dataset / delete_dataset / delete_dashboard: re-apply their definitions from 20261206183930 and 20261206134435
-- (moved to api.* by 20261207101000) before using the app again.
