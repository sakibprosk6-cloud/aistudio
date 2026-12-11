import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  getDocs,
  limit,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
const firebaseDatabaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
export const db = firebaseDatabaseId ? getFirestore(app, firebaseDatabaseId) : getFirestore(app);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;
export async function testConnection(): Promise<boolean> {
  if (connectionTested) return true;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    return false;
  }
}

void testConnection();

export interface RegisteredUserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  provider: 'google.com';
  status: 'active' | 'blocked';
  loginCount: number;
  welcomeEmailSent?: boolean;
  welcomeEmailSentAt?: string;
  createdAt: string;
  lastLoginAt: string;
}

export const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';

// In-memory cache only (never store Workspace OAuth access tokens in localStorage/sessionStorage)
let cachedGmailAccessToken: string | null = null;

export function getCachedGmailAccessToken(): string | null {
  return cachedGmailAccessToken;
}

export async function signInWithGooglePopup(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.addScope('email');
  provider.addScope('profile');
  provider.addScope(GMAIL_SEND_SCOPE);
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (credential?.accessToken) {
    cachedGmailAccessToken = credential.accessToken;
  }
  return result.user;
}

export async function authorizeGmailSendAccess(loginHintEmail?: string): Promise<{
  user: User;
  accessToken: string;
  idToken: string;
}> {
  const provider = new GoogleAuthProvider();
  provider.addScope('email');
  provider.addScope('profile');
  provider.addScope(GMAIL_SEND_SCOPE);
  const params: Record<string, string> = { prompt: 'select_account' };
  if (loginHintEmail && loginHintEmail.trim()) {
    params.login_hint = loginHintEmail.trim();
  }
  provider.setCustomParameters(params);

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Gmail পাঠানোর অনুমতি পাওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
  }

  cachedGmailAccessToken = credential.accessToken;
  const idToken = await result.user.getIdToken();
  return {
    user: result.user,
    accessToken: credential.accessToken,
    idToken,
  };
}

export async function signOutFirebase(): Promise<void> {
  cachedGmailAccessToken = null;
  await signOut(auth);
}

export function subscribeAuthState(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedGmailAccessToken = null;
    }
    cb(user);
  });
}

export function formatFirebaseAuthErrorBn(err: unknown): string {
  const code = (err as any)?.code || '';
  const msg = err instanceof Error ? err.message : String(err || '');
  if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
    return 'ব্রাউজারের পপ-আপ ব্লক করা হয়েছে। অনুগ্রহ করে Pop-up Allow করে আবার Google Sign-In চাপুন।';
  }
  if (code === 'auth/popup-closed-by-user' || msg.includes('popup-closed-by-user')) {
    return 'Google লগইন উইন্ডো বন্ধ করা হয়েছে। প্রবেশ করতে আপনার Gmail নির্বাচন করুন।';
  }
  if (code === 'auth/cancelled-popup-request') {
    return 'অন্য একটি লগইন উইন্ডো ইতোমধ্যে খোলা রয়েছে।';
  }
  if (code === 'auth/network-request-failed' || msg.includes('network-request-failed')) {
    return 'ইন্টারনেট সংযোগে সমস্যা হয়েছে। নেটওয়ার্ক পরীক্ষা করে আবার চেষ্টা করুন।';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'এই Gmail দিয়ে ইতোমধ্যে একটি অ্যাকাউন্ট রয়েছে। একই Gmail দিয়ে লগইন করুন।';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'এই ডোমেইনের জন্য Firebase Auth ডোমেইন অনুমোদিত নয়। Firebase Console-এ ডোমেইন যোগ করুন।';
  }
  return msg || 'Google Sign-In সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।';
}

