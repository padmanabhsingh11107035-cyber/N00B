// @ts-nocheck
// Canned answers for the fake backend (see README.md). Every rpc is a function (args, ctx) => JSON; return undefined for "null".
// ctx = { state: 'full'|'empty'|'loading'|'error', admin: boolean, voted: boolean, user }.
// An rpc that is not in this table answers null and logs  [harness] no mock for rpc "<name>"  to the console.

const H = 3600e3, D = 24 * H;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const ahead = (ms: number) => new Date(Date.now() + ms).toISOString();
const day = (n: number) => new Date(Date.now() - n * D).toISOString().slice(0, 10);

export const FAKE_USER_ID = '7b0c1e52-3f1a-4c55-9a52-0d6d2f4b8e11';
export const makeUser = (admin: boolean) => ({
  id: FAKE_USER_ID, username: admin ? 'noob' : 'aarav.sharma', displayName: admin ? 'NOOB' : 'Aarav Sharma',
  email: 'aarav@example.com', avatar: '/noob-logo-circle.png', bio: 'Cricket, chai and bad puns.', accountType: 'public', isVerified: true, verificationTier: 'standard',
  followersCount: 1284, followingCount: 312, postsCount: 47, noobPoints: 187500000, isAdmin: admin, adminPermissions: admin ? [] : undefined, agreedToTerms: true
});

// people (Indian names, local pictures)
const PEOPLE = [
  { userId: 'p1', username: 'priya.nair', displayName: 'Priya Nair', avatar: '/avatars/amara.webp', isVerified: true },
  { userId: 'p2', username: 'rohan_k', displayName: 'Rohan Kulkarni', avatar: '/noob-logo-circle.png', isVerified: false },
  { userId: 'p3', username: 'ananya.iyer', displayName: 'Ananya Iyer', avatar: '/avatars/azura.webp', isVerified: false },
  { userId: 'p4', username: 'vikram.singh', displayName: 'Vikram Singh', avatar: '/avatars/amara-top.webp', isVerified: true }
];

// ---------------------------------------------------------------- NOOB Draw
const P = (id, kind, label, subtitle, rarity, weight, amount = null, ref = null) => ({ id, kind, label, subtitle, rarity, weight, amount, ref });
const PACKS = [
  { id: 'rookie', name: 'Rookie Spin', tagline: 'Free points, every week', price: 100000000, lastSpinAt: ago(9 * D), availableAt: null, prizes: [
    P('rk_1m', 'points', '1,000,000 Points', 'NOOB Points', 'common', 3200, 1e6), P('rk_2m', 'points', '2,000,000 Points', 'NOOB Points', 'common', 2600, 2e6),
    P('rk_5m', 'points', '5,000,000 Points', 'NOOB Points', 'uncommon', 1800, 5e6), P('rk_10m', 'points', '10,000,000 Points', 'NOOB Points', 'uncommon', 1000, 1e7),
    P('rk_25m', 'points', '25,000,000 Points', 'NOOB Points', 'rare', 600, 2.5e7), P('rk_stk', 'stickers', 'Starter Stickers', '3 exclusive animated stickers', 'rare', 400, null, 'spark,coin,clover'),
    P('rk_50m', 'points', '50,000,000 Points', 'NOOB Points', 'epic', 200, 5e7), P('rk_pro', 'pro', 'NOOB Pro Starter', '7 days of Pro', 'epic', 120),
    P('rk_100m', 'points', '100,000,000 Points', 'NOOB Points', 'legendary', 80, 1e8)] },
  { id: 'neon', name: 'Neon Spin', tagline: 'Stickers & live profiles', price: 100000000, lastSpinAt: null, availableAt: null, prizes: [
    P('nn_2m', 'points', '2,000,000 Points', 'NOOB Points', 'common', 3000, 2e6), P('nn_5m', 'points', '5,000,000 Points', 'NOOB Points', 'common', 2000, 5e6),
    P('nn_stk1', 'stickers', 'Neon Stickers', '4 exclusive animated stickers', 'uncommon', 1800, null, 'bolt,neon-heart,ghost,eye'), P('nn_10m', 'points', '10,000,000 Points', 'NOOB Points', 'uncommon', 1000, 1e7),
    P('nn_av1', 'live_avatar', 'Neon Pulse', 'Live profile picture', 'rare', 500, null, 'neon_pulse'), P('nn_av2', 'live_avatar', 'Aurora Wave', 'Live profile picture', 'rare', 400, null, 'aurora_wave'),
    P('nn_25m', 'points', '25,000,000 Points', 'NOOB Points', 'rare', 500, 2.5e7), P('nn_av3', 'live_avatar', 'Cyber Grid', 'Live profile picture', 'epic', 300, null, 'cyber_grid'),
    P('nn_stk2', 'stickers', 'Golden Stickers', '6 exclusive animated stickers', 'epic', 250, null, 'crown,gem,trophy,rocket,star,flame'),
    P('nn_av4', 'live_avatar', 'Holographic', 'Live profile picture', 'legendary', 150, null, 'holographic_foil')] },
  { id: 'royal', name: 'Royal Spin', tagline: 'NOOB Pro plans', price: 100000000, lastSpinAt: ago(2 * D), availableAt: ahead(5 * D + 3 * H), prizes: [
    P('ry_5m', 'points', '5,000,000 Points', 'NOOB Points', 'common', 3000, 5e6), P('ry_10m', 'points', '10,000,000 Points', 'NOOB Points', 'common', 2000, 1e7),
    P('ry_st7', 'pro', 'NOOB Pro Starter', '7 days of Pro', 'uncommon', 2000), P('ry_pl7', 'pro', 'NOOB Pro Plus', '7 days of Pro', 'rare', 1200), P('ry_pr7', 'pro', 'NOOB Pro', '7 days of Pro', 'rare', 800),
    P('ry_el7', 'pro', 'NOOB Pro Elite', '7 days of Pro', 'epic', 450), P('ry_ul7', 'pro', 'NOOB Pro Ultimate', '7 days of Pro', 'epic', 300),
    P('ry_pr30', 'pro', 'NOOB Pro', '30 days of Pro', 'legendary', 150), P('ry_ul30', 'pro', 'NOOB Pro Ultimate', '30 days of Pro', 'legendary', 100)] },
  { id: 'inferno', name: 'Inferno Spin', tagline: 'Millions of points', price: 100000000, lastSpinAt: ago(4 * D), availableAt: ahead(3 * D + 11 * H + 20 * 60e3), prizes: [
    P('if_10m', 'points', '10,000,000 Points', 'NOOB Points', 'common', 3000, 1e7), P('if_20m', 'points', '20,000,000 Points', 'NOOB Points', 'common', 2200, 2e7),
    P('if_30m', 'points', '30,000,000 Points', 'NOOB Points', 'uncommon', 1800, 3e7), P('if_50m', 'points', '50,000,000 Points', 'NOOB Points', 'uncommon', 1200, 5e7),
    P('if_100m', 'points', '100,000,000 Points', 'NOOB Points', 'rare', 900, 1e8), P('if_200m', 'points', '200,000,000 Points', 'NOOB Points', 'rare', 500, 2e8),
    P('if_300m', 'points', '300,000,000 Points', 'NOOB Points', 'epic', 200, 3e8), P('if_500m', 'points', '500,000,000 Points', 'NOOB Points', 'epic', 100, 5e8),
    P('if_750m', 'points', '750,000,000 Points', 'NOOB Points', 'legendary', 70, 7.5e8), P('if_1b', 'points', '1,000,000,000 Points', 'NOOB Points', 'legendary', 30, 1e9)] },
  { id: 'galaxy', name: 'Galaxy Spin', tagline: 'Legendary prizes', price: 250000000, lastSpinAt: ago(1 * D), availableAt: ahead(6 * D + 1 * H), prizes: [
    P('gx_25m', 'points', '25,000,000 Points', 'NOOB Points', 'common', 3000, 2.5e7), P('gx_50m', 'points', '50,000,000 Points', 'NOOB Points', 'common', 2500, 5e7),
    P('gx_100m', 'points', '100,000,000 Points', 'NOOB Points', 'uncommon', 1700, 1e8), P('gx_stk', 'stickers', 'Golden Stickers', '6 exclusive animated stickers', 'rare', 900, null, 'crown,gem,trophy,rocket,star,flame'),
    P('gx_el7', 'pro', 'NOOB Pro Elite', '7 days of Pro', 'rare', 700), P('gx_ul30', 'pro', 'NOOB Pro Ultimate', '30 days of Pro', 'epic', 400),
    P('gx_av', 'live_avatar', 'Royal Crown', 'Live profile picture', 'epic', 300, null, 'royal_crown'), P('gx_500m', 'points', '500,000,000 Points', 'NOOB Points', 'epic', 250, 5e8),
    P('gx_el30', 'pro', 'NOOB Pro Elite', '30 days of Pro', 'legendary', 120), P('gx_1b', 'points', '1,000,000,000 Points', 'NOOB Points', 'legendary', 70, 1e9),
    P('gx_ul90', 'pro', 'NOOB Pro Ultimate', '90 days of Pro', 'legendary', 40)] }
];
const withOdds = (pack) => { const t = pack.prizes.reduce((s, p) => s + p.weight, 0); return { ...pack, prizes: pack.prizes.map(({ weight, ...p }) => ({ ...p, odds: Math.round((weight / t) * 1000) / 10 })) }; };

