const $ = (id) => document.getElementById(id);
chrome.storage.local.get(['account', 'on', 'status']).then((s) => { $('account').value = s.account || ''; $('on').checked = !!s.on; $('status').textContent = s.status || ''; });
$('save').onclick = async () => {
  const account = $('account').value.trim(), on = $('on').checked;
  if (on && !account) { $('status').textContent = 'Write the account first, the same way as in Clipnaut.'; return; }
  const status = on ? 'On. Keep this Chrome open at posting times.' : 'Off.';
  await chrome.storage.local.set({ account, on, status });
  $('status').textContent = status;
};
