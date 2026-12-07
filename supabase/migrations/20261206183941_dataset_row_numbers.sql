
create or replace function public.api_dataset(p_id uuid, p_limit integer default 10000)
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
begin
  if not private.can_see_dataset(p_id) then raise exception 'ليست لديك صلاحية لهذه البيانات' using errcode = '42501'; end if;
  return (select jsonb_build_object(
      'id', d.id, 'name', d.name, 'description', d.description, 'status', d.status, 'synthetic', d.is_synthetic,
      'columns', d.columns, 'rows_count', d.row_count, 'viz', d.viz, 'viz_source', d.viz_source, 'viz_at', d.viz_at,
      'created_at', d.created_at, 'folder', d.folder, 'sheet', d.sheet, 'modified', d.modified_after_approval,
      'rows', coalesce((select jsonb_agg(r.data order by r.row_no) from (
                 select x.data, x.row_no from app.dataset_row x where x.dataset_id = d.id order by x.row_no
                 limit least(greatest(p_limit, 1), 10000)) r), '[]'::jsonb),
      'row_nos', coalesce((select jsonb_agg(r.row_no order by r.row_no) from (
                 select x.row_no from app.dataset_row x where x.dataset_id = d.id order by x.row_no
                 limit least(greatest(p_limit, 1), 10000)) r), '[]'::jsonb))
    from app.dataset d where d.id = p_id);
end $function$;
