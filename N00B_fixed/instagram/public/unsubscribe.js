// The Unsubscribe page of NOOB's optional emails: the button asks the server to switch them off for the person the signed link belongs to.
(function () {
  var FUNCTION_URL = 'https://abffssydapumuhwgzeck.supabase.co/functions/v1/dynamic-handler';
  var token = new URLSearchParams(location.search).get('t') || '';
  var go = document.getElementById('go'), msg = document.getElementById('msg'), title = document.getElementById('title'), text = document.getElementById('text');
  if (!token) { title.textContent = 'This link is not valid'; text.textContent = 'Open the Unsubscribe link from the email again.'; go.style.display = 'none'; return; }
  go.addEventListener('click', function () {
    go.disabled = true; msg.className = ''; msg.textContent = 'Unsubscribing...';
    fetch(FUNCTION_URL + '?unsub=' + encodeURIComponent(token), { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'List-Unsubscribe=One-Click' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (x.ok && x.j.success) {
          title.textContent = 'You are unsubscribed'; text.textContent = 'You will not get these reminder emails any more.';
          go.style.display = 'none'; msg.className = 'ok'; msg.textContent = 'Done.';
        } else { go.disabled = false; msg.className = 'bad'; msg.textContent = (x.j && x.j.error) || 'Could not unsubscribe right now. Please try again.'; }
      })
      .catch(function () { go.disabled = false; msg.className = 'bad'; msg.textContent = 'No connection. Please try again.'; });
  });
})();
