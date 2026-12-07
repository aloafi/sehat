-- Reverts 20261207100000. NOT VALID keeps any self-approved rows that exist by then; new rows are checked again.
drop trigger if exists dataset_sod on app.dataset;
drop trigger if exists upload_batch_sod on app.upload_batch;
drop function if exists private.enforce_sod();
alter table app.dataset add constraint dataset_sod check (reviewed_by is null or created_by is null or reviewed_by <> created_by) not valid;
alter table app.upload_batch add constraint sod_creator_not_reviewer check (reviewed_by is null or created_by is null or reviewed_by <> created_by) not valid;
