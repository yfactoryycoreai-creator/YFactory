import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithCredential,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { isNativePlatform } from '@/lib/platform/isNative';

export { getAuth };

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || undefined,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || undefined,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || undefined,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || undefined,
  messagingSenderId:
    process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || undefined,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || undefined,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || undefined,
};

const requiredFirebaseFields = [
  'apiKey',
  'authDomain',
  'projectId',
  'messagingSenderId',
  'appId',
] as const;

export const missingFirebaseFields = requiredFirebaseFields.filter(
  (field) => !firebaseConfig[field],
);
export const firebaseConfigurationIssues = [
  ...(firebaseConfig.projectId &&
  /^\d+:\d+:(web|android|ios):/i.test(firebaseConfig.projectId)
    ? ['Firebase projectId must be the Project ID, not the Firebase App ID.']
    : []),
  ...(firebaseConfig.authDomain && !firebaseConfig.authDomain.includes('.')
    ? [
        'Firebase authDomain must be a full hostname (typically <project-id>.firebaseapp.com), not a bare project ID or the Replit app domain.',
      ]
    : []),
];
export const firebaseIsConfigured =
  missingFirebaseFields.length === 0 && firebaseConfigurationIssues.length === 0;

const app = firebaseIsConfigured
  ? getApps().length === 0
    ? initializeApp(firebaseConfig)
    : getApp()
  : null;

export const auth = app ? getAuth(app) : null;
export const firebaseAuth = auth;
export const firestore = app ? getFirestore(app) : null;
export async function signInWithGoogle() {
  if (!auth) {
    throw new Error('Firebase configuration is incomplete.');
  }

  // Google blocks popup/redirect OAuth inside Android WebView
  // (403 disallowed_useragent), so the APK uses native Google Sign-In.
  if (isNativePlatform()) {
    return signInWithGoogleNative();
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(auth, provider);
}

async function signInWithGoogleNative() {
  if (!auth) {
    throw new Error('Firebase configuration is incomplete.');
  }
  try {
    const { FirebaseAuthentication } = await import(
      '@capacitor-firebase/authentication'
    );
    const result = await FirebaseAuthentication.signInWithGoogle({
      skipNativeAuth: true,
    });
    const idToken = result.credential?.idToken;
    if (!idToken) {
      throw new Error('Google did not return an ID token.');
    }
    const credential = GoogleAuthProvider.credential(
      idToken,
      result.credential?.accessToken,
    );
    return await signInWithCredential(auth, credential);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/cancel/i.test(message)) {
      throw Object.assign(new Error('Sign-in cancelled.'), {
        code: 'auth/popup-closed-by-user',
      });
    }
    throw Object.assign(
      new Error(
        'Native Google Sign-In is not available in this build. Add android/app/google-services.json (see ANDROID_BUILD.md) with your SHA-1, or sign in on the web. Details: ' +
          message,
      ),
      { code: 'native-google-signin-unavailable' },
    );
  }
}

export async function signOutFromFirebase() {
  if (!auth) return;
  await signOut(auth);
}

export async function updateFirebaseDisplayName(
  displayName: string,
): Promise<string> {
  const clean = displayName
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  if (!auth?.currentUser) {
    throw new Error('Not signed in.');
  }
  await updateProfile(auth.currentUser, { displayName: clean });
  await auth.currentUser.reload().catch(() => undefined);
  return clean;
}