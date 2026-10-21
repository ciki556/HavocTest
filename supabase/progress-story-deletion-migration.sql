create or replace function public.delete_progress_story(p_story_id uuid)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
    me uuid := auth.uid();
    image_path text;
begin
    if me is null then raise exception 'You must be logged in'; end if;

    delete from public.progress_stories
    where id = p_story_id and user_id = me
    returning progress_stories.image_path into image_path;
    if image_path is null then raise exception 'Progress story not found'; end if;

    return image_path;
end;
$$;

revoke execute on function public.delete_progress_story(uuid) from public, anon;
grant execute on function public.delete_progress_story(uuid) to authenticated;

notify pgrst, 'reload schema';