const drawState = (ctx) => {
  const empty = ctx.state === 'empty';
  const packs = PACKS.map((p, i) => withOdds(empty ? { ...p, lastSpinAt: null, availableAt: ahead((i + 1) * D) } : p));
  return {
    now: new Date().toISOString(), freePeriod: 'week', packs,
    history: empty ? [] : [
      { pack: 'rookie', packName: 'Rookie Spin', label: '10,000,000 Points', rarity: 'uncommon', kind: 'points', message: '10,000,000 points were added to your balance.', at: ago(9 * D) },
      { pack: 'royal', packName: 'Royal Spin', label: 'NOOB Pro Plus', rarity: 'rare', kind: 'pro', message: '7 days of NOOB Pro Plus are now active.', at: ago(2 * D) },
      { pack: 'inferno', packName: 'Inferno Spin', label: '100,000,000 Points', rarity: 'rare', kind: 'points', message: null, at: ago(4 * D), paid: true, cost: 100000000 },
      { pack: 'galaxy', packName: 'Galaxy Spin', label: 'Golden Stickers', rarity: 'rare', kind: 'stickers', message: 'Six stickers were added to your sticker tray.', at: ago(1 * D) }
    ],
    ticker: empty ? [] : [
      { username: 'priya.nair', label: '500,000,000 Points', rarity: 'epic', packName: 'Galaxy Spin', at: ago(40 * 60e3) }, { username: 'rohan_k', label: 'Cyber Grid', rarity: 'epic', packName: 'Neon Spin', at: ago(3 * H) },
      { username: 'ananya.iyer', label: '1,000,000,000 Points', rarity: 'legendary', packName: 'Inferno Spin', at: ago(5 * H) }, { username: 'vikram.singh', label: 'NOOB Pro Ultimate', rarity: 'legendary', packName: 'Royal Spin', at: ago(9 * H) },
      { username: 'meera_d', label: '5,000,000 Points', rarity: 'uncommon', packName: 'Rookie Spin', at: ago(11 * H) }
    ],
    unlockedAvatars: empty ? [] : [{ id: 'neon_pulse', name: 'Neon Pulse', url: '/live-avatars/neon-pulse.svg' }, { id: 'aurora_wave', name: 'Aurora Wave', url: '/live-avatars/aurora-wave.svg' }]
  };
};

// ---------------------------------------------------------------- This or That
const totQ = (n, a, b, ea, eb, rA, myVote) => ({ id: 'tq' + n, seq: n, optionA: a, optionB: b, emojiA: ea, emojiB: eb, day: day(41 - n), isToday: n === 41, myVote: myVote ?? null, results: myVote !== undefined || n < 41 ? { a: rA, b: Math.max(0, 1000 + n * 7 - rA), total: 1000 + n * 7 } : null });
const TOT_PREV = () => [
  totQ(40, 'Chai', 'Coffee', '☕', '🧋', 612, 'a'), totQ(39, 'Beach holiday with friends', 'Mountain trek alone at sunrise', '🏖️', '🏔️', 388, 'b'), totQ(38, 'Cricket', 'Football', '🏏', '⚽', 701, 'a'),
  totQ(37, 'Biryani', 'Pizza', '🍛', '🍕', 543, 'a'), totQ(36, 'Reply instantly', 'Reply after two hours', '⚡', '🐢', 291, 'b'), totQ(35, 'Rain', 'Sunshine', '🌧️', '☀️', 478, 'a')
];
let totVote = null;
const totToday = (ctx) => (ctx.state === 'empty' ? null : totQ(41, 'Night owl', 'Early bird', '🦉', '🐦', 436, ctx.voted || totVote ? (totVote || 'a') : undefined));

// ---------------------------------------------------------------- Ask Me Anything
let ASK = null;
const askData = () => ASK ?? (ASK = [
  { id: 'aq1', body: 'What is the one song you have on repeat this week?', createdAt: ago(25 * 60e3), answer: null, answeredAt: null, answerPublic: false, reported: false },
  { id: 'aq2', body: 'Be honest, do you actually like cricket or do you just play it because everyone does?', createdAt: ago(3 * H), answer: null, answeredAt: null, answerPublic: false, reported: false },
  { id: 'aq3', body: 'Kya tum kabhi apni pehli kamai se kuch kharida tha? Kya?', createdAt: ago(9 * H), answer: null, answeredAt: null, answerPublic: false, reported: true },
  { id: 'aq4', body: 'hi 👋', createdAt: ago(1.2 * D), answer: null, answeredAt: null, answerPublic: false, reported: false },
  { id: 'aq5', body: 'Which game on NOOB should I try first? I only have 10 minutes a day.', createdAt: ago(2 * D), answer: 'Brick Escape. It is quick, it is clever, and the first ten levels fit inside one chai break.', answeredAt: ago(1.8 * D), answerPublic: true, reported: false },
  { id: 'aq6', body: 'Best street food in your city?', createdAt: ago(3 * D), answer: 'Pav bhaji from the cart outside the station. No contest. 🔥', answeredAt: ago(2.9 * D), answerPublic: true, reported: false },
  { id: 'aq7', body: 'Do you ever get tired of being online?', createdAt: ago(4 * D), answer: 'Yes. That is why I keep my phone in another room after 10 pm.', answeredAt: ago(3.5 * D), answerPublic: false, reported: false }
]);
const askInbox = (a, ctx) => {
  if (ctx.state === 'empty') return { questions: [], hasMore: false, counts: { new: 0, answered: 0 } };
  const all = askData(); const f = a.p_filter || 'new';
  const list = all.filter((q) => (f === 'all' ? true : f === 'answered' ? !!q.answer : !q.answer));
  return { questions: list, hasMore: false, counts: { new: all.filter((q) => !q.answer).length, answered: all.filter((q) => !!q.answer).length } };
};

