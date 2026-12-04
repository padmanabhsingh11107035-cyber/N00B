-- Incoming-call "ring" channel (ring:<user id>): only the person themselves, or someone who really shares a chat with them, may listen.
-- Before (20260923000036) ANY signed-in person could subscribe to any ring:<id> topic and see who calls that person.
-- The caller still has to subscribe to deliver a ring (a private channel only sends through a subscribed connection), so a real chat-mate
-- stays allowed: the same check as the send rule (shared chat that is not the Global Lounge, not the AI chat, not an admins-only chat).
-- Safe to run more than once. No data is touched.
drop policy if exists "ring channel members can receive" on "realtime"."messages";
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute $policy$
      create policy "ring channel members can receive" on "realtime"."messages"
        for select to authenticated
        using (
          realtime.topic() like 'ring:%'
          and (
            substring(realtime.topic() from 6) = auth.uid()::text
            or exists (
              select 1
              from public.chat_members cm1
              join public.chat_members cm2 on cm2.chat_id = cm1.chat_id
              join public.chats c on c.id = cm1.chat_id
              where cm1.user_id = auth.uid()
                and cm2.user_id::text = substring(realtime.topic() from 6)
                and not c.is_global_default
                and not c.is_ai
                and not c.only_admins_can_send
            )
          )
        )
    $policy$;
  end if;
end
$$;
