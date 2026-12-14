(function () {
  if (window.location.protocol === 'file:') return;

  const KEY_MAP = {
    julio_prestamos_web_data_v1: 'ledger',
    julio_prestamos_web_auth_v1: 'auth'
  };

  let isHydrating = false;
  const originalSetItem = Storage.prototype.setItem;

  Storage.prototype.setItem = function (key, value) {
    originalSetItem.call(this, key, value);
    const apiKey = KEY_MAP[key];
    if (apiKey && !isHydrating) {
      try {
        const parsed = JSON.parse(value);
        fetch(`/api/data/${apiKey}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ data: parsed })
        }).catch(err => console.warn(`Error syncing ${apiKey} to server:`, err));
      } catch (e) {
        console.warn(`Invalid JSON for ${key}:`, e);
      }
    }
  };

  async function syncKey(storageKey, apiKey) {
    try {
      const res = await fetch(`/api/data/${apiKey}`);
      if (res.status === 404) {
        const localRaw = localStorage.getItem(storageKey);
        if (localRaw) {
          await fetch(`/api/data/${apiKey}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ data: JSON.parse(localRaw) })
          });
        }
        return false;
      }
      if (res.ok) {
        const payload = await res.json();
        if (payload && payload.data) {
          const remoteStr = JSON.stringify(payload.data);
          const localStr = localStorage.getItem(storageKey);
          if (remoteStr !== localStr) {
            isHydrating = true;
            originalSetItem.call(localStorage, storageKey, remoteStr);
            isHydrating = false;
            return true;
          }
        }
      }
    } catch (err) {
      console.warn(`Could not sync ${apiKey} from server:`, err);
    }
    return false;
  }

  async function initSync() {
    const [ledgerChanged, authChanged] = await Promise.all([
      syncKey('julio_prestamos_web_data_v1', 'ledger'),
      syncKey('julio_prestamos_web_auth_v1', 'auth')
    ]);
    if (ledgerChanged || authChanged) {
      window.location.reload();
    }
  }

  initSync();
})();
