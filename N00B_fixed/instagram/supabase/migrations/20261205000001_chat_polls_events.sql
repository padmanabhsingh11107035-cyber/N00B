-- Chat polls and events (personal chats and groups). The poll / event itself is an ordinary message (locked like any text in an
-- end-to-end encrypted chat), so the server never sees the question or the options. Only WHO picked WHICH option NUMBER is kept here,
-- one row per person per message: choice = {1} or {0,2} for a poll, {0} going / {1} maybe / {2} can't go for an event.
-- Only people in the chat can answer or see answers. Deleting the message deletes its answers.

create table if not exists public.chat_answers (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  choice smallint[] not null,
  updated_at timestamptz not null default now(),
  primary key (message_id, user_id),
  constraint chat_answers_choice_ok check (cardinality(choice) between 1 and 12 and 0 <= all(choice) and 11 >= all(choice))
);
alter table public.chat_answers enable row level security;
revoke all on public.chat_answers from anon, authenticated;   -- read and written only through the two functions below

-- Pick (or change) an answer; an empty list takes the answer back.
create or replace function public.chat_answer_set(p_message uuid, p_choice smallint[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); chat uuid; picked smallint[];
begin
  if me is null then raise exception 'Please log in.' using errcode = '28000'; end if;
  select chat_id into chat from public.messages where id = p_message;
  if chat is null then raise exception 'That message is gone.'; end if;
  if not public.is_chat_member(chat) then raise exception 'You are not in this chat.' using errcode = '42501'; end if;
  select coalesce(array_agg(distinct x order by x), '{}') into picked from unnest(coalesce(p_choice, '{}')) x where x between 0 and 11;
  if cardinality(picked) = 0 then
    delete from public.chat_answers where message_id = p_message and user_id = me;
  else
    insert into public.chat_answers (message_id, user_id, choice, updated_at) values (p_message, me, picked, now())
    on conflict (message_id, user_id) do update set choice = excluded.choice, updated_at = now();
  end if;
  return jsonb_build_object('success', true, 'choice', to_jsonb(picked));
end;
$$;

-- The answers to some messages of one chat: { "<message id>": [ { "u": "<user id>", "c": [0, 2] }, ... ], ... }
create or replace function public.chat_answers_for(p_chat uuid, p_messages uuid[]) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  if auth.uid() is null or not public.is_chat_member(p_chat) then return '{}'::jsonb; end if;
  select coalesce(jsonb_object_agg(mid, list), '{}'::jsonb) into out from (
    select a.message_id::text as mid, jsonb_agg(jsonb_build_object('u', a.user_id, 'c', to_jsonb(a.choice)) order by a.updated_at) as list
    from public.chat_answers a join public.messages m on m.id = a.message_id
    where m.chat_id = p_chat and a.message_id = any (p_messages[1:100])
    group by a.message_id
  ) s;
  return out;
end;
$$;

revoke execute on function public.chat_answer_set(uuid, smallint[]) from public, anon;
revoke execute on function public.chat_answers_for(uuid, uuid[]) from public, anon;
grant execute on function public.chat_answer_set(uuid, smallint[]) to authenticated;
grant execute on function public.chat_answers_for(uuid, uuid[]) to authenticated;

-- A chat alert for a poll / event / location shows only its readable first line ("📊 Poll: ..."), never the card details after the
-- invisible separator U+2063.
create or replace function public.notification_hide_card_details() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.type = 'new_message' and new.message is not null and strpos(new.message, chr(8291)) > 0 then
    new.message := rtrim(split_part(new.message, chr(8291), 1), E' \n');
  end if;
  return new;
end;
$$;
drop trigger if exists notifications_hide_card_details on public.notifications;
create trigger notifications_hide_card_details before insert on public.notifications for each row execute function public.notification_hide_card_details();
