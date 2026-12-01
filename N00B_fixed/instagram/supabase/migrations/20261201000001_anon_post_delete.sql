-- NOOB — the author of an anonymous post can delete the whole post, or one picture of it.
-- Anonymity is unchanged: the app can still not read the table and no function returns an author. The only new thing a person can learn is "is THIS post mine?" for their own posts.
-- Safe to run more than once.

-- Which of these posts are mine (only ever answers about the caller, never about anyone else).
create or replace function public.anon_my_posts(p_ids uuid[]) returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(m.id), '{}'::uuid[])
  from public.anon_messages m
  where auth.uid() is not null and m.author_id = auth.uid() and m.removed_at is null and m.id = any (coalesce(p_ids, '{}'::uuid[]));
$$;
revoke execute on function public.anon_my_posts(uuid[]) from public, anon;
grant execute on function public.anon_my_posts(uuid[]) to authenticated;

-- Delete the whole post (its pictures go to the deletion queue like every other removed file).
create or replace function public.anon_post_delete(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); keys text[]; k text;
begin
  if me is null then raise exception 'Please log in.' using errcode = '28000'; end if;
  update public.anon_messages
     set removed_at = now(), removed_by = me
   where id = p_id and author_id = me and removed_at is null
  returning coalesce(media_keys, case when media_key is not null then array[media_key] end) into keys;
  if not found then raise exception 'That post is not yours or is already gone.' using errcode = '42501'; end if;
  if keys is not null then foreach k in array keys loop perform public.queue_media_trash(k, 'anon_post_delete'); end loop; end if;
  return jsonb_build_object('ok', true, 'deleted', true);
end;
$$;
revoke execute on function public.anon_post_delete(uuid) from public, anon;
grant execute on function public.anon_post_delete(uuid) to authenticated;

-- Delete ONE picture of the post. If it was the last picture and there are no words, the whole post goes.
create or replace function public.anon_post_remove_media(p_id uuid, p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r record; keys text[]; left_keys text[];
begin
  if me is null then raise exception 'Please log in.' using errcode = '28000'; end if;
  select id, body, media_key, media_keys into r from public.anon_messages where id = p_id and author_id = me and removed_at is null for update;
  if not found then raise exception 'That post is not yours or is already gone.' using errcode = '42501'; end if;
  keys := coalesce(r.media_keys, case when r.media_key is not null then array[r.media_key] end, '{}'::text[]);
  if not (p_key = any (keys)) then raise exception 'That picture is not in this post.'; end if;
  left_keys := array_remove(keys, p_key);
  perform public.queue_media_trash(p_key, 'anon_post_remove_media');
  if cardinality(left_keys) = 0 and char_length(coalesce(r.body, '')) = 0 then
    update public.anon_messages set removed_at = now(), removed_by = me where id = p_id;
    return jsonb_build_object('ok', true, 'deleted', true);
  end if;
  update public.anon_messages
     set media_keys = case when cardinality(left_keys) = 0 then null else left_keys end,
         media_key = case when cardinality(left_keys) = 0 then null else left_keys[1] end
   where id = p_id;
  return jsonb_build_object('ok', true, 'deleted', false, 'mediaKeys', to_jsonb(left_keys));
end;
$$;
revoke execute on function public.anon_post_remove_media(uuid, text) from public, anon;
grant execute on function public.anon_post_remove_media(uuid, text) to authenticated;
