// Adaptateur : imite l'API window.claude.use('db' | 'user' | 'downloads') des artifacts Claude
// par-dessus Firebase (Firestore + connexion anonyme), pour que l'appli tourne hors de Claude.
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged, connectAuthEmulator } from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator,
  doc, collection, onSnapshot, setDoc, updateDoc, deleteDoc, getDoc,
} from 'firebase/firestore';

const cfg = window.SKULL_FIREBASE || {};
const LS_NAME = 'skullking-public-name';
const LS_CAPT = 'skullking-public-captain';

function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

let ready = null;
function boot() {
  if (ready) return ready;
  ready = (async () => {
    if (!cfg.apiKey || !cfg.projectId) throw Object.assign(new Error('Firebase non configuré'), { code: 'unavailable' });
    const app = initializeApp(cfg);
    const auth = getAuth(app);
    let fs;
    try {
      fs = initializeFirestore(app, {
        ignoreUndefinedProperties: true,
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      });
    } catch (e) {
      fs = initializeFirestore(app, { ignoreUndefinedProperties: true });
    }
    if (cfg.emulator) {
      connectAuthEmulator(auth, `http://${cfg.emulator.host}:${cfg.emulator.authPort}`, { disableWarnings: true });
      connectFirestoreEmulator(fs, cfg.emulator.host, cfg.emulator.firestorePort);
    }
    const user = await new Promise((resolve, reject) => {
      const off = onAuthStateChanged(auth, (u) => {
        if (u) { off(); resolve(u); }
      });
      signInAnonymously(auth).catch((e) => { off(); reject(e); });
    });
    return { app, auth, fs, uid: user.uid };
  })();
  return ready;
}

/* ---------- db : même forme que l'API Claude (proche de Firestore v8) ---------- */
function wrapErr(e) {
  const code = e && e.code ? String(e.code).replace(/-/g, '_') : 'unknown';
  return Object.assign(new Error(e && e.message), { code });
}
function docSnap(s) {
  return {
    id: s.id,
    exists: s.exists(),
    data: () => s.data(),
    metadata: { fromCache: s.metadata.fromCache, hasPendingWrites: s.metadata.hasPendingWrites },
  };
}
function makeDoc(fs, path) {
  const r = doc(fs, path);
  return {
    id: r.id,
    path,
    onSnapshot(cb, err) {
      return onSnapshot(r, { includeMetadataChanges: true }, (s) => cb(docSnap(s)), (e) => err && err(wrapErr(e)));
    },
    async get() { return docSnap(await getDoc(r)); },
    async set(data) { try { await setDoc(r, data); } catch (e) { throw wrapErr(e); } },
    async update(data) { try { await updateDoc(r, data); } catch (e) { throw wrapErr(e); } },
    async delete() { try { await deleteDoc(r); } catch (e) { throw wrapErr(e); } },
  };
}
function makeCollection(fs, name) {
  const c = collection(fs, name);
  return {
    doc: (id) => makeDoc(fs, `${name}/${id}`),
    onSnapshot(cb, err) {
      return onSnapshot(c, (q) => cb({
        docs: q.docs.map((d) => ({ id: d.id, exists: true, data: () => d.data() })),
        size: q.size,
        empty: q.empty,
        metadata: { fromCache: q.metadata.fromCache, hasPendingWrites: q.metadata.hasPendingWrites },
      }), (e) => err && err(wrapErr(e)));
    },
  };
}

/* ---------- nom du joueur sur cet appareil (remplace le nom du compte Claude) ---------- */
async function publishName(fs, uid, name) {
  try { await setDoc(doc(fs, `users/${uid}`), { name, at: Date.now() }); } catch (e) {}
}
/* ---------- capitaine (= propriétaire : peut reprendre la plume) ---------- */
async function sha256(t) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
async function registerCaptain(fs, uid, code) {
  code = String(code || '').trim();
  if (!code || !cfg.captainCodeSha256 || (await sha256(code)) !== cfg.captainCodeSha256) return false;
  lsSet(LS_CAPT, cfg.captainCodeSha256);
  // Les règles Firestore vérifient le code : seul un vrai capitaine peut créer ce document.
  // Code bon mais écriture refusée (règle « captains » non publiée ou code différent dans la console) : on le signale à l'appli.
  try { await setDoc(doc(fs, `captains/${uid}`), { code, at: Date.now() }); } catch (e) { console.warn('[Skull King] capitaine non enregistré', e && e.code); throw wrapErr(e); }
  return true;
}
async function checkCaptain(fs, uid) {
  try {
    const p = new URLSearchParams(location.search);
    const code = p.get('capitaine');
    if (code && cfg.captainCodeSha256) {
      try { await registerCaptain(fs, uid, code); } catch (e) {}
      p.delete('capitaine');
      const q = p.toString();
      history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + location.hash);
    }
  } catch (e) {}
  // Seul le document captains/<uid> (créé avec le bon code, vérifié par les règles) fait foi.
  try { return (await getDoc(doc(fs, `captains/${uid}`))).exists(); } catch (e) { return false; }
}

/* ---------- téléchargements ---------- */
const downloadsApi = {
  async save({ filename, data }) {
    const blob = data instanceof Blob ? data : new Blob([data]);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename || 'fichier'; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return { ok: true };
  },
};

async function use(name) {
  if (name === 'downloads') return downloadsApi;
  const { fs, uid } = await boot();
  if (name === 'db') {
    return { collection: (n) => makeCollection(fs, n), doc: (p) => makeDoc(fs, p) };
  }
  if (name === 'user') {
    const captain = await checkCaptain(fs, uid);
    const saved = lsGet(LS_NAME);
    if (saved) publishName(fs, uid, saved);
    return {
      id: async () => uid,
      isOwner: async () => { try { return (await getDoc(doc(fs, `captains/${uid}`))).exists(); } catch (e) { return captain; } },
      can: async () => true,
      // Spécifique au site public : devenir capitaine en tapant le code (renvoie true si le code est bon).
      becomeCaptain: (code) => registerCaptain(fs, uid, code),
      // Spécifique au site public : lire / changer le prénom de cet appareil à tout moment.
      name: async () => lsGet(LS_NAME) || '',
      async setName(n) {
        n = String(n || '').trim().slice(0, 24);
        if (!n) return false;
        lsSet(LS_NAME, n); await publishName(fs, uid, n);
        try { window.dispatchEvent(new CustomEvent('skull-name', { detail: { uid, name: n } })); } catch (e) {}
        return true;
      },
      async profiles(ids) {
        const out = {};
        await Promise.all((ids || []).slice(0, 64).map(async (id) => {
          try { const s = await getDoc(doc(fs, `users/${id}`)); if (s.exists() && s.data().name) out[id] = { name: s.data().name }; } catch (e) {}
        }));
        return out;
      },
    };
  }
  throw Object.assign(new Error('capacité inconnue : ' + name), { code: 'not_found' });
}

window.claude = Object.assign(window.claude || {}, { use });
// Démarre la connexion tout de suite, pour gagner du temps.
if (cfg.apiKey) boot().catch((e) => console.warn('[Skull King] Firebase :', e && e.message));
