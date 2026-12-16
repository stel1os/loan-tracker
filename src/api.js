// Talks to /api/v2 (functions/api/v2/[[path]].js). Every call throws a readable Error on failure.
async function call(method, path, body) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('You are offline. Nothing was saved.');
  let res;
  try {
    res = await fetch('/api/v2/' + path, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    });
  } catch {
    throw new Error('Could not reach the server. Check your connection.');
  }
  if (res.status === 403 || res.redirected) throw new Error('Your sign-in has expired. Reload the page to sign in again.');
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok) throw new Error((data && data.error) || 'The server refused the change (' + res.status + ').');
  return data;
}

export const api = {
  load: () => call('GET', 'data'),
  addLoan: (settings) => call('POST', 'loans', { settings }),
  saveLoan: (id, settings) => call('PUT', 'loans/' + id, { settings }),
  deleteLoan: (id) => call('DELETE', 'loans/' + id),
  savePayment: (p) => call('PUT', 'payments', p),
  deletePayment: (p) => call('DELETE', 'payments', p),
  savePlannedLump: (p) => call('PUT', 'planned-lumps', p),
  saveSetting: (key, value) => call('PUT', 'settings', { key, value }),
  importAll: (records) => call('POST', 'import', records),
};
