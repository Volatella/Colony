// Watches for a newer deploy of the game. The hosted build ships a version.json
// (written by the Pages workflow); when it changes while the game is open, a
// small banner offers to autosave and reload. Local copies without version.json
// simply never show the banner.
const CHECK_EVERY_MS = 5 * 60 * 1000;

async function fetchVersion() {
  try {
    const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data.version === 'string' ? data.version : null;
  } catch {
    return null;
  }
}

export async function startUpdateWatcher(onUpdate) {
  const current = await fetchVersion();
  if (!current) return;
  let shown = false;
  const check = async () => {
    if (shown) return;
    const latest = await fetchVersion();
    if (latest && latest !== current) {
      shown = true;
      showBanner(onUpdate);
    }
  };
  setInterval(check, CHECK_EVERY_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
}

function showBanner(onUpdate) {
  const el = document.createElement('div');
  el.id = 'update-banner';
  el.innerHTML = `<span>✦ A new version of Providence is available.</span>
    <button data-act="update">Save &amp; reload</button>
    <button data-act="later" title="Dismiss">Later</button>`;
  el.addEventListener('click', (e) => {
    const act = e.target.dataset?.act;
    if (act === 'update') {
      try { onUpdate?.(); } catch (err) { console.warn('Save before update failed', err); }
      location.reload();
    } else if (act === 'later') {
      el.remove();
    }
  });
  document.body.appendChild(el);
}