// ---------------------------------------------------------------- Public Polls
const POLL_DEFS = [
  { id: 'pl1', seq: 12, q: 'Which festival do you look forward to the most?', opts: [['Diwali', 4210], ['Holi', 3188], ['Eid', 1904], ['Navratri', 2650], ['Christmas', 870]], by: 0, createdH: 3, endsH: 21, rule: 'after_vote' },
  { id: 'pl2', seq: 11, q: 'Best time to study?', opts: [['Early morning', 912], ['Late night', 1306]], by: 1, createdH: 30, endsH: 18, rule: 'always' },
  { id: 'pl3', seq: 10, q: 'Should NOOB add a daily streak for Ask Me Anything answers?', opts: [['Yes, please', 540], ['No, keep it relaxed', 211], ['Only a small badge', 388]], by: 3, createdH: 12, endsH: 60, rule: 'after_end' },
  { id: 'pl4', seq: 9, q: 'Which is the better snack for a long bus ride: a packet of masala chips, a box of homemade parathas, or fresh fruit from the stall at the last stop?', opts: [['Masala chips', 702], ['Parathas', 1480], ['Fresh fruit', 233]], by: 2, createdH: 100, endsH: -20, rule: 'always' },
  { id: 'pl5', seq: 8, q: 'Phone on silent during class?', opts: [['Always', 1802], ['Sometimes', 640], ['Never', 77]], by: 0, createdH: 200, endsH: -90, rule: 'always' },
  { id: 'pl6', seq: 7, q: 'Favourite NOOB corner?', opts: [['Reels', 3120], ['Games', 2411], ['Chat', 1966], ['Music Hub', 842], ['Draw', 1204], ['Studio', 503]], by: 'me', createdH: 50, endsH: 120, rule: 'after_vote' }
];
const POLL_VOTES = { pl2: 'pl2_o0', pl4: 'pl4_o1' };
const pollOf = (d, ctx) => {
  const ended = d.endsH <= 0; const myVote = (ctx.voted ? POLL_VOTES[d.id] || d.id + '_o0' : POLL_VOTES[d.id]) || null;
  const shown = ended || d.rule === 'always' || (d.rule === 'after_vote' && !!myVote);
  const mine = d.by === 'me'; const creator = mine ? { userId: FAKE_USER_ID, username: ctx.user.username, displayName: ctx.user.displayName, avatar: ctx.user.avatar, isVerified: true } : PEOPLE[d.by];
  const total = d.opts.reduce((s, o) => s + o[1], 0);
  return { id: d.id, seq: d.seq, question: d.q, options: d.opts.map((o, i) => ({ id: d.id + '_o' + i, position: i, label: o[0], votes: shown ? o[1] : null })), creator, createdAt: ago(d.createdH * H), endsAt: ahead(d.endsH * H),
    ended, status: ended ? 'completed' : 'active', resultsVisibility: d.rule, resultsShown: shown, totalVotes: shown ? total : null, myVote, isMine: mine };
};
const pollList = (a, ctx) => {
  if (ctx.state === 'empty') return { polls: [], hasMore: false };
  const tab = a.p_tab || 'active'; const polls = POLL_DEFS.map((d) => pollOf(d, ctx)).filter((p) => (tab === 'mine' ? p.isMine : tab === 'ended' ? p.ended : !p.ended));
  return { polls, hasMore: false };
};

// ---------------------------------------------------------------- Anonymous messages
const ANON = [
  ['Exams are coming and I have not opened a single book. Anyone else?', 14 * 60e3], ['Thank you to whoever fixed the broken swing in the park. It made my little sister so happy.', 2 * H],
  ['Sometimes I just want to say I am proud of my best friend and never find the words. So: I am proud of you, S.', 5 * H], ['Why is the canteen samosa suddenly so small? Asking for a hungry nation.', 8 * H],
  ['I deleted my streak on purpose. Feels lighter.', 1.1 * D], ['To the person who left a note on my cycle: yes, I will fix the brake today. 😅', 1.4 * D],
  ['Does anyone else think the 7 am class should be illegal?', 2 * D], ['Be kind. Everyone is carrying something you cannot see.', 3 * D]
].map(([body, ms], i) => ({ id: 'an' + (i + 1), body, createdAt: ago(ms) }));
const anonFeed = (ctx) => (ctx.state === 'empty' ? { messages: [], hasMore: false } : { messages: ANON, hasMore: false });
const anonAdmin = (ctx) => (ctx.state === 'empty' ? { messages: [], hasMore: false } : { messages: ANON.map((m, i) => ({ ...m, hidden: i === 3, reportCount: [0, 0, 0, 3, 0, 1, 0, 0][i], reasons: i === 3 ? ['Spam or advertising', 'Something else', 'Spam or advertising'] : i === 5 ? ['Harassment or hate'] : [] })), hasMore: false });

// ---------------------------------------------------------------- NOOB Forms
const o = (id, label) => ({ id, label });
const QS = [
  { id: 'q1', type: 'short', title: 'Your name', required: true }, { id: 'q2', type: 'email', title: 'Email address', required: true },
  { id: 'q3', type: 'multiple_choice', title: 'Which session will you attend?', required: true, options: [o('a', 'Morning (9 am)'), o('b', 'Afternoon (2 pm)'), o('c', 'Evening (6 pm)')] },
  { id: 'q4', type: 'scale', title: 'How excited are you?', min: 1, max: 5, minLabel: 'Meh', maxLabel: 'Very!' },
  { id: 'q5', type: 'checkboxes', title: 'What should we bring?', options: [o('x', 'Snacks'), o('y', 'Speakers'), o('z', 'Board games')], allowOther: true },
  { id: 'q6', type: 'paragraph', title: 'Anything else we should know?', placeholder: 'Type here' }
];
const DRAFT = { questions: QS, settings: { presentation: 'classic', showProgress: true, confirmMessage: 'Thank you! See you there.' }, theme: { id: 'classic' } };
const FORM = (id, title, description, status, count, daysAgo) => ({ owner_id: FAKE_USER_ID, id, title, description, slug: status === 'draft' ? null : 'cs-' + id, status, draft: DRAFT, published: status === 'draft' ? null : DRAFT, version: 1, response_count: count, starred: id === 'f1',
  folder: null, archived_at: null, deleted_at: null, published_at: status === 'draft' ? null : ago(daysAgo * D), created_at: ago((daysAgo + 5) * D), updated_at: ago(daysAgo * D) });
const FORMS = () => [FORM('f1', 'Diwali get-together RSVP', 'Tell us who is coming and what you will bring.', 'published', 128, 2), FORM('f2', 'Customer feedback', 'How was your order from the NOOB shop?', 'published', 36, 9),
  FORM('f3', 'Club registration 2026', 'Cricket, chess and coding club.', 'closed', 412, 40), FORM('f4', 'Untitled form', '', 'draft', 0, 0)];


