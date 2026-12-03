-- Polls never end: no time limit, every poll stays open for votes for ever.
-- Every existing poll is moved to the far future, a trigger keeps any new or changed poll there (so the old "how long" value the app sends is ignored),
-- and "show results when the poll ends" (which can no longer happen) becomes "after people vote".
update public.polls set ends_at = timestamptz '2100-01-01 00:00:00+00' where ends_at <> timestamptz '2100-01-01 00:00:00+00';
update public.polls set results_visibility = 'after_vote' where results_visibility = 'after_end';

create or replace function public.polls_no_end() returns trigger language plpgsql as $$
begin
  new.ends_at := timestamptz '2100-01-01 00:00:00+00';
  if new.results_visibility = 'after_end' then new.results_visibility := 'after_vote'; end if;
  return new;
end $$;

drop trigger if exists polls_no_end on public.polls;
create trigger polls_no_end before insert or update of ends_at, results_visibility on public.polls for each row execute function public.polls_no_end();
