import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  linkWithCredential,
  updatePassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  User as FirebaseAuthUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import bundledFirebaseConfig from '../firebase-applet-config.json';
import { ChatThread, LuxoModelId, LuxoUser } from './types/luxo';
import { DEFAULT_WORKING_MODEL_ID } from './utils/tokenLimitsEngine';

export const USER_CHATS_PAGE_SIZE = 25;
export const WORKSPACE_ITEMS_PAGE_SIZE = 40;
export const COLLECTIONS_PAGE_SIZE = 25;

export interface FirestorePageCursor {
  updatedAtMs: number;
  docId: string;
}

export interface FirestorePagedChatsResult {
  chats: ChatThread[];
  nextCursor: FirestorePageCursor | null;
  hasMore: boolean;
}

// Session-scoped caches to prevent redundant parent/document reads before writes
const verifiedParentDocUids = new Set<string>();
const knownChatDocKeys = new Set<string>();
const knownWorkspaceDocKeys = new Set<string>();
const knownProjectDocKeys = new Set<string>();

// Kendi Firebase projenizi bağlamak için .env içinde VITE_FIREBASE_* değerlerini
// tanımlayın (.env.example dosyasına bakın). VITE_FIREBASE_PROJECT_ID boşsa
// projeyle birlikte gelen firebase-applet-config.json kullanılır.
const envFirebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID as string | undefined,
  firestoreDatabaseId: import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID as string | undefined,
};
const firebaseConfig = (
  envFirebaseConfig.projectId?.trim() ? envFirebaseConfig : bundledFirebaseConfig
) as typeof bundledFirebaseConfig;

const app = initializeApp(firebaseConfig);
const firestoreDatabaseId = (
  firebaseConfig as { firestoreDatabaseId?: string }
).firestoreDatabaseId;
export const db = firestoreDatabaseId
  ? getFirestore(app, firestoreDatabaseId)
  : getFirestore(app);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Yalnızca gereken en az izinler: gelen kutusu/etiket/silme için modify, gönderme için send.
// (Gmail izinleri Google'da "kısıtlı" sınıftadır; izin ekranında bu iki kapsamın eklenmesi yeterlidir.)
export const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.send',
] as const;

export const gmailGoogleProvider = new GoogleAuthProvider();
for (const scope of GMAIL_SCOPES) {
  gmailGoogleProvider.addScope(scope);
}
gmailGoogleProvider.setCustomParameters({
  prompt: 'consent select_account',
  include_granted_scopes: 'true',
});

// Strict in-memory token store only (never localStorage or sessionStorage)
let inMemoryGmailAccessToken: string | null = null;
let inMemoryGmailEmail: string | null = null;

onAuthStateChanged(auth, (fbUser) => {
  if (!fbUser) {
    inMemoryGmailAccessToken = null;
    inMemoryGmailEmail = null;
    verifiedParentDocUids.clear();
    knownChatDocKeys.clear();
    knownWorkspaceDocKeys.clear();
    knownProjectDocKeys.clear();
  }
});

export function getGmailAccessToken(): string | null {
  return inMemoryGmailAccessToken;
}

export function getGmailUserEmail(): string | null {
  return inMemoryGmailEmail || auth.currentUser?.email || null;
}

export function clearGmailAccessToken(): void {
  inMemoryGmailAccessToken = null;
  inMemoryGmailEmail = null;
}

export const BOOTSTRAPPED_ADMIN_EMAIL = 'theoaiofficial@gmail.com';

export function isBootstrappedAdminEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
}

export async function getVerifiedAuthBearerHeaders(): Promise<Record<string, string>> {
  const current = auth.currentUser;
  if (!current) return {};
  try {
    const token = await current.getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

export async function signInWithGmailOAuth(): Promise<{
  user: FirebaseAuthUser;
  accessToken: string;
}> {
  const result = await signInWithPopup(auth, gmailGoogleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken || '';
  if (!accessToken) {
    throw new Error('Google Workspace Gmail erişim belirteci alınamadı.');
  }
  inMemoryGmailAccessToken = accessToken;
  inMemoryGmailEmail = result.user.email || null;
  return { user: result.user, accessToken };
}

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
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

const VALID_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

function sanitizeSafeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned.length > 0 && VALID_ID_PATTERN.test(cleaned)
    ? cleaned
    : `id_${Date.now()}`;
}

const USER_PROFILE_KEYS = [
  'uid',
  'displayName',
  'avatarText',
  'theme',
  'voiceName',
  'voiceRate',
  'customTone',
  'customInstructions',
  'workspaceType',
  'createdAt',
  'updatedAt',
] as const;

const CHAT_RECORD_KEYS = [
  'chatId',
  'ownerId',
  'title',
  'modelId',
  'lastUserPrompt',
  'lastAssistantReply',
  'messageCount',
  'createdAt',
  'updatedAt',
] as const;

function isFirestoreTimestamp(value: unknown): boolean {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    typeof (value as { toMillis?: unknown }).toMillis === 'function'
  );
}

function isCompleteUserProfileDoc(
  data: Record<string, unknown> | undefined,
  uid: string
): boolean {
  if (!data) return false;
  const keys = Object.keys(data);
  if (
    keys.length !== USER_PROFILE_KEYS.length ||
    !USER_PROFILE_KEYS.every((k) => keys.includes(k))
  ) {
    return false;
  }
  return (
    data.uid === uid &&
    typeof data.displayName === 'string' &&
    data.displayName.length >= 1 &&
    data.displayName.length <= 80 &&
    typeof data.avatarText === 'string' &&
    data.avatarText.length >= 1 &&
    data.avatarText.length <= 4 &&
    (data.theme === 'system' || data.theme === 'light' || data.theme === 'dark') &&
    typeof data.voiceName === 'string' &&
    data.voiceName.length >= 1 &&
    data.voiceName.length <= 30 &&
    typeof data.voiceRate === 'number' &&
    Number.isFinite(data.voiceRate) &&
    data.voiceRate >= 0.5 &&
    data.voiceRate <= 2.0 &&
    typeof data.customTone === 'string' &&
    data.customTone.length >= 1 &&
    data.customTone.length <= 40 &&
    typeof data.customInstructions === 'string' &&
    data.customInstructions.length <= 1500 &&
    typeof data.workspaceType === 'string' &&
    data.workspaceType.length >= 1 &&
    data.workspaceType.length <= 40 &&
    isFirestoreTimestamp(data.createdAt) &&
    isFirestoreTimestamp(data.updatedAt)
  );
}

function isCompleteChatRecordDoc(
  data: Record<string, unknown> | undefined,
  uid: string,
  chatId: string
): boolean {
  if (!data) return false;
  const keys = Object.keys(data);
  if (
    keys.length !== CHAT_RECORD_KEYS.length ||
    !CHAT_RECORD_KEYS.every((k) => keys.includes(k))
  ) {
    return false;
  }
  return (
    data.ownerId === uid &&
    data.chatId === chatId &&
    typeof data.title === 'string' &&
    data.title.length >= 1 &&
    data.title.length <= 120 &&
    typeof data.modelId === 'string' &&
    /^[a-zA-Z0-9._:/-]{1,128}$/.test(data.modelId) &&
    typeof data.lastUserPrompt === 'string' &&
    data.lastUserPrompt.length <= 4000 &&
    typeof data.lastAssistantReply === 'string' &&
    data.lastAssistantReply.length <= 8000 &&
    typeof data.messageCount === 'number' &&
    Number.isFinite(data.messageCount) &&
    data.messageCount >= 0 &&
    data.messageCount <= 10000 &&
    isFirestoreTimestamp(data.createdAt) &&
    isFirestoreTimestamp(data.updatedAt)
  );
}

export function sanitizeDisplayName(rawName?: string | null): string {
  if (!rawName) return 'Theo Kullanıcısı';
  const withoutDomain = rawName.includes('@')
    ? rawName.split('@')[0]
    : rawName;
  const cleaned = withoutDomain.replace(/[^\p{L}\p{N}\s._-]/gu, '').trim();
  return (cleaned || 'Theo Kullanıcısı').slice(0, 80);
}

export function buildAvatarInitials(name: string): string {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
  return (initials || 'TH').slice(0, 4);
}

export const GOOGLE_REDIRECT_PENDING_CODE = 'auth/redirect-pending';

export function getFirebaseAuthErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    return String((error as { code?: unknown }).code || '');
  }
  return '';
}