// ---------------------------------------------------------------- Mood Status
// &mood=none = I have no mood set; &long=1 = very long note / names; state=empty = nobody shares a mood
const moodQ = (k) => new URLSearchParams(location.search).get(k);
let moodMine = undefined;
const myMood = (ctx) => {
  if (moodMine !== undefined) return moodMine;
  if (ctx.state === 'empty' || moodQ('mood') === 'none') return null;
  return { mood: 'happy', note: moodQ('long') === '1' ? 'Finally finished the whole semester project and the demo went far better than anyone in the team expected, so tonight is chai and a very long walk' : 'Chai, cricket and a free evening', updatedAt: ago(2 * H), visibility: 'followers', expiresAt: ahead(11 * H) };
};
const MOOD_PEOPLE = () => {
  const long = moodQ('long') === '1';
  return [
    { ...PEOPLE[0], mood: 'excited', note: long ? 'Got the internship offer from the company I wanted most, still shaking, calling everyone I know right now!!' : 'Got the internship offer!', updatedAt: ago(12 * 60e3) },
    { ...PEOPLE[1], displayName: long ? 'Rohan Kulkarni-Deshpande the Third of Pune' : 'Rohan Kulkarni', mood: 'tired', note: '', updatedAt: ago(1.5 * H) },
    { ...PEOPLE[2], mood: 'loved', note: 'Mom made rajma chawal', updatedAt: ago(3 * H) },
    { ...PEOPLE[3], mood: 'angry', note: 'Third power cut today', updatedAt: ago(5 * H) },
    { userId: 'p5', username: 'meera.j', displayName: 'Meera Joshi', avatar: '', isVerified: false, mood: 'bored', note: '', updatedAt: ago(9 * H) },
    { userId: 'p6', username: 'kabir.m', displayName: 'Kabir Mehta', avatar: '', isVerified: false, mood: 'confident', note: 'Presentation at 10', updatedAt: ago(20 * H) }
  ];
};
const moodPage = (ctx, filter) => (ctx.state === 'empty' ? { moods: [], hasMore: false } : { moods: MOOD_PEOPLE().filter((m) => !filter || m.mood === filter), hasMore: false });


