-- Fix: self-approval (allow_self_approval = true) failed with "violates check constraint dataset_sod" because the
-- original CHECK constraints forbid reviewed_by = created_by unconditionally. Found by supabase/tests/database/020_behaviour.sql.
--
-- The rule moves from a static CHECK to a trigger that reads the owner's setting, so separation of duties still holds
-- whenever self-approval is off. No data is changed.
--
-- down: supabase/migrations/down/20261207100000_fix_self_approval_constraint.down.sql

create or replace function private.enforce_sod() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if new.reviewed_by is not null and new.created_by is not null and new.reviewed_by = new.created_by
     and not private.self_approval_ok() then
    raise exception 'لا يمكن اعتماد ما رفعتِه بنفسك (مبدأ فصل المهام)' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function private.enforce_sod() from public, anon, authenticated;

alter table app.dataset drop constraint if exists dataset_sod;
alter table app.upload_batch drop constraint if exists sod_creator_not_reviewer;

create trigger dataset_sod before insert or update of reviewed_by, created_by on app.dataset
  for each row execute function private.enforce_sod();
create trigger upload_batch_sod before insert or update of reviewed_by, created_by on app.upload_batch
  for each row execute function private.enforce_sod();