// Firebase Auth hata kodlarını kullanıcının anlayacağı Türkçe mesajlara çevirir.
export function describeFirebaseAuthError(error: unknown): string {
  const code = getFirebaseAuthErrorCode(error);
  const host =
    typeof window !== 'undefined' ? window.location.hostname : 'bu alan adı';
  switch (code) {
    case GOOGLE_REDIRECT_PENDING_CODE:
      return 'Google giriş sayfasına yönlendiriliyorsunuz…';
    case 'auth/unauthorized-domain':
      return `Bu alan adı (${host}) Firebase projesinde yetkili değil. Firebase Console → Authentication → Settings → Authorized domains bölümüne ekleyin.`;
    case 'auth/operation-not-allowed':
      return 'Google ile giriş Firebase projesinde etkin değil. Firebase Console → Authentication → Sign-in method bölümünden Google sağlayıcısını açın.';
    case 'auth/network-request-failed':
      return 'Firebase sunucularına ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.';
    case 'auth/too-many-requests':
      return 'Çok fazla başarısız deneme yapıldı. Lütfen biraz bekleyip tekrar deneyin.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google giriş penceresi kapatıldı.';
    case 'auth/popup-blocked':
      return 'Tarayıcı açılır pencereyi engelledi. Lütfen bu site için açılır pencerelere izin verin.';
    default:
      return 'Google ile bağlantı kurulamadı. Lütfen tarayıcı açılır pencere iznini kontrol edin.';
  }
}

export async function signInWithGoogleFirebase(): Promise<FirebaseAuthUser> {
  try {
    const credential = await signInWithPopup(auth, googleProvider);
    return credential.user;
  } catch (err: unknown) {
    const code = getFirebaseAuthErrorCode(err);
    // Popup engellenmişse veya ortam popup desteklemiyorsa tam sayfa yönlendirmeyi dene.
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      try {
        await signInWithRedirect(auth, googleProvider);
        const pending = new Error(
          'Google giriş sayfasına yönlendiriliyor'
        ) as Error & { code: string };
        pending.code = GOOGLE_REDIRECT_PENDING_CODE;
        throw pending;
      } catch (redirectErr: unknown) {
        if (getFirebaseAuthErrorCode(redirectErr) === GOOGLE_REDIRECT_PENDING_CODE) {
          throw redirectErr;
        }
        // Yönlendirme de başlatılamadıysa (ör. iframe kısıtı) asıl popup hatasını bildir.
        throw err;
      }
    }
    throw err;
  }
}

export async function signOutFirebase(): Promise<void> {
  clearGmailAccessToken();
  await signOut(auth);
}

/**
 * Google ile giriş yapmış kullanıcıya şifre ekler (e-posta/şifre sağlayıcısını bağlar).
 * Hesapta zaten şifre varsa mevcut şifreyi günceller.
 */
export async function setPasswordForCurrentUser(
  newPassword: string,
): Promise<{ ok: boolean; alreadyHadPassword?: boolean; message?: string }> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    return { ok: false, message: 'Önce Google hesabınızla giriş yapın.' };
  }
  const hasPassword = user.providerData.some((p) => p.providerId === 'password');
  try {
    if (hasPassword) {
      await updatePassword(user, newPassword);
      return { ok: true, alreadyHadPassword: true };
    }
    const credential = EmailAuthProvider.credential(user.email, newPassword);
    await linkWithCredential(user, credential);
    return { ok: true };
  } catch (err: unknown) {
    const code = getFirebaseAuthErrorCode(err);
    if (
      code === 'auth/provider-already-linked' ||
      code === 'auth/credential-already-in-use' ||
      code === 'auth/email-already-in-use'
    ) {
      try {
        await updatePassword(user, newPassword);
        return { ok: true, alreadyHadPassword: true };
      } catch (inner: unknown) {
        if (getFirebaseAuthErrorCode(inner) === 'auth/requires-recent-login') {
          return {
            ok: false,
            message: 'Şifre güncellemek için yeniden Google ile giriş yapmanız gerekiyor.',
          };
        }
        throw inner;
      }
    }
    if (code === 'auth/requires-recent-login') {
      return {
        ok: false,
        message: 'Şifre belirlemek için yeniden Google ile giriş yapmanız gerekiyor.',
      };
    }
    if (code === 'auth/weak-password') {
      return { ok: false, message: 'Şifre en az 6 karakter olmalı.' };
    }
    if (code === 'auth/operation-not-allowed') {
      return {
        ok: false,
        message:
          'E-posta/şifre girişi Firebase projesinde kapalı. Firebase Console → Authentication → Sign-in method → Email/Password sağlayıcısını etkinleştirin. Google oturumunuz açık; "Şifre belirlemeden devam et" ile de ilerleyebilirsiniz.',
      };
    }
    throw err;
  }
}

export { onAuthStateChanged };
export type { FirebaseAuthUser };

function clampVoiceRate(raw: unknown): number {
  return typeof raw === 'number' && Number.isFinite(raw)
    ? Math.min(2.0, Math.max(0.5, raw))
    : 1.0;
}

function safeBoundedStr(
  raw: unknown,
  fallback: string,
  maxLen: number
): string {
  const cleaned = typeof raw === 'string' ? raw.trim() : '';
  return (cleaned || fallback).slice(0, maxLen);
}

async function ensureParentUserDocReady(fbUser: FirebaseAuthUser): Promise<string> {
  const uid = sanitizeSafeId(fbUser.uid);
  if (verifiedParentDocUids.has(uid)) {
    return uid;
  }
  const path = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  const snap = await getDoc(userRef);
  if (!snap.exists() || !isCompleteUserProfileDoc(snap.data(), uid)) {
    if (isEmailVerifiedFor(fbUser)) {
      const existing = snap.exists() ? snap.data() : {};
      if (snap.exists()) {
        await deleteDoc(userRef).catch(() => {});
      }
      const safeName = sanitizeDisplayName(
        typeof existing.displayName === 'string' && existing.displayName
          ? existing.displayName
          : fbUser.displayName
      );
      await setDoc(userRef, {
        uid,
        displayName: safeName,
        avatarText: buildAvatarInitials(safeName),
        theme:
          existing.theme === 'dark' || existing.theme === 'light'
            ? existing.theme
            : 'system',
        voiceName: safeBoundedStr(existing.voiceName, 'Breeze', 30),
        voiceRate: clampVoiceRate(existing.voiceRate),
        customTone: safeBoundedStr(existing.customTone, 'Varsayılan', 40),
        customInstructions: String(existing.customInstructions || '').slice(
          0,
          1500
        ),
        workspaceType: safeBoundedStr(existing.workspaceType, 'Kişisel', 40),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.WRITE, path));
      verifiedParentDocUids.add(uid);
    }
  } else {
    verifiedParentDocUids.add(uid);
  }
  return uid;
}

