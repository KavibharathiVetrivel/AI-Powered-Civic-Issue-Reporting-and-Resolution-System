/* Offline-first complaint queue.
 * Flow: capture -> IndexedDB (works with zero network) -> auto-sync to the
 * server (which stores it in the MySQL "cloud" DB) as soon as the network
 * is back. Every item carries a client-generated client_ref so a retried
 * upload is never inserted twice, and duplicate complaints are detected
 * even while fully offline by comparing against complaints already known
 * to this device.
 */
const SP_DB_NAME = 'smart_panchayat_offline';
const SP_STORE = 'pending_complaints';

function spOpenDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SP_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SP_STORE)) {
        db.createObjectStore(SP_STORE, { keyPath: 'client_ref' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function spAll() {
  const db = await spOpenDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(SP_STORE, 'readonly').objectStore(SP_STORE).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function spPut(item) {
  const db = await spOpenDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SP_STORE, 'readwrite');
    tx.objectStore(SP_STORE).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
async function spDelete(client_ref) {
  const db = await spOpenDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SP_STORE, 'readwrite');
    tx.objectStore(SP_STORE).delete(client_ref);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/* ---- text similarity: mirrors normalize_text()/text_similarity() in
   app.py, so "is this a duplicate?" gives the same answer online or off,
   and works correctly on Tamil text (Unicode letter/number classes rather
   than the ASCII-only \w). ---- */
function spNormalize(v) {
  v = (v || '').normalize('NFKC').toLowerCase();
  v = v.replace(/[^\p{L}\p{N}\s]/gu, ' ');
  return v.replace(/\s+/g, ' ').trim();
}
function spBigrams(s) {
  const m = {};
  for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m[g] = (m[g] || 0) + 1; }
  return m;
}
function spSimilarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const ca = spBigrams(a), cb = spBigrams(b);
  let inter = 0, ta = 0, tb = 0;
  for (const k in ca) ta += ca[k];
  for (const k in cb) tb += cb[k];
  for (const k in ca) if (cb[k]) inter += Math.min(ca[k], cb[k]);
  const dice = (ta + tb) ? (2 * inter / (ta + tb)) : 0;
  const wa = new Set(a.split(' ')), wb = new Set(b.split(' '));
  let interW = 0; wa.forEach(w => { if (wb.has(w)) interW++; });
  const uni = new Set([...wa, ...wb]).size;
  const jac = uni ? interW / uni : 0;
  return Math.max(dice, jac);
}
function spHaversine(lat1, lng1, lat2, lng2) {
  const R = 6371000, toRad = d => d * Math.PI / 180;
  const dp = toRad(lat2 - lat1), dl = toRad(lng2 - lng1);
  const a = Math.sin(dp / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dl / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
const SP_DUP_SAME_TEXT = 0.80, SP_DUP_SIMILAR_TEXT = 0.50, SP_DUP_RADIUS_M = 100, SP_DUP_NEAR_RADIUS_M = 30, SP_IMG_DUP_MAX_BITS = 8, SP_DUP_SAME_SPOT_M = 20;

/** Hamming distance between two 16-char hex dHash strings, or null if either is missing/invalid. */
function spImageHashDistance(a, b) {
  if (!a || !b || a.length !== 16 || b.length !== 16) return null;
  try {
    let xa = BigInt('0x' + a), xb = BigInt('0x' + b), x = xa ^ xb, n = 0;
    while (x) { n += Number(x & 1n); x >>= 1n; }
    return n;
  } catch (e) { return null; }
}

/** Checks against complaints the server told us about (knownOpen, rendered
 * into the page) AND anything still waiting in this device's own offline
 * queue, so a duplicate is caught with zero connectivity. */
async function spFindDuplicate(description, department, lat, lng, knownOpen, imageHash) {
  const norm = spNormalize(description);
  // description is optional: with no text the photo hash / same-spot rule still applies
  const candidates = (knownOpen || []).map(c => ({ id: c.id, d: c.d, dept: c.dept, lat: c.lat, lng: c.lng, status: c.status, img: c.img }));
  try {
    (await spAll()).forEach(p => {
      if (p.lat != null && p.lng != null) {
        candidates.push({ id: '(queued offline)', d: p.description, dept: p.department_guess, lat: p.lat, lng: p.lng, status: 'Queued', img: p.image_hash });
      }
    });
  } catch (e) { /* IndexedDB unavailable; server-side check still runs on submit */ }

  let best = null;
  for (const c of candidates) {
    const dist = spHaversine(lat, lng, c.lat, c.lng);
    if (dist > SP_DUP_RADIUS_M) continue;
    const sim = norm ? spSimilarity(norm, spNormalize(c.d)) : 0;
    const sameDept = department && c.dept && department === c.dept;
    const imgDist = spImageHashDistance(imageHash, c.img);
    // one photo can hold several issues -> a photo match only counts for the SAME department
    const imgMatch = imgDist !== null && imgDist <= SP_IMG_DUP_MAX_BITS && (!department || !c.dept || department === c.dept);
    const sameSpot = !!sameDept && dist <= SP_DUP_SAME_SPOT_M;   // same department, same spot = same issue
    const isDup = sim >= SP_DUP_SAME_TEXT || (sim >= SP_DUP_SIMILAR_TEXT && sameDept && dist <= SP_DUP_NEAR_RADIUS_M) || sameSpot || imgMatch;
    const rankSim = imgMatch ? Math.max(sim, 0.95) : (sameSpot ? Math.max(sim, 0.7) : sim);
    if (isDup && (!best || rankSim > best.sim)) best = Object.assign({}, c, { sim: rankSim, dist });
  }
  return best;
}

async function spEnqueue(item) {
  await spPut(item);
  spUpdateBadge();
}
async function spUpdateBadge() {
  try {
    const items = await spAll();
    const el = document.getElementById('offlineQueueBadge');
    if (!el) return;
    el.style.display = items.length ? 'inline-flex' : 'none';
    el.textContent = items.length ? `\u23F3 ${items.length}` : '';
  } catch (e) { /* ignore */ }
}

let spFlushing = false;
async function spFlushQueue() {
  if (spFlushing || !navigator.onLine) return;
  spFlushing = true;
  try {
    const items = await spAll();
    for (const item of items) {
      const fd = new FormData();
      fd.append('client_ref', item.client_ref);
      fd.append('description', item.description || '');
      fd.append('address', item.address || '');
      fd.append('lat', item.lat);
      fd.append('lng', item.lng);
      fd.append('image_label', item.image_label || '');
      fd.append('image_source', item.image_source || 'camera');
      fd.append('selected_departments', item.selected_departments || '');
      fd.append('image_hash', item.image_hash || '');
      fd.append('voice_lang', item.voice_lang || '');
      if (item.image) fd.append('image', item.image, 'camera_issue.jpg');
      if (item.audio) fd.append('audio', item.audio, 'complaint.webm');
      let res;
      try {
        res = await fetch('/citizen/submit', { method: 'POST', body: fd, headers: { Accept: 'application/json' } });
      } catch (e) {
        break; // still no network reaching the server - stop, retry later
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok || res.status === 409 || (res.status === 422 && data.code === 'not_civic')) {
        // 201 stored in the DB, 409 = it turned out to already be registered, or
        // 422 = the server AI found the photo is not a genuine civic issue -
        // either way this queue entry is resolved (and never retried).
        await spDelete(item.client_ref);
        spNotify(data.message || (res.status === 409 ? 'Duplicate complaint.' : res.status === 422 ? 'Complaint rejected: not a civic issue.' : 'Complaint submitted.'));
      }
      // any other status: leave it queued and try again on the next pass
    }
  } finally {
    spFlushing = false;
    spUpdateBadge();
  }
}
function spNotify(message) {
  const box = document.getElementById('syncNotice');
  if (!box) return;
  box.textContent = message;
  box.style.display = 'flex';
  clearTimeout(box._t);
  box._t = setTimeout(() => { box.style.display = 'none'; }, 8000);
  document.dispatchEvent(new CustomEvent('sp-complaint-synced'));
}

window.addEventListener('online', spFlushQueue);
document.addEventListener('DOMContentLoaded', () => {
  spUpdateBadge();
  spFlushQueue();
  // Some networks flap without ever firing 'online'/'offline' reliably, so
  // also retry on a timer.
  setInterval(spFlushQueue, 20000);
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
});
