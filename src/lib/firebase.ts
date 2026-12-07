import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const GMAIL_SCOPES = [
  'https://mail.google.com/',
  'https://www.googleapis.com/auth/gmail.addons.current.action.compose',
  'https://www.googleapis.com/auth/gmail.addons.current.message.action',
  'https://www.googleapis.com/auth/gmail.addons.current.message.metadata',
  'https://www.googleapis.com/auth/gmail.addons.current.message.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.insert',
  'https://www.googleapis.com/auth/gmail.labels',
  'https://www.googleapis.com/auth/gmail.metadata',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.settings.basic',
  'https://www.googleapis.com/auth/gmail.settings.sharing',
] as const;

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

export const googleAuthProvider = new GoogleAuthProvider();
for (const scope of GMAIL_SCOPES) {
  googleAuthProvider.addScope(scope);
}

// Strict in-memory cache for Google Workspace OAuth access token (never localStorage/sessionStorage)
let cachedGmailAccessToken: string | null = null;

export function getCachedGmailToken(): string | null {
  return cachedGmailAccessToken;
}

export function clearCachedGmailToken(): void {
  cachedGmailAccessToken = null;
}

export async function signInWithGoogleWorkspace(): Promise<{
  user: User;
  idToken: string;
  gmailAccessToken: string | null;
}> {
  const result = await signInWithPopup(auth, googleAuthProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken || null;
  if (accessToken) {
    cachedGmailAccessToken = accessToken;
  }
  const idToken = await result.user.getIdToken();
  return {
    user: result.user,
    idToken,
    gmailAccessToken: cachedGmailAccessToken,
  };
}