export async function upsertCloudRegisteredUser(user: User): Promise<{
  profile: RegisteredUserProfile;
  isNewUser: boolean;
}> {
  const safeUid = sanitizeFirestoreId(user.uid);
  const path = `registered_users/${safeUid}`;
  const ref = doc(db, 'registered_users', safeUid);
  const now = new Date().toISOString();
  const displayName =
    String(user.displayName || '').trim().slice(0, 120) ||
    String(user.email || 'Google User').split('@')[0].slice(0, 120) ||
    'Google User';
  const email = String(user.email || '').trim().slice(0, 160);
  const photoURL = String(user.photoURL || '').trim().slice(0, 500);

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (existingSnap && existingSnap.exists()) {
    const prev = existingSnap.data() as Partial<RegisteredUserProfile>;
    const nextLoginCount = Math.min(1000000, Math.max(1, Number(prev.loginCount || 0) + 1));
    const merged: RegisteredUserProfile = {
      uid: safeUid,
      displayName,
      email: prev.email || email,
      photoURL: photoURL || prev.photoURL || '',
      provider: 'google.com',
      status: prev.status === 'blocked' ? 'blocked' : 'active',
      loginCount: nextLoginCount,
      createdAt: prev.createdAt || now,
      lastLoginAt: now,
    };
    try {
      await updateDoc(ref, {
        displayName,
        photoURL: photoURL || prev.photoURL || '',
        loginCount: nextLoginCount,
        lastLoginAt: now,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
    return { profile: merged, isNewUser: false };
  }

  const created: RegisteredUserProfile = {
    uid: safeUid,
    displayName,
    email,
    photoURL,
    provider: 'google.com',
    status: 'active',
    loginCount: 1,
    createdAt: now,
    lastLoginAt: now,
  };
  try {
    await setDoc(doc(db, 'registered_users', safeUid), created);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return { profile: created, isNewUser: true };
}

export async function isCloudFirestoreAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (String(user.email || '').trim().toLowerCase() === 'sk.sakibpro1@gmail.com') {
    return true;
  }
  try {
    const safeUid = sanitizeFirestoreId(user.uid);
    const snap = await getDoc(doc(db, 'admins', safeUid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function loadAllCloudRegisteredUsers(): Promise<RegisteredUserProfile[]> {
  const path = 'registered_users';
  try {
    const q = query(collection(db, path), limit(200));
    const snap = await getDocs(q);
    const items: RegisteredUserProfile[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data() as any;
      if (!d?.email) return;
      items.push({
        uid: d.uid || docSnap.id,
        displayName: d.displayName || d.email.split('@')[0] || 'Google User',
        email: d.email,
        photoURL: d.photoURL || '',
        provider: 'google.com',
        status: d.status === 'blocked' ? 'blocked' : 'active',
        loginCount: Number(d.loginCount || 1),
        createdAt: d.createdAt || new Date().toISOString(),
        lastLoginAt: d.lastLoginAt || d.createdAt || new Date().toISOString(),
      });
    });
    return items.sort(
      (a, b) => new Date(b.lastLoginAt).getTime() - new Date(a.lastLoginAt).getTime()
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateCloudRegisteredUserStatus(
  uid: string,
  status: 'active' | 'blocked'
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const path = `registered_users/${safeUid}`;
  try {
    await updateDoc(doc(db, 'registered_users', safeUid), { status });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudRegisteredUser(uid: string): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid);
  const path = `registered_users/${safeUid}`;
  try {
    await deleteDoc(doc(db, 'registered_users', safeUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface CloudChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  model?: string;
  attachmentName?: string;
  error?: boolean;
}

export interface CloudChatSession {
  id: string;
  userId: string;
  title: string;
  model: string;
  messages: CloudChatMessage[];
  updatedAt: string;
  createdAt: string;
}

export interface CloudProjectFile {
  path: string;
  content: string;
}

export interface CloudAiProject {
  id: string;
  userId: string;
  name: string;
  type: 'website' | 'android' | 'code';
  prompt: string;
  files: CloudProjectFile[];
  publishUrl?: string;
  githubUrl?: string;
  apkDownloadUrl?: string;
  updatedAt: string;
  createdAt: string;
}

function sanitizeFirestoreId(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return clean || `id_${Date.now()}`;
}

export async function saveCloudChatSession(session: CloudChatSession): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const safeId = sanitizeFirestoreId(session.id);
  const path = `ai_chats/${safeId}`;
  const messagesJson = JSON.stringify(session.messages).slice(0, 580000);
  const payload = {
    id: safeId,
    userId: user.uid,
    title: String(session.title || 'New Chat').slice(0, 150),
    model: String(session.model || 'gemini-4-hydrogen').slice(0, 75),
    messagesJson,
    updatedAt: session.updatedAt || new Date().toISOString(),
    createdAt: session.createdAt || new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'ai_chats', safeId), payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadCloudChatSessions(userId: string): Promise<CloudChatSession[]> {
  const path = 'ai_chats';
  try {
    const q = query(collection(db, path), where('userId', '==', userId), limit(50));
    const snap = await getDocs(q);
    const items: CloudChatSession[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data() as any;
      let messages: CloudChatMessage[] = [];
      try {
        messages = d.messagesJson ? JSON.parse(d.messagesJson) : [];
      } catch {
        messages = [];
      }
      items.push({
        id: d.id || docSnap.id,
        userId: d.userId,
        title: d.title || 'Untitled Chat',
        model: d.model || 'gemini-4-hydrogen',
        messages: Array.isArray(messages) ? messages : [],
        updatedAt: d.updatedAt || new Date().toISOString(),
        createdAt: d.createdAt || d.updatedAt || new Date().toISOString(),
      });
    });
    return items.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteCloudChatSession(chatId: string): Promise<void> {
  const safeId = sanitizeFirestoreId(chatId);
  const path = `ai_chats/${safeId}`;
  try {
    await deleteDoc(doc(db, 'ai_chats', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCloudAiProject(project: CloudAiProject): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const safeId = sanitizeFirestoreId(project.id);
  const path = `ai_projects/${safeId}`;
  const filesJson = JSON.stringify(project.files || []).slice(0, 680000);
  const payload: Record<string, any> = {
    id: safeId,
    userId: user.uid,
    name: String(project.name || 'Untitled Project').slice(0, 115),
    type: project.type,
    prompt: String(project.prompt || '').slice(0, 3900),
    filesCount: Array.isArray(project.files) ? project.files.length : 0,
    filesJson,
    createdAt: project.createdAt || new Date().toISOString(),
    updatedAt: project.updatedAt || new Date().toISOString(),
  };
  if (project.publishUrl) payload.publishUrl = String(project.publishUrl).slice(0, 490);
  if (project.githubUrl) payload.githubUrl = String(project.githubUrl).slice(0, 490);
  if (project.apkDownloadUrl) payload.apkDownloadUrl = String(project.apkDownloadUrl).slice(0, 490);

  try {
    await setDoc(doc(db, 'ai_projects', safeId), payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadCloudAiProjects(userId: string): Promise<CloudAiProject[]> {
  const path = 'ai_projects';
  try {
    const q = query(collection(db, path), where('userId', '==', userId), limit(50));
    const snap = await getDocs(q);
    const items: CloudAiProject[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data() as any;
      let files: CloudProjectFile[] = [];
      try {
        files = d.filesJson ? JSON.parse(d.filesJson) : [];
      } catch {
        files = [];
      }
      items.push({
        id: d.id || docSnap.id,
        userId: d.userId,
        name: d.name || 'Untitled Project',
        type: d.type === 'android' || d.type === 'code' ? d.type : 'website',
        prompt: d.prompt || '',
        files: Array.isArray(files) ? files : [],
        publishUrl: d.publishUrl,
        githubUrl: d.githubUrl,
        apkDownloadUrl: d.apkDownloadUrl,
        createdAt: d.createdAt || new Date().toISOString(),
        updatedAt: d.updatedAt || d.createdAt || new Date().toISOString(),
      });
    });
    return items.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteCloudAiProject(projectId: string): Promise<void> {
  const safeId = sanitizeFirestoreId(projectId);
  const path = `ai_projects/${safeId}`;
  try {
    await deleteDoc(doc(db, 'ai_projects', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