// ---------------------------------------------------------------- Messages (page=chat)
const CHAT_PEOPLE = () => [
  ...PEOPLE.map((p) => ({ id: p.userId, username: p.username, displayName: p.displayName, avatar: p.avatar, isVerified: p.isVerified })),
  { id: 'p5', username: 'meera_d', displayName: 'Meera Desai', avatar: '/avatars/azura.webp', isVerified: false },
  { id: 'p6', username: 'kabir.m', displayName: 'Kabir Malhotra', avatar: '/noob-logo-circle.png', isVerified: true },
  { id: 'p7', username: 'sana.sheikh', displayName: 'Sana Sheikh', avatar: '/avatars/amara.webp', isVerified: false }
];
const meUser = () => ({ id: FAKE_USER_ID, username: 'aarav.sharma', displayName: 'Aarav Sharma', avatar: '/noob-logo-circle.png', isVerified: true });
const CHAT_TEXTS = [
  ['p1', 'Hey everyone, Diwali plan is on for Saturday!'], ['p2', 'Count me in. I will bring the sweets'], ['me', 'Great. @priya.nair can you book the terrace?'],
  ['p1', 'Done. Here is the map https://maps.example.com/terrace'], ['p3', 'Can we start at 6? Office ends late'], ['me', '6 works for me'],
  ['p4', 'I will get the speakers and lights'], ['p2', 'Rangoli stuff is with Meera, right?'], ['p5', 'Yes, bought it today'], ['me', 'Perfect, see you all there'],
  ['p1', 'Reminder: no crackers on the terrace please'], ['p3', 'Haha noted, sparklers only'],
  ['p1', '📍 Location: Sunrise Terrace\n\u2063' + JSON.stringify({ k: 'loc', lat: 19.0760, lng: 72.8777, name: 'Sunrise Terrace', addr: 'Linking Road, Bandra West, Mumbai, 400050' })],
  ['me', '📊 Poll: What time do we start?\n\u2063' + JSON.stringify({ k: 'poll', q: 'What time do we start?', o: ['5 pm', '6 pm', '7 pm'] })],
  ['p2', '📅 Event: Diwali on the terrace\n\u2063' + JSON.stringify({ k: 'event', t: 'Diwali on the terrace', at: '2026-12-12T12:30:00.000Z', end: '2026-12-12T17:30:00.000Z', place: 'Sunrise Terrace, Bandra', note: 'Bring a diya each. Sparklers only!' })]
];
const mkMsg = (chatId, i, who, text, base) => {
  const sender = who === 'me' ? meUser() : CHAT_PEOPLE().find((x) => x.id === who);
  return { id: chatId + '_m' + i, chatId, senderId: sender.id, senderUsername: sender.username, senderDisplayName: sender.displayName, senderAvatar: sender.avatar, text, createdAt: new Date(base + i * 60e3).toISOString() };
};
const CHAT_DEFS = [
  { id: 'c_lounge', group: true, name: 'NOOB Global Lounge', ids: ['p1', 'p2', 'p3', 'p4'], unread: 12, pinned: true, last: 'Priya: Welcome to the Lounge!', ago: 4 * 60e3, glob: true },
  { id: 'c_diwali', group: true, name: 'Diwali Plan', ids: ['p1', 'p2', 'p3', 'p4', 'p5'], unread: 3, last: 'Sana: sparklers only', ago: 20 * 60e3 },
  { id: 'c_priya', ids: ['p1'], unread: 2, last: 'Did you see the match?', ago: 50 * 60e3 },
  { id: 'c_rohan', ids: ['p2'], unread: 0, last: 'You: haha ok', ago: 3 * H },
  { id: 'c_ananya', ids: ['p3'], unread: 0, last: 'Send me the notes', ago: 5 * H },
  { id: 'c_vikram', ids: ['p4'], unread: 1, last: 'Bro the new reel is fire', ago: 9 * H },
  { id: 'c_cricket', group: true, name: 'Cricket Gang', ids: ['p6', 'p2', 'p4'], unread: 0, last: 'Kabir: Sunday 7 am, nets', ago: 1 * D },
  { id: 'c_meera', ids: ['p5'], unread: 0, last: 'Thanks a lot!', ago: 2 * D }
];
const chatList = () => CHAT_DEFS.map((d) => ({
  id: d.id, isGroup: !!d.group, groupName: d.name, name: d.name, avatar: d.group ? '/noob-logo-circle.png' : undefined, isGlobalDefault: !!d.glob, isEncryptable: false,
  participants: [meUser(), ...d.ids.map((i) => ({ ...CHAT_PEOPLE().find((x) => x.id === i), isFollowing: true }))],
  lastMessage: { id: d.id + '_last', chatId: d.id, senderId: d.ids[0], senderUsername: 'x', text: d.last, createdAt: ago(d.ago) },
  unreadCount: d.unread, isPinned: !!d.pinned, isMuted: false, themeColor: '#0E4B37', vanishMode: false, readReceiptsEnabled: true, createdAt: ago(30 * D), creatorId: FAKE_USER_ID, adminIds: [FAKE_USER_ID]
}));
// ---------------------------------------------------------------- Admin: User's data (the green map)
// 64 made-up people: many in India, the rest around the world; a few with only a country, a few with a place the gazetteer does not know, a few with nothing.
const UD_PLACES: Array<[string, string, string]> = [
  ['Mumbai', 'Maharashtra', 'IN'], ['Mumbai', 'Maharashtra', 'IN'], ['Mumbai', 'Maharashtra', 'IN'], ['Pune', 'Maharashtra', 'IN'], ['Pune', 'Maharashtra', 'IN'], ['Nagpur', 'Maharashtra', 'IN'],
  ['Delhi', 'Delhi', 'IN'], ['Delhi', 'Delhi', 'IN'], ['Noida', 'Uttar Pradesh', 'IN'], ['Gurugram', 'Haryana', 'IN'], ['Lucknow', 'Uttar Pradesh', 'IN'], ['Kanpur', 'Uttar Pradesh', 'IN'],
  ['Bengaluru', 'Karnataka', 'IN'], ['Bengaluru', 'Karnataka', 'IN'], ['Bengaluru', 'Karnataka', 'IN'], ['Mysuru', 'Karnataka', 'IN'], ['Chennai', 'Tamil Nadu', 'IN'], ['Chennai', 'Tamil Nadu', 'IN'],
  ['Coimbatore', 'Tamil Nadu', 'IN'], ['Hyderabad', 'Telangana', 'IN'], ['Hyderabad', 'Telangana', 'IN'], ['Kolkata', 'West Bengal', 'IN'], ['Kolkata', 'West Bengal', 'IN'], ['Ahmedabad', 'Gujarat', 'IN'],
  ['Surat', 'Gujarat', 'IN'], ['Jaipur', 'Rajasthan', 'IN'], ['Jodhpur', 'Rajasthan', 'IN'], ['Bhopal', 'Madhya Pradesh', 'IN'], ['Indore', 'Madhya Pradesh', 'IN'], ['Patna', 'Bihar', 'IN'],
  ['Kochi', 'Kerala', 'IN'], ['Thiruvananthapuram', 'Kerala', 'IN'], ['Chandigarh', 'Chandigarh', 'IN'], ['Guwahati', 'Assam', 'IN'], ['Bhubaneswar', 'Odisha', 'IN'], ['Dehradun', 'Uttarakhand', 'IN'],
  ['Some Small Town', 'Karnataka', 'IN'], ['', 'Punjab', 'IN'], ['', '', 'IN'], ['', '', 'IN'],
  ['Dubai', 'Dubai', 'AE'], ['Dubai', 'Dubai', 'AE'], ['Doha', '', 'QA'], ['Riyadh', '', 'SA'], ['London', 'England', 'GB'], ['Manchester', 'England', 'GB'], ['New York', 'New York', 'US'],
  ['San Francisco', 'California', 'US'], ['Ashburn', 'Virginia', 'US'], ['Toronto', 'Ontario', 'CA'], ['Sydney', 'New South Wales', 'AU'], ['Singapore', '', 'SG'], ['Kuala Lumpur', '', 'MY'],
  ['Dhaka', 'Dhaka', 'BD'], ['Kathmandu', '', 'NP'], ['Karachi', 'Sindh', 'PK'], ['Berlin', 'Berlin', 'DE'], ['Paris', '', 'FR'], ['Lagos', '', 'NG'], ['Nairobi', '', 'KE'],
  ['Sao Paulo', '', 'BR'], ['Tokyo', '', 'JP'], ['Atlantis', 'Nowhere', 'ZZ'], ['', '', '']
];
const UD_NAMES = ['aarav','vivaan','aditya','krish','ishaan','kabir','reyansh','vihaan','arjun','sai','ananya','diya','myra','aadhya','saanvi','kiara','navya','riya','pari','anika'];
// the connection's own coordinates (IP geolocation: usually the city). Every 7th person has none (an old visit): the page falls back to the place name.
const UD_GEO: Record<string, [number, number]> = {
  Mumbai: [19.076, 72.878], Pune: [18.52, 73.857], Nagpur: [21.146, 79.088], Delhi: [28.614, 77.209], Noida: [28.535, 77.391], Gurugram: [28.459, 77.027], Lucknow: [26.847, 80.947],
  Kanpur: [26.449, 80.332], Bengaluru: [12.972, 77.594], Mysuru: [12.296, 76.639], Chennai: [13.083, 80.271], Coimbatore: [11.017, 76.956], Hyderabad: [17.385, 78.487], Kolkata: [22.573, 88.364],
  Ahmedabad: [23.023, 72.572], Surat: [21.196, 72.83], Jaipur: [26.912, 75.787], Jodhpur: [26.239, 73.024], Bhopal: [23.26, 77.413], Indore: [22.72, 75.857], Patna: [25.594, 85.138],
  Kochi: [9.932, 76.267], Thiruvananthapuram: [8.524, 76.937], Chandigarh: [30.733, 76.779], Guwahati: [26.145, 91.736], Bhubaneswar: [20.296, 85.825], Dehradun: [30.317, 78.032],
  Dubai: [25.205, 55.271], Doha: [25.286, 51.533], Riyadh: [24.714, 46.675], London: [51.507, -0.128], Manchester: [53.481, -2.243], 'New York': [40.713, -74.006],
  'San Francisco': [37.775, -122.419], Ashburn: [39.044, -77.487], Toronto: [43.653, -79.383], Sydney: [-33.869, 151.209], Singapore: [1.352, 103.82], 'Kuala Lumpur': [3.139, 101.687],
  Dhaka: [23.811, 90.412], Kathmandu: [27.717, 85.324], Karachi: [24.861, 67.01], Berlin: [52.52, 13.405], Paris: [48.857, 2.352], Lagos: [6.524, 3.379], Nairobi: [-1.286, 36.82],
  'Sao Paulo': [-23.55, -46.633], Tokyo: [35.677, 139.65]
};
const UD_IP = (i: number, k: number) => `${[203, 198, 192][k % 3]}.${[0, 51, 0][k % 3]}.${[113, 100, 2][k % 3]}.${(i * 13 + k * 29) % 250 + 1}`;
const udRows = () => UD_PLACES.map(([city, region, country], i) => {
  const name = UD_NAMES[i % UD_NAMES.length];
  const known = city || region || country;
  const lastAt = i % 9 === 8 ? null : ago((i % 7 === 0 ? 2 + (i % 5) : 5 + i * 37) * 60e3 * (i % 3 === 0 ? 1 : 24));
  const moved = i % 5 === 0 && known;
  const g = UD_GEO[city];
  const wob = (n: number) => ((i * 37 + n * 11) % 100) / 5000;   // the connection is near the city, not always exactly at its centre
  const geo = g && i % 7 !== 3 ? { lat: Math.round((g[0] + wob(1)) * 1000) / 1000, lng: Math.round((g[1] + wob(2)) * 1000) / 1000 } : { lat: null, lng: null };
  const platform = ['pwa', 'web', 'app'][i % 3], device = ['Phone', 'Phone', 'Computer', 'Tablet'][i % 4];
  return {
    id: 'ud-' + String(i).padStart(3, '0'), username: name + '.' + String(100 + i * 7), displayName: name[0].toUpperCase() + name.slice(1) + ' ' + ['Sharma', 'Nair', 'Iyer', 'Singh', 'Rao', 'Khan', 'Patel', 'Das'][i % 8], createdAt: ago((20 + i * 5) * D),
    signup: known ? { city: moved ? 'Pune' : city || null, region: moved ? 'Maharashtra' : region || null, country: moved ? 'IN' : country || null, source: moved ? 'profile' : 'visit', ...(moved ? { lat: null, lng: null } : geo), ip: UD_IP(i, 0), platform, device } : null,
    last: known && lastAt ? { city: city || null, region: region || null, country: country || null, at: lastAt, ...geo, ip: UD_IP(i, 1), platform, device } : null
  };
});
// ---------------------------------------------------------------- the table of rpc answers
const MEET_AT = (d, h) => { const t = new Date(); t.setDate(t.getDate() + d); t.setHours(h, 0, 0, 0); return t.toISOString(); };
const MEET = (id, title, d, h, extra = {}) => ({ id, hostId: 'u-me', createdBy: 'u-me', hostUsername: 'noob', title, description: '', meetingType: 'meeting', instant: false, scheduledFor: MEET_AT(d, h), durationMinutes: 60, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, recurrence: 'none', recurrenceInterval: 1, meetingCode: '8412093317', usesPersonalId: false, hasPasscode: true, passcode: 'K7Q2XA', waitingRoom: true, waitingRoomTitle: '', waitingRoomMessage: '', joinBeforeHost: false, chatEnabled: true, hostOnlyScreenShare: false, registrationRequired: false, registrationApproval: 'auto', breakoutEnabled: false, breakoutRooms: [], interpretation: [], reminderMinutes: 10, includePasscodeInInvite: true, status: 'scheduled', createdAt: MEET_AT(-1, 9), isHost: true, canManage: true, invitedCount: 0, ...extra });
export const rpcMocks = {
  // Shop NOOB: the person's saved details, addresses and orders (?page=shop)
  get_shop_details: () => ({ details: { fullName: 'Aarav Mehta', phone: '9876543210', email: 'aarav@example.com', addressLine1: '12 Lake View Road', city: 'Ahmedabad', state: 'Gujarat', pincode: '380015' } }),
  my_shop_addresses: () => ({ success: true, addresses: [{ id: 'ad1', label: 'Home', isDefault: true, fullName: 'Aarav Mehta', phone: '9876543210', altPhone: '', addressLine1: '12 Lake View Road', addressLine2: 'Flat 4B', landmark: 'Near the park', city: 'Ahmedabad', state: 'Gujarat', pincode: '380015', deliveryNotes: '' }] }),
  my_store_orders: () => ({ orders: [
    { id: 'o1', orderNo: 1042, status: 'confirmed', deliveryMethod: 'delivery', paymentMethod: 'cash', subtotal: 1848, deliveryFee: 0, total: 1848, note: '', contact: { fullName: 'Aarav Mehta' }, items: [{ productId: 'prod0', name: 'NOOB Classic Hoodie', variantKey: 'Size=M', variantLabel: 'Size: M', unitPrice: 1499, quantity: 1, image: null }, { productId: 'prod2', name: 'Ceramic Coffee Mug', variantKey: null, variantLabel: null, unitPrice: 349, quantity: 1, image: null }], statusHistory: [{ status: 'placed', at: new Date(Date.now() - 864e5).toISOString(), by: 'customer' }, { status: 'confirmed', at: new Date(Date.now() - 4e7).toISOString(), by: 'shop' }], createdAt: new Date(Date.now() - 864e5).toISOString(), updatedAt: new Date().toISOString() },
    { id: 'o2', orderNo: 1001, status: 'completed', deliveryMethod: 'pickup', paymentMethod: 'upi', subtotal: 149, deliveryFee: 0, total: 149, note: '', contact: { fullName: 'Aarav Mehta' }, items: [{ productId: 'prod4', name: 'Sticker Pack', variantKey: null, variantLabel: null, unitPrice: 149, quantity: 1, image: null }], statusHistory: [{ status: 'placed', at: new Date(Date.now() - 20 * 864e5).toISOString(), by: 'customer' }, { status: 'completed', at: new Date(Date.now() - 19 * 864e5).toISOString(), by: 'shop' }], createdAt: new Date(Date.now() - 20 * 864e5).toISOString(), updatedAt: new Date().toISOString() },
  ] }),
  // Shop NOOB shelf (?page=shop): made-up products with drawn pictures
  list_store_products: (a, ctx) => (ctx.state === 'empty' ? [] : ([
    ['NOOB Classic Hoodie, heavyweight cotton fleece, black', 1499, 210, true, 40, [{ name: 'Size', values: ['S', 'M', 'L', 'XL'] }]],
    ['Wireless Earbuds with charging case, 30 hour battery', 899, 160, true, 3, []],
    ['Ceramic Coffee Mug, 350 ml, matte finish', 349, 25, true, null, [{ name: 'Colour', values: ['White', 'Sand'] }]],
    ['Desk Lamp, LED, three light levels, USB-C', 1199, 45, false, 0, []],
    ['Sticker Pack: 20 NOOB stickers, waterproof vinyl', 149, 300, true, 120, []],
    ['Canvas Tote Bag', 499, 95, true, 12, []],
  ] as any[]).map(([name, price, hue, inStock, stock, options], i) => ({
    id: 'prod' + i, name, title: name, price, description: name, inStock, stock, options, variants: [], createdAt: new Date(Date.now() - i * 864e5).toISOString(),
    media: [{ type: 'photo', url: 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="hsl(${hue} 40% 92%)"/><circle cx="50" cy="52" r="26" fill="hsl(${hue} 60% 45%)"/></svg>`) }],
  }))),
  // Live Lounge meetings (?page=mlist, ?page=mdetail, ?page=mform)
  my_live_lounge_meetings: (a, ctx) => (ctx.state === 'empty' ? [] : [
    MEET('m1', 'Physics doubt clearing', 0, 18, { liveRoomId: 'room1', invitedCount: 4 }),
    MEET('m2', 'Weekly design review with the whole NOOB team', 1, 11, { recurrence: 'weekly', invitedCount: 6 }),
    MEET('m3', 'Interview: Kabir', 1, 16, { isHost: false, canManage: false, hostUsername: 'kabir.xo', meetingType: 'interview' }),
    MEET('m4', 'Movie night planning', 5, 21, { invitedCount: 12 }),
  ]),
  live_lounge_meeting_details: () => MEET('m1', 'Physics doubt clearing', 0, 18, { description: 'Bring your NCERT doubts from chapter 4 and 5. We will go one by one.', recurrence: 'weekly', invitees: [
    { userId: 'mu0', username: 'priya.nair', avatar: '', joined: true }, { userId: 'mu1', username: 'kabir.xo', avatar: '', joined: false }, { userId: 'mu2', username: 'ananya.r', avatar: '', joined: true }, { userId: 'mu3', username: 'rohan_k', avatar: '', joined: false, registration: 'pending' }
  ], registrations: [], restrictUsers: true }),
  live_lounge_my_personal_id: () => '5550123456',
  my_live_lounge_assistants: () => ({ allowed: [{ userId: 'mu0', username: 'priya.nair', avatar: '' }], hostsForMe: [] }),
  // NOOB Rooms / Guess the Song (?page=rooms, ?page=song): ?state=empty = no rooms
  public_platform_settings: () => ({ disabledFeatures: [], noobRoomsEnabled: true, signupsEnabled: true }),
  list_noob_rooms: (a, ctx) => (ctx.state === 'empty' ? [] : [
    { id: 'ra', name: 'Guess the Song', category: 'Game', description: '', activityType: 'guess_song', participantCount: 4, host: null, createdAt: new Date().toISOString() },
    { id: 'rb', name: 'Meme Battle', category: 'Game', description: '', activityType: 'meme_battle', participantCount: 0, host: null, createdAt: new Date().toISOString() },
    { id: 'rc', name: 'Truth or Dare', category: 'Game', description: '', activityType: 'truth_or_dare', participantCount: 2, host: null, createdAt: new Date().toISOString() },
    { id: 'r1', name: 'Late Night Vibes', category: 'Vibe', description: 'Lo-fi, chill talk, no pressure', activityType: null, participantCount: 7, host: { username: 'priya.nair', avatar: '' }, createdAt: new Date().toISOString() },
    { id: 'r2', name: 'Valorant squad up', category: 'Gaming', description: 'Need 2 more for ranked', activityType: null, participantCount: 3, host: { username: 'kabir.xo', avatar: '' }, createdAt: new Date().toISOString() },
    { id: 'r3', name: 'Board exam grind — physics doubts', category: 'Study', description: '', activityType: null, participantCount: 1, host: { username: 'a_very_long_username_for_testing_the_fit', avatar: '' }, createdAt: new Date().toISOString() },
  ]),
  get_song_guess_round: (a, ctx) => ({ roundNumber: 42, tracksReady: ctx.state !== 'empty', phaseEndsAt: new Date(Date.now() + 14000).toISOString(), options: ['Kesariya', 'Tum Hi Ho', 'Apna Bana Le', 'Heeriye'], clipUrl: null, youtubeVideoId: null, clipStartSeconds: 0, clipLengthSeconds: 10, myScore: 12, myAnswer: new URLSearchParams(location.search).get('answered') === '1' ? { chosenIndex: 1, isCorrect: false } : null, revealedTitle: new URLSearchParams(location.search).get('answered') === '1' ? 'Kesariya' : null }),
  fetch_song_guess_leaderboard: () => [
    { userId: 'u-a', username: 'priya.nair', avatar: '', isVerified: true, points: 48 },
    { userId: 'u-b', username: 'kabir.xo', avatar: '', isVerified: false, points: 31 },
    { userId: 'u-c', username: 'a_very_long_username_for_testing_the_fit', avatar: '', isVerified: true, points: 19 },
  ],
  // Daily NOOB (?page=daily): ?state=empty = no entries, ?submitted=1 = you already entered
  get_daily_challenge: () => ({ challengeDate: new Date().toISOString().slice(0, 10), prompt: 'Show us the best view from where you are right now', hasSubmitted: new URLSearchParams(location.search).get('submitted') === '1', myVoteEntryId: 'e2' }),
  fetch_daily_challenge_entries: (a, ctx) => (ctx.state === 'empty' ? [] : [
    { id: 'e1', userId: 'u-a', username: 'priya.nair', userAvatar: '', isVerified: true, mediaUrl: 'https://picsum.photos/seed/dn1/800/600', mediaType: 'image', caption: 'Roof at golden hour', votesCount: 12, createdAt: new Date().toISOString() },
    { id: 'e2', userId: 'u-b', username: 'kabir.xo', userAvatar: '', isVerified: false, mediaUrl: 'https://picsum.photos/seed/dn2/800/600', mediaType: 'image', caption: '', votesCount: 31, createdAt: new Date().toISOString() },
    { id: 'e3', userId: 'u-c', username: 'a_very_long_username_for_testing_the_fit', userAvatar: '', isVerified: true, mediaUrl: 'https://picsum.photos/seed/dn3/800/600', mediaType: 'image', caption: 'A really long caption that has to be cut so it never pushes the vote button out of the card', votesCount: 4, createdAt: new Date().toISOString() },
  ]),
  fetch_daily_champions: () => [
    { challengeDate: '2026-11-14', userId: 'u-a', username: 'priya.nair', userAvatar: '', isVerified: true, prompt: 'Your favourite corner of the city', votesCount: 58, podium: [{ rank: 1, username: 'priya.nair' }, { rank: 2, username: 'kabir.xo' }, { rank: 3, username: 'tanishka' }] },
    { challengeDate: '2026-11-13', userId: 'u-b', username: 'kabir.xo', userAvatar: '', isVerified: false, prompt: 'Something blue', votesCount: 40, podium: [{ rank: 1, username: 'kabir.xo' }] },
    { challengeDate: '2026-11-12', userId: 'u-c', username: 'tanishka', userAvatar: '', isVerified: false, prompt: 'Breakfast, no filter', votesCount: 33 },
  ],
  admin_user_locations: (a, ctx) => {
    if (new URLSearchParams(location.search).get('denied') === '1') throw new Error('Access denied. Administrator privileges required.');
    const rows = ctx.state === 'empty' ? [] : udRows();
    return { rows, total: rows.length, generatedAt: new Date().toISOString() };
  },
  mood_my: (a, ctx) => myMood(ctx) ?? null,
  mood_friends: (a, ctx) => moodPage(ctx),
  mood_community: (a, ctx) => moodPage(ctx, a.p_mood),
  mood_set: (a) => (moodMine = { mood: a.p_mood, note: a.p_note, visibility: a.p_visibility, updatedAt: new Date().toISOString(), expiresAt: a.p_expire_hours ? ahead(a.p_expire_hours * H) : null }),
  mood_set_until: (a) => (moodMine = { mood: a.p_mood, note: a.p_note, visibility: a.p_visibility, updatedAt: new Date().toISOString(), expiresAt: a.p_expires_at }),
  mood_clear: () => { moodMine = null; return null; },
  noob_draw_state: (a, ctx) => drawState(ctx),
  noob_draw_spin: (a, ctx) => {
    const pack = PACKS.find((p) => p.id === a.p_pack) || PACKS[0]; const prize = pack.prizes[Math.min(4, pack.prizes.length - 1)];
    return { success: true, paid: !!a.p_paid, prize: { id: prize.id, kind: prize.kind, label: prize.label, subtitle: prize.subtitle, rarity: prize.rarity, amount: prize.amount, ref: prize.ref, applied: 'ok', message: prize.kind === 'points' ? `${prize.label} were added to your balance.` : `${prize.label} is yours.`, presetId: prize.kind === 'live_avatar' ? prize.ref : undefined },
      user: { ...ctx.user, noobPoints: ctx.user.noobPoints + (prize.amount || 0) } };
  },
  apply_live_avatar: (a, ctx) => ({ user: { ...ctx.user, isLiveAvatar: true, avatar: '/live-avatars/' + String(a.p_preset || 'neon_pulse').replace(/_/g, '-') + '.svg' } }),

  fun_can_manage: (a, ctx) => !!ctx.admin,
  tot_today: (a, ctx) => totToday(ctx) ?? null,
  tot_previous: (a, ctx) => (ctx.state === 'empty' ? { questions: [], hasMore: false } : { questions: TOT_PREV(), hasMore: false }),
  tot_vote: (a, ctx) => { totVote = a.p_choice; return totQ(41, 'Night owl', 'Early bird', '🦉', '🐦', a.p_choice === 'a' ? 437 : 436, a.p_choice); },
  tot_admin_list: () => ({ questions: [totQ(43, 'Sweet', 'Spicy', '🍬', '🌶️', 0), totQ(42, 'Movie night', 'Game night', '🎬', '🎮', 0)].map((q) => ({ ...q, results: null, day: day(-1), isToday: false })), hasMore: false }),

  ask_my_settings: (a, ctx) => ({ enabled: true, username: ctx.user.username }),
  ask_inbox: askInbox,
  ask_profile_public: (a, ctx) => { const p = PEOPLE.find((x) => x.username === a.p_username) || { userId: 'p9', username: a.p_username, displayName: String(a.p_username).replace(/[._]/g, ' '), avatar: '/avatars/amara.webp', isVerified: false }; return { ...p, enabled: true }; },
  ask_public_answers: () => ({ answers: askData().filter((q) => q.answer && q.answerPublic).map((q) => ({ id: q.id, question: q.body, answer: q.answer, answeredAt: q.answeredAt })), hasMore: false }),
  ask_send: () => null,
  ask_answer: (a) => { const q = askData().find((x) => x.id === a.p_question); Object.assign(q, { answer: a.p_answer, answeredAt: new Date().toISOString(), answerPublic: !!a.p_public }); return q; },
  ask_set_public: (a) => { const q = askData().find((x) => x.id === a.p_question); q.answerPublic = !!a.p_public; return q; },
  ask_delete: (a) => { ASK = askData().filter((x) => x.id !== a.p_question); return null; },
  ask_report: () => null, ask_block_sender: () => null, ask_set_enabled: (a) => ({ enabled: !!a.p_enabled }),
  ask_admin_reports: () => ({ reports: [{ id: 'aq3', body: 'Kya tum kabhi apni pehli kamai se kuch kharida tha? Kya?', createdAt: ago(9 * H), reportedAt: ago(2 * H), reason: 'Something else', toUsername: 'aarav.sharma' }] }),

  poll_list: pollList,
  poll_get: (a, ctx) => { const d = POLL_DEFS.find((x) => x.id === a.p_poll); return d ? pollOf(d, ctx) : null; },
  poll_vote: (a, ctx) => { const d = POLL_DEFS.find((x) => x.id === a.p_poll); POLL_VOTES[d.id] = a.p_option; return pollOf(d, ctx); },
  poll_create: (a, ctx) => ({ ...pollOf(POLL_DEFS[5], ctx), question: a.p_question }),
  poll_admin_reports: () => ({ reports: [] }), poll_report: () => ({ ok: true, hidden: false }), poll_remove: () => null,

  post_comments_threads: (a, ctx) => {
    const n = ctx.state === 'empty' ? 0 : Number(new URLSearchParams(location.search).get('n') ?? 6);
    const words = ['Love this!', 'Where was this taken? I need to go there', 'So good', 'Haha same', 'Wow', 'This made my day, thank you for sharing it with everybody', 'Can you do a tutorial?', 'Beautiful colours'];
    const comments = Array.from({ length: Math.min(n, a.p_limit) }, (_, i) => ({ id: 'c' + i, postId: a.p_post, userId: 'p' + (1 + i % 4), username: PEOPLE[i % 4].username, userAvatar: PEOPLE[i % 4].avatar, isVerified: i % 4 === 0, text: words[i % words.length], likesCount: i, isLiked: false, isPinned: i === 0 && n > 3, createdAt: new Date(Date.now() - (i + 1) * 3600e3).toISOString(), parentId: null }));
    return { comments, topCount: comments.length, hasMore: n > a.p_limit + a.p_offset, total: n };
  },
  mix_stats: (a) => Object.fromEntries((a.p_ids || []).map((id, i) => [id, { likes: 12 + i * 1200, comments: 3 + i, liked: i === 1 }])),
  mix_like: (a) => ({ liked: !!a.p_on, likes: a.p_on ? 13 : 12 }),
  mix_comments_list: () => ({ comments: [
    { id: 'c1', body: 'Honestly this is so true, I felt it.', createdAt: ago(40 * 60000), mine: false, user: { userId: 'p1', username: 'amara', displayName: 'Amara Okafor', avatar: '/avatars/amara.webp', isVerified: true } },
    { id: 'c2', body: 'A much longer comment that has to wrap onto several lines without pushing the remove button or the name off the edge of the sheet, even on a very narrow phone.', createdAt: ago(5 * 60000), mine: true, user: { userId: 'me', username: 'me', displayName: 'Me', avatar: '', isVerified: false } }
  ], hasMore: false }),
  mix_comment_add: (a) => ({ id: 'c' + Date.now(), body: a.p_body, createdAt: new Date().toISOString(), mine: true, user: { userId: 'me', username: 'me', displayName: 'Me', avatar: '', isVerified: false } }),
  mix_comment_remove: () => ({ ok: true }),
  support_rating_summary: () => ({ average: 4.6, count: 12 }),
  anon_message_get: (a, ctx) => (ctx.state === 'empty' ? null : ANON[0]),
  anon_messages_feed: (a, ctx) => anonFeed(ctx),
  anon_messages_admin_feed: (a, ctx) => anonAdmin(ctx),
  anon_message_post: (a) => ({ id: 'an_new', body: a.p_body, createdAt: new Date().toISOString() }),
  anon_message_report: () => ({ ok: true, hidden: false }),

  form_role: () => 'owner', form_publish: () => null, form_collab_list: () => [],
  form_public_get: (a, ctx) => (ctx.state === 'empty' ? { state: 'notfound' } : { state: 'open', id: 'f1', title: 'Diwali get-together RSVP', description: 'Tell us who is coming and what you will bring.', version: 1, questions: QS, theme: DRAFT.theme, settings: DRAFT.settings }),
  form_public_submit: () => ({ ok: true, result: null }),

  my_chats: () => chatList(),
  chat_answers_for: (a) => ({ [a.p_chat + '_m13']: [{ u: 'p1', c: [1] }, { u: 'p3', c: [1] }, { u: 'p2', c: [0] }], [a.p_chat + '_m14']: [{ u: 'p1', c: [0] }, { u: 'p4', c: [0] }, { u: 'p5', c: [1] }] }),
  chat_answer_set: () => ({ success: true }),
  send_message: (a) => ({ message: { ...mkMsg(a.p_chat, 0, 'me', a.p?.text || '', Date.now() - 900 * 60e3), id: 'sent_' + Date.now(), createdAt: new Date().toISOString() } }),
  chat_messages: (a) => { const base = Date.now() - 3 * H; return { messages: CHAT_TEXTS.map(([w, t], i) => mkMsg(a.p_chat, i, w, t, base)), hiddenIds: [] }; },
  search_users: () => CHAT_PEOPLE(), my_instant_inbox: () => [], my_chat_mutes: () => ({}), expire_chat_mutes: () => null,

  // generic things the shell asks on start
  get_app_settings: () => ({}), is_account_suspended: () => false, list_music_tracks: () => []
};

// PostgREST tables (GET). Return an array of rows (the fake fetch picks the first one for single-row requests).
export const tableMocks = {
  forms: (query, ctx) => (ctx.state === 'empty' ? [] : FORMS().filter((f) => !query.get('id') || query.get('id') === 'eq.' + f.id)),
  form_collaborators: () => [], form_responses: () => [], form_webhooks: () => [], form_webhook_deliveries: () => []
};
