-- ONE-TIME: send the post-bonus offer to every user now.
-- Clears every account's last offer (and its 2-day cooldown), so the next time each person opens or refreshes the app Home page,
-- the server rolls them a fresh offer (5,000,000 - 30,000,000 points, valid 30 minutes) and the pop-up appears.
-- Run it ONCE; running it again simply re-sends the offer to everyone who has not got one in the meantime.
delete from public.post_bonus_offers;