export async function ensureAndSyncUserProfile(
  fbUser: FirebaseAuthUser,
  currentPrefs: Partial<LuxoUser>
): Promise<Partial<LuxoUser>> {
  const uid = sanitizeSafeId(fbUser.uid);
  const path = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  try {
    const snap = await getDoc(userRef);
    const safeName = sanitizeDisplayName(
      currentPrefs.name && currentPrefs.name !== 'Misafir Kullanıcı'
        ? currentPrefs.name
        : fbUser.displayName
    );
    const avatarText = buildAvatarInitials(safeName);

    if (!snap.exists() || !isCompleteUserProfileDoc(snap.data(), uid)) {
      const existing = snap.exists() ? snap.data() : {};
      const resolvedName = sanitizeDisplayName(
        typeof existing.displayName === 'string' && existing.displayName
          ? existing.displayName
          : safeName
      );
      const resolvedAvatar = buildAvatarInitials(resolvedName);
      const resolvedTheme =
        existing.theme === 'dark' || existing.theme === 'light'
          ? existing.theme
          : currentPrefs.theme === 'dark' || currentPrefs.theme === 'light'
          ? currentPrefs.theme
          : 'system';
      const resolvedVoice = safeBoundedStr(
        existing.voiceName || currentPrefs.voiceName,
        'Breeze',
        30
      );
      const resolvedRate = clampVoiceRate(
        typeof existing.voiceRate === 'number' && Number.isFinite(existing.voiceRate)
          ? existing.voiceRate
          : currentPrefs.voiceRate
      );
      const resolvedTone = safeBoundedStr(
        existing.customTone || currentPrefs.customTone,
        'Varsayılan',
        40
      );
      const resolvedInstructions = String(
        existing.customInstructions ?? currentPrefs.customInstructions ?? ''
      ).slice(0, 1500);
      const resolvedWorkspace = safeBoundedStr(
        existing.workspaceType || currentPrefs.workspaceType,
        'Kişisel',
        40
      );

      if (isEmailVerifiedFor(fbUser)) {
        const createOrMigratePayload = {
          uid,
          displayName: resolvedName,
          avatarText: resolvedAvatar,
          theme: resolvedTheme,
          voiceName: resolvedVoice,
          voiceRate: resolvedRate,
          customTone: resolvedTone,
          customInstructions: resolvedInstructions,
          workspaceType: resolvedWorkspace,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        try {
          if (snap.exists()) {
            await deleteDoc(userRef).catch(() => {});
          }
          await setDoc(userRef, createOrMigratePayload);
          verifiedParentDocUids.add(uid);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      }
      return {
        id: uid,
        name: resolvedName,
        avatarText: resolvedAvatar,
        avatarUrl: fbUser.photoURL || undefined,
        theme: resolvedTheme,
        voiceName: resolvedVoice,
        voiceRate: resolvedRate,
        customTone: resolvedTone,
        customInstructions: resolvedInstructions,
        workspaceType: resolvedWorkspace,
      };
    }

    verifiedParentDocUids.add(uid);
    const data = snap.data();
    return {
      id: uid,
      name: sanitizeDisplayName(data.displayName || safeName),
      avatarText: (data.avatarText || avatarText).slice(0, 4),
      avatarUrl: fbUser.photoURL || undefined,
      theme: data.theme || 'system',
      voiceName: data.voiceName || 'Breeze',
      voiceRate: typeof data.voiceRate === 'number' ? data.voiceRate : 1.0,
      customTone: data.customTone || 'Varsayılan',
      customInstructions: data.customInstructions || '',
      workspaceType: data.workspaceType || 'Kişisel',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateUserProfileInFirestore(
  user: LuxoUser
): Promise<void> {
  if (user.isGuest || !auth.currentUser || !isCurrentUserEmailVerified()) {
    return;
  }
  const uid = sanitizeSafeId(auth.currentUser.uid);
  const path = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  try {
    const snap = await getDoc(userRef);
    const safeName = sanitizeDisplayName(user.name);
    const avatarText = buildAvatarInitials(safeName);
    const theme =
      user.theme === 'dark' || user.theme === 'light' ? user.theme : 'system';
    const voiceName = safeBoundedStr(user.voiceName, 'Breeze', 30);
    const voiceRate = clampVoiceRate(user.voiceRate);
    const customTone = safeBoundedStr(user.customTone, 'Varsayılan', 40);
    const customInstructions = String(user.customInstructions || '').slice(0, 1500);
    const workspaceType = safeBoundedStr(user.workspaceType, 'Kişisel', 40);

    const mutableFields = {
      displayName: safeName,
      avatarText,
      theme,
      voiceName,
      voiceRate,
      customTone,
      customInstructions,
      workspaceType,
    };

    if (!snap.exists()) {
      await setDoc(userRef, {
        uid,
        ...mutableFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (!isCompleteUserProfileDoc(snap.data(), uid)) {
      await deleteDoc(userRef).catch(() => {});
      await setDoc(userRef, {
        uid,
        ...mutableFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        ...mutableFields,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function readTimestampMillis(val: unknown, fallback: number): number {
  if (
    val &&
    typeof val === 'object' &&
    typeof (val as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return fallback;
}

function mapChatSnapshotDoc(
  docId: string,
  data: Record<string, unknown>
): ChatThread {
  const createdAt = readTimestampMillis(data.createdAt, Date.now());
  const updatedAt = readTimestampMillis(data.updatedAt, createdAt);
  const resolvedModelId = (String(data.modelId || DEFAULT_WORKING_MODEL_ID) as LuxoModelId);
  const messages = [];
  if (data.lastUserPrompt) {
    messages.push({
      id: `${docId}-u`,
      role: 'user' as const,
      content: String(data.lastUserPrompt),
      timestamp: Math.max(0, updatedAt - 1000),
    });
  }
  if (data.lastAssistantReply) {
    messages.push({
      id: `${docId}-a`,
      role: 'assistant' as const,
      content: String(data.lastAssistantReply),
      modelId: resolvedModelId,
      timestamp: updatedAt,
    });
  }
  return {
    id: String(data.chatId || docId),
    userId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
    title: String(data.title || 'Kayıtlı Sohbet'),
    modelId: resolvedModelId,
    createdAt,
    updatedAt,
    messages,
  };
}

function buildCompactChatFields(chat: ChatThread, uid: string, chatId: string) {
  const lastUserMsg =
    [...chat.messages].reverse().find((m) => m.role === 'user')?.content || '';
  const lastAssistantObj = [...chat.messages]
    .reverse()
    .find((m) => m.role === 'assistant');
  const lastAssistantMsg =
    lastAssistantObj?.content ||
    (lastAssistantObj?.comparisonResponses
      ? lastAssistantObj.comparisonResponses
          .map((cr) => `[${cr.modelId}]: ${cr.content}`)
          .join('\n\n---\n\n')
      : '');

  const rawModelId = String(chat.modelId || DEFAULT_WORKING_MODEL_ID).slice(0, 128);
  const modelId: string = /^[a-zA-Z0-9._:/-]{1,128}$/.test(rawModelId)
    ? rawModelId
    : DEFAULT_WORKING_MODEL_ID;

  return {
    chatId,
    ownerId: uid,
    title: (chat.title?.trim() || 'Yeni Sohbet').slice(0, 120),
    modelId,
    lastUserPrompt: lastUserMsg.slice(0, 4000),
    lastAssistantReply: lastAssistantMsg.slice(0, 8000),
    messageCount: Math.min(10000, Math.max(0, chat.messages.length)),
  };
}

export async function saveChatToFirestore(chat: ChatThread): Promise<boolean> {
  if (!auth.currentUser || !isCurrentUserEmailVerified()) return false;
  const uid = await ensureParentUserDocReady(auth.currentUser);
  const chatId = sanitizeSafeId(chat.id);
  const path = `users/${uid}/chats/${chatId}`;
  const chatRef = doc(db, 'users', uid, 'chats', chatId);
  const cacheKey = `${uid}:${chatId}`;
  const fields = buildCompactChatFields(chat, uid, chatId);

  try {
    if (knownChatDocKeys.has(cacheKey)) {
      try {
        await updateDoc(chatRef, {
          title: fields.title,
          modelId: fields.modelId,
          lastUserPrompt: fields.lastUserPrompt,
          lastAssistantReply: fields.lastAssistantReply,
          messageCount: fields.messageCount,
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch {
        knownChatDocKeys.delete(cacheKey);
      }
    }

    const snap = await getDoc(chatRef);
    if (!snap.exists() || !isCompleteChatRecordDoc(snap.data(), uid, chatId)) {
      if (snap.exists()) {
        await deleteDoc(chatRef).catch(() => {});
      }
      await setDoc(chatRef, {
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(chatRef, {
        title: fields.title,
        modelId: fields.modelId,
        lastUserPrompt: fields.lastUserPrompt,
        lastAssistantReply: fields.lastAssistantReply,
        messageCount: fields.messageCount,
        updatedAt: serverTimestamp(),
      });
    }
    knownChatDocKeys.add(cacheKey);
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function batchSyncUserChatsToFirestore(
  chats: ChatThread[]
): Promise<number> {
  if (!auth.currentUser || !isCurrentUserEmailVerified() || chats.length === 0) {
    return 0;
  }
  const uid = await ensureParentUserDocReady(auth.currentUser);
  let synced = 0;
  for (let i = 0; i < chats.length; i += 450) {
    const chunk = chats.slice(i, i + 450);
    const batch = writeBatch(db);
    for (const chat of chunk) {
      const chatId = sanitizeSafeId(chat.id);
      const chatRef = doc(db, 'users', uid, 'chats', chatId);
      const fields = buildCompactChatFields(chat, uid, chatId);
      const cacheKey = `${uid}:${chatId}`;
      if (knownChatDocKeys.has(cacheKey)) {
        batch.update(chatRef, {
          title: fields.title,
          modelId: fields.modelId,
          lastUserPrompt: fields.lastUserPrompt,
          lastAssistantReply: fields.lastAssistantReply,
          messageCount: fields.messageCount,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(chatRef, {
          ...fields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        knownChatDocKeys.add(cacheKey);
      }
      synced += 1;
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/chats`);
    }
  }
  return synced;
}

export async function removeChatFromFirestore(chatIdRaw: string): Promise<void> {
  if (!auth.currentUser || !isCurrentUserEmailVerified()) return;
  const uid = await ensureParentUserDocReady(auth.currentUser);
  const chatId = sanitizeSafeId(chatIdRaw);
  const path = `users/${uid}/chats/${chatId}`;
  const chatRef = doc(db, 'users', uid, 'chats', chatId);
  knownChatDocKeys.delete(`${uid}:${chatId}`);

  try {
    await deleteDoc(chatRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function batchDeleteUserChatsInFirestore(
  chatIds?: string[]
): Promise<number> {
  if (!auth.currentUser || !isCurrentUserEmailVerified()) return 0;
  const uid = await ensureParentUserDocReady(auth.currentUser);
  const basePath = `users/${uid}/chats`;

  try {
    let targetIds = (chatIds || []).map((id) => sanitizeSafeId(id));
    if (targetIds.length === 0) {
      const snap = await getDocs(
        query(
          collection(db, 'users', uid, 'chats'),
          where('ownerId', '==', uid),
          limit(200)
        )
      );
      targetIds = snap.docs.map((d) => sanitizeSafeId(d.id));
    }
    if (targetIds.length === 0) return 0;

    let deleted = 0;
    for (let i = 0; i < targetIds.length; i += 450) {
      const chunk = targetIds.slice(i, i + 450);
      const batch = writeBatch(db);
      for (const chatId of chunk) {
        batch.delete(doc(db, 'users', uid, 'chats', chatId));
        knownChatDocKeys.delete(`${uid}:${chatId}`);
        deleted += 1;
      }
      await batch.commit();
    }
    return deleted;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, basePath);
  }
}

export function subscribeUserChats(
  uidRaw: string,
  onReceive: (
    synced: ChatThread[],
    meta?: { nextCursor: FirestorePageCursor | null; hasMore: boolean }
  ) => void,
  pageLimit = USER_CHATS_PAGE_SIZE
): () => void {
  const current = auth.currentUser;
  if (!current || !uidRaw) {
    return () => {};
  }
  const uid = sanitizeSafeId(current.uid);
  if (sanitizeSafeId(uidRaw) !== uid) {
    return () => {};
  }

  const boundedLimit = Math.min(100, Math.max(1, pageLimit));
  const path = `users/${uid}/chats`;
  const chatsCol = collection(db, 'users', uid, 'chats');
  // Bound reads with orderBy(updatedAt, documentId) + limit; enforce ownerId == uid for Pillar 8
  const chatsQuery = query(
    chatsCol,
    where('ownerId', '==', uid),
    orderBy('updatedAt', 'desc'),
    orderBy(documentId(), 'desc'),
    limit(boundedLimit)
  );

  return onSnapshot(
    chatsQuery,
    (snapshot) => {
      const loaded: ChatThread[] = snapshot.docs.map((d) => {
        knownChatDocKeys.add(`${uid}:${d.id}`);
        return mapChatSnapshotDoc(d.id, d.data());
      });
      const lastDoc = snapshot.docs[snapshot.docs.length - 1];
      const nextCursor =
        lastDoc && snapshot.docs.length >= boundedLimit
          ? {
              updatedAtMs: readTimestampMillis(lastDoc.data()?.updatedAt, Date.now()),
              docId: lastDoc.id,
            }
          : null;
      onReceive(loaded, {
        nextCursor,
        hasMore: snapshot.docs.length >= boundedLimit,
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function fetchMoreUserChatsPage(
  uidRaw: string,
  cursor: FirestorePageCursor,
  pageLimit = USER_CHATS_PAGE_SIZE
): Promise<FirestorePagedChatsResult> {
  const current = auth.currentUser;
  if (!current || !uidRaw) {
    return { chats: [], nextCursor: null, hasMore: false };
  }
  const uid = sanitizeSafeId(current.uid);
  if (sanitizeSafeId(uidRaw) !== uid) {
    return { chats: [], nextCursor: null, hasMore: false };
  }

  const boundedLimit = Math.min(100, Math.max(1, pageLimit));
  const path = `users/${uid}/chats`;
  try {
    const q = query(
      collection(db, 'users', uid, 'chats'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      orderBy(documentId(), 'desc'),
      startAfter(Timestamp.fromMillis(cursor.updatedAtMs), cursor.docId),
      limit(boundedLimit)
    );
    const snapshot = await getDocs(q);
    const chats = snapshot.docs.map((d) => {
      knownChatDocKeys.add(`${uid}:${d.id}`);
      return mapChatSnapshotDoc(d.id, d.data());
    });
    const lastDoc = snapshot.docs[snapshot.docs.length - 1];
    const hasMore = snapshot.docs.length >= boundedLimit;
    const nextCursor =
      lastDoc && hasMore
        ? {
            updatedAtMs: readTimestampMillis(lastDoc.data()?.updatedAt, Date.now()),
            docId: lastDoc.id,
          }
        : null;
    return { chats, nextCursor, hasMore };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function registerWithEmailPassword(
  email: string,
  pass: string,
  displayName: string
): Promise<{ user: FirebaseAuthUser; verificationSent: boolean }> {
  const cleanEmail = email.trim();
  const cleanPass = pass.trim();
  const safeName = sanitizeDisplayName(displayName.trim() || 'Theo Kullanıcısı');
  const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, cleanPass);
  await updateProfile(userCredential.user, { displayName: safeName }).catch(() => {});
  let verificationSent = false;
  try {
    await sendEmailVerification(userCredential.user);
    verificationSent = true;
  } catch {
    // handled gracefully
  }
  return { user: userCredential.user, verificationSent };
}

export async function loginWithEmailPassword(
  email: string,
  pass: string
): Promise<FirebaseAuthUser> {
  const cleanEmail = email.trim();
  const cleanPass = pass.trim();
  const cred = await signInWithEmailAndPassword(auth, cleanEmail, cleanPass);
  return cred.user;
}

export interface SendEmailCodeResult {
  ok: boolean;
  code?: string;
  error?: string;
  delivery?: 'gmail' | 'resend';
  expiresInSec?: number;
  resendAfterSec?: number;
}

const CODE_VERIFIED_KEY = 'theo_code_verified_emails_v1';

/** 6 haneli kodla doğrulanmış e-postaları (bu cihazda) okur. */
export function isEmailCodeVerified(email?: string | null): boolean {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return false;
  try {
    const raw = localStorage.getItem(CODE_VERIFIED_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) && list.includes(clean);
  } catch {
    return false;
  }
}

/** E-postayı kodla doğrulanmış olarak işaretler. */
export function markEmailCodeVerified(email: string): void {
  const clean = email.trim().toLowerCase();
  if (!clean) return;
  try {
    const raw = localStorage.getItem(CODE_VERIFIED_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    const arr = Array.isArray(list) ? (list as string[]) : [];
    if (!arr.includes(clean)) {
      arr.push(clean);
      localStorage.setItem(CODE_VERIFIED_KEY, JSON.stringify(arr.slice(-20)));
    }
  } catch {
    // depolama kapalıysa yoksay
  }
  codeVerifiedEmails.add(clean);
}

const codeVerifiedEmails = new Set<string>();

function isEmailVerifiedFor(fbUser: { email?: string | null; emailVerified?: boolean }): boolean {
  if (fbUser.emailVerified) return true;
  const clean = (fbUser.email || '').trim().toLowerCase();
  return Boolean(clean && (codeVerifiedEmails.has(clean) || isEmailCodeVerified(clean)));
}

/** Oturumdaki kullanıcının e-postası doğrulanmış mı (Firebase bağlantısı ya da 6 haneli kod)? */
export function isCurrentUserEmailVerified(): boolean {
  const cur = auth.currentUser;
  if (!cur) return false;
  return isEmailVerifiedFor({ email: cur.email, emailVerified: cur.emailVerified });
}

/** Worker üzerinden 6 haneli e-posta doğrulama kodu ister. */
export async function sendEmailCode(email: string, gmailAccessToken?: string): Promise<SendEmailCodeResult> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (gmailAccessToken) headers.Authorization = `Bearer ${gmailAccessToken}`;
    const res = await fetch('/api/auth/send-code', {
      method: 'POST',
      headers,
      body: JSON.stringify({ email }),
    });
    const data = (await res.json().catch(() => null)) as SendEmailCodeResult | null;
    if (data) return data;
    return { ok: false, code: 'HTTP_' + res.status, error: 'Kod gönderilemedi.' };
  } catch {
    return { ok: false, code: 'NETWORK', error: 'Sunucuya ulaşılamadı. Bağlantını kontrol et.' };
  }
}

/** Worker'a gönderilen 6 haneli kodu doğrular. */
export async function verifyEmailCode(
  email: string,
  code: string,
): Promise<{ ok: boolean; verified?: boolean; error?: string; code?: string }> {
  try {
    const res = await fetch('/api/auth/verify-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, code }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok: boolean;
      verified?: boolean;
      error?: string;
      code?: string;
    } | null;
    if (data?.ok && data.verified) {
      markEmailCodeVerified(email);
      if (auth.currentUser) await auth.currentUser.reload().catch(() => {});
    }
    return data || { ok: false, error: 'Kod doğrulanamadı.' };
  } catch {
    return { ok: false, error: 'Sunucuya ulaşılamadı. Bağlantını kontrol et.' };
  }
}

export async function requestPasswordReset(email: string): Promise<void> {
  const cleanEmail = email.trim();
  await sendPasswordResetEmail(auth, cleanEmail);
}

export async function resendVerificationEmail(): Promise<boolean> {
  if (!auth.currentUser) return false;
  await sendEmailVerification(auth.currentUser);
  return true;
}

export async function refreshCurrentUserVerification(): Promise<boolean> {
  if (!auth.currentUser) return false;
  await auth.currentUser.reload();
  return isCurrentUserEmailVerified();
}

export async function submitFeedbackToFirestore(
  category: 'Hata Bildirimi' | 'Özellik Önerisi' | 'Genel Geri Bildirim',
  subject: string,
  message: string,
  details?: {
    errorType?: string;
    screenshotUrl?: string;
    deviceInfo?: string;
    modelId?: string;
    rating?: number;
  }
): Promise<void> {
  if (!auth.currentUser || !isCurrentUserEmailVerified()) return;
  const uid = await ensureParentUserDocReady(auth.currentUser);
  const feedbackId = `fb_${Date.now()}`;
  const path = `feedback/${feedbackId}`;
  const safeSubject = (subject.trim() || `${category} - Theo AI`).slice(0, 120);
  const safeMessage = (message.trim() || safeSubject).slice(0, 2000);

  const payload: Record<string, unknown> = {
    feedbackId,
    authorId: uid,
    category,
    subject: safeSubject,
    message: safeMessage,
    status: 'submitted',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (details?.errorType) payload.errorType = details.errorType.slice(0, 60);
  if (details?.screenshotUrl) payload.screenshotUrl = details.screenshotUrl.slice(0, 500000);
  if (details?.deviceInfo) payload.deviceInfo = details.deviceInfo.slice(0, 500);
  if (details?.modelId) payload.modelId = details.modelId.slice(0, 80);
  if (typeof details?.rating === 'number') payload.rating = Math.round(details.rating);

  try {
    await setDoc(doc(db, 'feedback', feedbackId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function isVerifiedFirebaseAdmin(): boolean {
  const cur = auth.currentUser;
  return Boolean(cur && cur.emailVerified && cur.email === BOOTSTRAPPED_ADMIN_EMAIL);
}

export async function syncPublicSocialProfileToFirestore(input: {
  displayName: string;
  handle: string;
  roleTitle: string;
  bio: string;
  avatarUrl: string;
  interests: string[];
}): Promise<void> {
  if (!auth.currentUser || !isCurrentUserEmailVerified()) return;
  const uid = sanitizeSafeId(auth.currentUser.uid);
  const path = `publicProfiles/${uid}`;
  const profileRef = doc(db, 'publicProfiles', uid);

  const safeHandle = input.handle
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 28);
  const normalizedHandle = safeHandle.length >= 3 ? safeHandle : `uye_${uid.slice(0, 8)}`.toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const safeInterests = (input.interests || [])
    .map((t) => String(t).trim().slice(0, 32))
    .filter((t) => t.length >= 2)
    .slice(0, 10);

  try {
    const snap = await getDoc(profileRef);
    const baseFields = {
      displayName: sanitizeDisplayName(input.displayName).slice(0, 80),
      handle: normalizedHandle,
      roleTitle: (input.roleTitle.trim() || 'Topluluk Üyesi').slice(0, 80),
      bio: input.bio.trim().slice(0, 280),
      avatarUrl: (input.avatarUrl.trim() || 'preset:selin').slice(0, 500),
      interests: safeInterests,
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(profileRef, {
        uid,
        ...baseFields,
        visibility: 'public',
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(profileRef, baseFields);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncUserFavoriteToFirestore(
  targetType: 'event' | 'announcement',
  targetIdRaw: string,
  favorited: boolean
): Promise<void> {
  if (!auth.currentUser || !isCurrentUserEmailVerified()) return;
  const uid = await ensureParentUserDocReady(auth.currentUser);
  const targetId = sanitizeSafeId(targetIdRaw);
  const favoriteId = sanitizeSafeId(`${targetType}_${targetId}`);
  const path = `users/${uid}/favorites/${favoriteId}`;
  const favRef = doc(db, 'users', uid, 'favorites', favoriteId);

  try {
    const snap = await getDoc(favRef);
    if (favorited && !snap.exists()) {
      await setDoc(favRef, {
        favoriteId,
        ownerId: uid,
        targetType,
        targetId,
        createdAt: serverTimestamp(),
      });
    } else if (!favorited && snap.exists()) {
      await deleteDoc(favRef);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncSocialConnectionToFirestore(
  peerIdRaw: string,
  relationType: 'following' | 'friend' | 'both' | 'none'
): Promise<void> {
  if (!auth.currentUser || !isCurrentUserEmailVerified()) return;
  const uid = await ensureParentUserDocReady(auth.currentUser);
  const peerId = sanitizeSafeId(peerIdRaw);
  if (peerId === uid) return;
  const path = `users/${uid}/connections/${peerId}`;
  const connRef = doc(db, 'users', uid, 'connections', peerId);

  try {
    const snap = await getDoc(connRef);
    if (relationType === 'none') {
      if (snap.exists()) {
        await deleteDoc(connRef);
      }
      return;
    }
    if (!snap.exists()) {
      await setDoc(connRef, {
        peerId,
        ownerId: uid,
        relationType,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(connRef, {
        relationType,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createEventInFirestore(event: {
  id: string;
  title: string;
  description: string;
  category:
    | 'Konferans & Zirve'
    | 'Atölye (Workshop)'
    | 'Topluluk Buluşması'
    | 'Canlı Yayın & Lansman';
  dateIso: string;
  startTime: string;
  endTime: string;
  location: string;
  speakerName: string;
  capacity: number;
}): Promise<void> {
  if (!isVerifiedFirebaseAdmin() || !auth.currentUser) return;
  const uid = sanitizeSafeId(auth.currentUser.uid);
  const eventId = sanitizeSafeId(event.id);
  const path = `events/${eventId}`;

  try {
    await setDoc(doc(db, 'events', eventId), {
      eventId,
      title: event.title.trim().slice(0, 120),
      description: event.description.trim().slice(0, 1500),
      category: event.category,
      dateIso: event.dateIso.slice(0, 10),
      startTime: event.startTime.slice(0, 5),
      endTime: event.endTime.slice(0, 5),
      location: event.location.trim().slice(0, 140),
      speakerName: event.speakerName.trim().slice(0, 80),
      capacity: Math.min(10000, Math.max(10, Math.round(event.capacity))),
      createdBy: uid,
      status: 'published',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createAnnouncementInFirestore(ann: {
  id: string;
  title: string;
  summary: string;
  priority: 'Önemli' | 'Güncelleme' | 'Topluluk';
  tag: string;
  pinned: boolean;
}): Promise<void> {
  if (!isVerifiedFirebaseAdmin() || !auth.currentUser) return;
  const uid = sanitizeSafeId(auth.currentUser.uid);
  const announcementId = sanitizeSafeId(ann.id);
  const path = `announcements/${announcementId}`;

  try {
    await setDoc(doc(db, 'announcements', announcementId), {
      announcementId,
      title: ann.title.trim().slice(0, 120),
      summary: ann.summary.trim().slice(0, 1500),
      priority: ann.priority,
      tag: (ann.tag.trim() || 'Genel Duyuru').slice(0, 40),
      pinned: Boolean(ann.pinned),
      createdBy: uid,
      status: 'published',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncPrivateRoomToFirestore(room: {
  id: string;
  name: string;
  topic: string;
  roomType: 'direct' | 'private-room';
  memberUids: string[];
}): Promise<void> {
  if (!auth.currentUser || !isCurrentUserEmailVerified()) return;
  const uid = sanitizeSafeId(auth.currentUser.uid);
  const roomId = sanitizeSafeId(room.id);
  const path = `privateRooms/${roomId}`;
  const roomRef = doc(db, 'privateRooms', roomId);
  const memberIds = Array.from(
    new Set([uid, ...room.memberUids.map((m) => sanitizeSafeId(m))])
  ).slice(0, 10);

  try {
    const snap = await getDoc(roomRef);
    if (!snap.exists()) {
      await setDoc(roomRef, {
        roomId,
        name: room.name.trim().slice(0, 80),
        topic: room.topic.trim().slice(0, 200),
        roomType: room.roomType,
        ownerId: uid,
        memberIds,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createPrivateRoomWithWelcomeBatch(input: {
  room: {
    id: string;
    name: string;
    topic: string;
    roomType: 'direct' | 'private-room';
    memberUids: string[];
  };
  welcomeMessage?: {
    messageId: string;
    senderName: string;
    content: string;
  };
}): Promise<void> {
  if (!auth.currentUser || !isCurrentUserEmailVerified()) return;
  const uid = sanitizeSafeId(auth.currentUser.uid);
  const roomId = sanitizeSafeId(input.room.id);
  const roomPath = `privateRooms/${roomId}`;
  const roomRef = doc(db, 'privateRooms', roomId);
  const memberIds = Array.from(
    new Set([uid, ...input.room.memberUids.map((m) => sanitizeSafeId(m))])
  ).slice(0, 10);

  try {
    const batch = writeBatch(db);
    batch.set(roomRef, {
      roomId,
      name: input.room.name.trim().slice(0, 80),
      topic: input.room.topic.trim().slice(0, 200),
      roomType: input.room.roomType,
      ownerId: uid,
      memberIds,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (input.welcomeMessage) {
      const msgId = sanitizeSafeId(input.welcomeMessage.messageId);
      batch.set(doc(db, 'privateRooms', roomId, 'messages', msgId), {
        messageId: msgId,
        roomId,
        senderId: uid,
        senderName: sanitizeDisplayName(input.welcomeMessage.senderName).slice(0, 80),
        content: input.welcomeMessage.content.trim().slice(0, 2000),
        visibleToUids: memberIds,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, roomPath);
  }
}

export async function syncRoomMessageToFirestore(input: {
  roomId: string;
  messageId: string;
  senderName: string;
  content: string;
  visibleToUids: string[];
}): Promise<void> {
  if (!auth.currentUser || !isCurrentUserEmailVerified()) return;
  const uid = sanitizeSafeId(auth.currentUser.uid);
  const roomId = sanitizeSafeId(input.roomId);
  const messageId = sanitizeSafeId(input.messageId);
  const path = `privateRooms/${roomId}/messages/${messageId}`;
  const parentRef = doc(db, 'privateRooms', roomId);

  try {
    const parentSnap = await getDoc(parentRef);
    if (!parentSnap.exists()) return;
    const parentMembers = Array.isArray(parentSnap.data()?.memberIds)
      ? (parentSnap.data()?.memberIds as string[])
      : [uid];
    if (!parentMembers.includes(uid)) return;

    await setDoc(doc(db, 'privateRooms', roomId, 'messages', messageId), {
      messageId,
      roomId,
      senderId: uid,
      senderName: sanitizeDisplayName(input.senderName).slice(0, 80),
      content: input.content.trim().slice(0, 2000),
      visibleToUids: parentMembers,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function verifyFirestoreServerHealth(): Promise<{
  ok: boolean;
  latencyMs: number;
  projectId: string;
  databaseId: string;
  authenticatedUid: string | null;
  errorMessage?: string;
}> {
  const startedAt = Date.now();
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return {
      ok: true,
      latencyMs: Math.max(1, Date.now() - startedAt),
      projectId: firebaseConfig.projectId,
      databaseId: firestoreDatabaseId || '(default)',
      authenticatedUid: auth.currentUser?.uid || null,
    };
  } catch (error) {
    return {
      ok: false,
      latencyMs: Math.max(1, Date.now() - startedAt),
      projectId: firebaseConfig.projectId,
      databaseId: firestoreDatabaseId || '(default)',
      authenticatedUid: auth.currentUser?.uid || null,
      errorMessage: error instanceof Error ? error.message : String(error),
    };
  }
}

export interface SyncedLangdockFirestoreRecord {
  id: string;
  itemType: 'assistant' | 'prompt' | 'knowledge' | 'workflow' | 'integration';
  title: string;
  category: string;
  modelId: string;
  content: string;
  isEnabled: boolean;
  updatedAtMs: number;
}

export async function syncLangdockItemToFirestore(input: {
  id: string;
  itemType: 'assistant' | 'prompt' | 'knowledge' | 'workflow' | 'integration';
  title: string;
  category: string;
  modelId: string;
  content: string;
  isEnabled: boolean;
}): Promise<boolean> {
  if (!auth.currentUser || !isCurrentUserEmailVerified()) return false;
  const uid = await ensureParentUserDocReady(auth.currentUser);
  const itemId = sanitizeSafeId(input.id);
  const path = `users/${uid}/workspaceItems/${itemId}`;
  const itemRef = doc(db, 'users', uid, 'workspaceItems', itemId);
  const cacheKey = `${uid}:${itemId}`;

  const safeTitle = safeBoundedStr(input.title, 'Theo Öğesi', 120);
  const safeCategory = safeBoundedStr(input.category, 'Genel', 60);
  const safeModelId = safeBoundedStr(input.modelId, DEFAULT_WORKING_MODEL_ID, 40);
  const safeContent = String(input.content || '').slice(0, 4000);

  try {
    if (knownWorkspaceDocKeys.has(cacheKey)) {
      try {
        await updateDoc(itemRef, {
          title: safeTitle,
          category: safeCategory,
          modelId: safeModelId,
          content: safeContent,
          isEnabled: Boolean(input.isEnabled),
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch {
        knownWorkspaceDocKeys.delete(cacheKey);
      }
    }

    const snap = await getDoc(itemRef);
    if (!snap.exists()) {
      await setDoc(itemRef, {
        itemId,
        ownerId: uid,
        itemType: input.itemType,
        title: safeTitle,
        category: safeCategory,
        modelId: safeModelId,
        content: safeContent,
        isEnabled: Boolean(input.isEnabled),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(itemRef, {
        title: safeTitle,
        category: safeCategory,
        modelId: safeModelId,
        content: safeContent,
        isEnabled: Boolean(input.isEnabled),
        updatedAt: serverTimestamp(),
      });
    }
    knownWorkspaceDocKeys.add(cacheKey);
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function batchSyncWorkspaceItemsToFirestore(
  items: Array<{
    id: string;
    itemType: 'assistant' | 'prompt' | 'knowledge' | 'workflow' | 'integration';
    title: string;
    category: string;
    modelId: string;
    content: string;
    isEnabled: boolean;
  }>
): Promise<number> {
  if (!auth.currentUser || !isCurrentUserEmailVerified() || items.length === 0) {
    return 0;
  }
  const uid = await ensureParentUserDocReady(auth.currentUser);
  let synced = 0;

  for (let i = 0; i < items.length; i += 450) {
    const chunk = items.slice(i, i + 450);
    const batch = writeBatch(db);
    for (const item of chunk) {
      const itemId = sanitizeSafeId(item.id);
      const itemRef = doc(db, 'users', uid, 'workspaceItems', itemId);
      const cacheKey = `${uid}:${itemId}`;
      const safeTitle = safeBoundedStr(item.title, 'Theo Öğesi', 120);
      const safeCategory = safeBoundedStr(item.category, 'Genel', 60);
      const safeModelId = safeBoundedStr(item.modelId, DEFAULT_WORKING_MODEL_ID, 40);
      const safeContent = String(item.content || '').slice(0, 4000);

      if (knownWorkspaceDocKeys.has(cacheKey)) {
        batch.update(itemRef, {
          title: safeTitle,
          category: safeCategory,
          modelId: safeModelId,
          content: safeContent,
          isEnabled: Boolean(item.isEnabled),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(itemRef, {
          itemId,
          ownerId: uid,
          itemType: item.itemType,
          title: safeTitle,
          category: safeCategory,
          modelId: safeModelId,
          content: safeContent,
          isEnabled: Boolean(item.isEnabled),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        knownWorkspaceDocKeys.add(cacheKey);
      }
      synced += 1;
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/workspaceItems`);
    }
  }
  return synced;
}

export async function deleteLangdockItemFromFirestore(
  itemIdRaw: string
): Promise<void> {
  if (!auth.currentUser || !isCurrentUserEmailVerified()) return;
  const uid = await ensureParentUserDocReady(auth.currentUser);
  const itemId = sanitizeSafeId(itemIdRaw);
  const path = `users/${uid}/workspaceItems/${itemId}`;
  const itemRef = doc(db, 'users', uid, 'workspaceItems', itemId);
  knownWorkspaceDocKeys.delete(`${uid}:${itemId}`);

  try {
    await deleteDoc(itemRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeLangdockWorkspaceItems(
  uidRaw: string,
  onReceive: (items: SyncedLangdockFirestoreRecord[]) => void,
  pageLimit = WORKSPACE_ITEMS_PAGE_SIZE
): () => void {
  const current = auth.currentUser;
  if (!current || !uidRaw) return () => {};
  const uid = sanitizeSafeId(current.uid);
  if (sanitizeSafeId(uidRaw) !== uid) return () => {};

  const boundedLimit = Math.min(100, Math.max(1, pageLimit));
  const path = `users/${uid}/workspaceItems`;
  const colRef = collection(db, 'users', uid, 'workspaceItems');
  const q = query(
    colRef,
    where('ownerId', '==', uid),
    orderBy('updatedAt', 'desc'),
    orderBy(documentId(), 'desc'),
    limit(boundedLimit)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SyncedLangdockFirestoreRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        knownWorkspaceDocKeys.add(`${uid}:${d.id}`);
        return {
          id: String(data.itemId || d.id),
          itemType: (data.itemType as SyncedLangdockFirestoreRecord['itemType']) || 'assistant',
          title: String(data.title || 'Öğe'),
          category: String(data.category || 'Genel'),
          modelId: String(data.modelId || DEFAULT_WORKING_MODEL_ID),
          content: String(data.content || ''),
          isEnabled: Boolean(data.isEnabled),
          updatedAtMs: readTimestampMillis(data.updatedAt, Date.now()),
        };
      });
      onReceive(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function syncProjectV2ToFirestore(input: {
  id: string;
  name: string;
  description: string;
  category: string;
  systemPrompt: string;
  color: string;
}): Promise<boolean> {
  if (!auth.currentUser || !isCurrentUserEmailVerified()) return false;
  const uid = await ensureParentUserDocReady(auth.currentUser);
  const projectId = sanitizeSafeId(input.id);
  const path = `users/${uid}/projects/${projectId}`;
  const ref = doc(db, 'users', uid, 'projects', projectId);
  const cacheKey = `${uid}:${projectId}`;

  const safeName = safeBoundedStr(input.name, 'Theo Projesi', 120);
  const safeDesc = String(input.description || '').slice(0, 500);
  const safeCategory = safeBoundedStr(input.category, 'Genel', 60);
  const safePrompt = String(input.systemPrompt || '').slice(0, 4000);
  const safeColor = safeBoundedStr(input.color, '#7c3aed', 24);

  try {
    if (knownProjectDocKeys.has(cacheKey)) {
      try {
        await updateDoc(ref, {
          name: safeName,
          description: safeDesc,
          category: safeCategory,
          systemPrompt: safePrompt,
          color: safeColor,
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch {
        knownProjectDocKeys.delete(cacheKey);
      }
    }

    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        projectId,
        ownerId: uid,
        name: safeName,
        description: safeDesc,
        category: safeCategory,
        systemPrompt: safePrompt,
        color: safeColor,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: safeName,
        description: safeDesc,
        category: safeCategory,
        systemPrompt: safePrompt,
        color: safeColor,
        updatedAt: serverTimestamp(),
      });
    }
    knownProjectDocKeys.add(cacheKey);
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserDocumentsPage(
  uidRaw: string,
  cursor?: FirestorePageCursor | null,
  pageLimit = COLLECTIONS_PAGE_SIZE
): Promise<{
  items: Array<Record<string, unknown> & { id: string }>;
  nextCursor: FirestorePageCursor | null;
  hasMore: boolean;
}> {
  const current = auth.currentUser;
  if (!current || !uidRaw) return { items: [], nextCursor: null, hasMore: false };
  const uid = sanitizeSafeId(current.uid);
  if (sanitizeSafeId(uidRaw) !== uid) return { items: [], nextCursor: null, hasMore: false };

  const boundedLimit = Math.min(100, Math.max(1, pageLimit));
  const path = `users/${uid}/documents`;
  try {
    const baseConstraints = [
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      orderBy(documentId(), 'desc'),
    ];
    const q = cursor
      ? query(
          collection(db, 'users', uid, 'documents'),
          ...baseConstraints,
          startAfter(Timestamp.fromMillis(cursor.updatedAtMs), cursor.docId),
          limit(boundedLimit)
        )
      : query(
          collection(db, 'users', uid, 'documents'),
          ...baseConstraints,
          limit(boundedLimit)
        );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const lastDoc = snap.docs[snap.docs.length - 1];
    const hasMore = snap.docs.length >= boundedLimit;
    return {
      items,
      nextCursor:
        lastDoc && hasMore
          ? {
              updatedAtMs: readTimestampMillis(lastDoc.data()?.updatedAt, Date.now()),
              docId: lastDoc.id,
            }
          : null,
      hasMore,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchUserArenaHistoryPage(
  uidRaw: string,
  cursor?: FirestorePageCursor | null,
  pageLimit = COLLECTIONS_PAGE_SIZE
): Promise<{
  items: Array<Record<string, unknown> & { id: string }>;
  nextCursor: FirestorePageCursor | null;
  hasMore: boolean;
}> {
  const current = auth.currentUser;
  if (!current || !uidRaw) return { items: [], nextCursor: null, hasMore: false };
  const uid = sanitizeSafeId(current.uid);
  if (sanitizeSafeId(uidRaw) !== uid) return { items: [], nextCursor: null, hasMore: false };

  const boundedLimit = Math.min(100, Math.max(1, pageLimit));
  const path = `users/${uid}/arenaHistory`;
  try {
    const baseConstraints = [
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      orderBy(documentId(), 'desc'),
    ];
    const q = cursor
      ? query(
          collection(db, 'users', uid, 'arenaHistory'),
          ...baseConstraints,
          startAfter(Timestamp.fromMillis(cursor.updatedAtMs), cursor.docId),
          limit(boundedLimit)
        )
      : query(
          collection(db, 'users', uid, 'arenaHistory'),
          ...baseConstraints,
          limit(boundedLimit)
        );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const lastDoc = snap.docs[snap.docs.length - 1];
    const hasMore = snap.docs.length >= boundedLimit;
    return {
      items,
      nextCursor:
        lastDoc && hasMore
          ? {
              updatedAtMs: readTimestampMillis(lastDoc.data()?.updatedAt, Date.now()),
              docId: lastDoc.id,
            }
          : null,
      hasMore,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function syncArenaHistoryToFirestore(input: {
  id: string;
  prompt: string;
  modelIds: string[];
  winnerModelId?: string;
  summaryText: string;
}): Promise<boolean> {
  if (!auth.currentUser || !isCurrentUserEmailVerified()) return false;
  const uid = await ensureParentUserDocReady(auth.currentUser);
  const arenaId = sanitizeSafeId(input.id);
  const path = `users/${uid}/arenaHistory/${arenaId}`;
  const ref = doc(db, 'users', uid, 'arenaHistory', arenaId);
  const safePrompt = safeBoundedStr(input.prompt, 'Model Arena Prompt', 4000);
  const cleanModelIds = input.modelIds
    .map((m) => String(m || '').slice(0, 128))
    .filter((m) => /^[a-zA-Z0-9._:/-]{1,128}$/.test(m))
    .slice(0, 4);
  if (cleanModelIds.length < 2) return false;
  const safeSummary = String(input.summaryText || '').slice(0, 6000);
  const validWinner =
    input.winnerModelId && /^[a-zA-Z0-9._:/-]{1,128}$/.test(input.winnerModelId)
      ? input.winnerModelId
      : undefined;

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        arenaId,
        ownerId: uid,
        prompt: safePrompt,
        modelIds: cleanModelIds,
        ...(validWinner ? { winnerModelId: validWinner } : {}),
        summaryText: safeSummary,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (validWinner) {
      await updateDoc(ref, {
        winnerModelId: validWinner,
        updatedAt: serverTimestamp(),
      });
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}


