// Account system: Firebase Authentication (email/password + Google) and Firestore
// to keep each user's cart and favorites across devices.
import { firebaseConfig } from "./firebase-config.js";

const V = "10.12.2";
const CDN = `https://www.gstatic.com/firebasejs/${V}`;

let fa, fs, authInst, db;
let current = null;
const listeners = [];

export const auth = {
  enabled: Boolean(firebaseConfig.apiKey),
  get user() { return current; },
  onChange(fn) { listeners.push(fn); },

  async init() {
    if (!this.enabled) { listeners.forEach((f) => f(null, null)); return; }
    const [app, a, f] = await Promise.all([
      import(`${CDN}/firebase-app.js`), import(`${CDN}/firebase-auth.js`), import(`${CDN}/firebase-firestore.js`),
    ]);
    fa = a; fs = f;
    const appInst = app.initializeApp(firebaseConfig);
    authInst = a.getAuth(appInst);
    db = f.getFirestore(appInst);
    a.onAuthStateChanged(authInst, async (u) => {
      current = u;
      let data = null;
      if (u) {
        try {
          const snap = await f.getDoc(f.doc(db, "users", u.uid));
          data = snap.exists() ? snap.data() : { cart: [], favs: [] };
        } catch (e) { console.warn("Could not load user data", e); data = { cart: [], favs: [] }; }
      }
      listeners.forEach((fn) => fn(u, data));
    });
  },

  async signUp(name, email, password) {
    const cred = await fa.createUserWithEmailAndPassword(authInst, email, password);
    if (name) await fa.updateProfile(cred.user, { displayName: name });
    await fs.setDoc(fs.doc(db, "users", cred.user.uid), { name: name || "", cart: [], favs: [], created: Date.now() }, { merge: true });
    return cred.user;
  },
  signIn(email, password) { return fa.signInWithEmailAndPassword(authInst, email, password); },
  google() { return fa.signInWithPopup(authInst, new fa.GoogleAuthProvider()); },
  reset(email) { return fa.sendPasswordResetEmail(authInst, email); },
  signOut() { return fa.signOut(authInst); },
  async save(data) {
    if (!current) return;
    try { await fs.setDoc(fs.doc(db, "users", current.uid), data, { merge: true }); }
    catch (e) { console.warn("Could not save user data", e); }
  },
};

// Friendly error messages
export function authError(e) {
  const code = e?.code || "";
  return ({
    "auth/invalid-email": "Please enter a valid email address.",
    "auth/missing-password": "Please enter your password.",
    "auth/weak-password": "Password must be at least 6 characters.",
    "auth/email-already-in-use": "An account with this email already exists. Try signing in.",
    "auth/invalid-credential": "Incorrect email or password.",
    "auth/wrong-password": "Incorrect email or password.",
    "auth/user-not-found": "No account found with this email.",
    "auth/too-many-requests": "Too many attempts. Please try again later.",
    "auth/popup-closed-by-user": "Sign-in window was closed.",
    "auth/unauthorized-domain": "This domain is not authorized in Firebase yet.",
  })[code] || "Something went wrong. Please try again.";
}
