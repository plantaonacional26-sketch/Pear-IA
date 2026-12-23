import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  writeBatch,
  increment,
  type Firestore,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  BOOTSTRAPPED_MASTER_EMAIL,
  DEFAULT_PLATFORM_SETTINGS,
  DEFAULT_PREFERENCES,
  EMPTY_PERMISSIONS,
  FULL_PERMISSIONS,
  type AdminPermissions,
  type AuditLog,
  type ChatMessage,
  type Conversation,
  type KnowledgeDoc,
  type KnowledgeSourceType,
  type PlatformSettings,
  type SourceCitation,
  type UsageMetric,
  type UserPreferences,
  type UserProfile,
  type UserRole,
} from '../types';

const app = initializeApp(firebaseConfig);

function createFirestoreClient(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        ignoreUndefinedProperties: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreClient();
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

export async function testConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    const code = (error as { code?: string })?.code || '';
    const msg = error instanceof Error ? error.message : String(error);
    // Permission denied means the server DID respond (default-deny rule worked).
    if (code === 'permission-denied' || msg.includes('Missing or insufficient permissions')) {
      return true;
    }
    if (msg.includes('the client is offline') || code === 'unavailable') {
      console.warn(
        'Cloud Firestore está temporariamente inacessível. Verifique sua conexão ou se o proxy/firewall permite acesso a firestore.googleapis.com.'
      );
      return false;
    }
    return false;
  }
}

void testConnection();

export function makeSafeId(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`.slice(0, 64);
}

function toMs(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts) {
    return (ts as Timestamp).toMillis();
  }
  return 0;
}

function clampStr(v: string, max: number): string {
  return (v ?? '').trim().slice(0, max);
}

// ---- Authentication ----
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await firebaseSignOut(auth);
}

export async function getIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Usuário não autenticado.');
  return user.getIdToken();
}

// ---- User Profile ----
export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as UserProfile;
      return data;
    }

    const isMasterEmail =
      user.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_MASTER_EMAIL;
    const role: UserRole = isMasterEmail ? 'MASTER' : 'USER';
    const permissions: AdminPermissions = isMasterEmail
      ? { ...FULL_PERMISSIONS }
      : { ...EMPTY_PERMISSIONS };

    const profile: Record<string, unknown> = {
      uid: user.uid,
      email: clampStr(user.email || '', 200),
      displayName: clampStr(user.displayName || user.email?.split('@')[0] || 'Usuário', 120),
      role,
      permissions,
      preferences: { ...DEFAULT_PREFERENCES },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (user.photoURL) {
      profile.photoURL = clampStr(user.photoURL, 500);
    }

    await setDoc(ref, profile);
    return {
      uid: user.uid,
      email: profile.email as string,
      displayName: profile.displayName as string,
      photoURL: profile.photoURL as string | undefined,
      role,
      permissions,
      preferences: { ...DEFAULT_PREFERENCES },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserPreferences(
  uid: string,
  preferences: UserPreferences
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      preferences: {
        memoryEnabled: Boolean(preferences.memoryEnabled),
        voiceAutoSpeak: Boolean(preferences.voiceAutoSpeak),
        preferredTone: clampStr(preferences.preferredTone || 'equilibrado', 40),
        customNotes: clampStr(preferences.customNotes || '', 1500),
      },
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listAllUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateUserRoleAndPermissions(
  targetUid: string,
  role: UserRole,
  permissions: AdminPermissions
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      role,
      permissions: {
        manageKnowledge: Boolean(permissions.manageKnowledge),
        manageUsers: Boolean(permissions.manageUsers),
        configureAI: Boolean(permissions.configureAI),
        viewMetrics: Boolean(permissions.viewMetrics),
        customizeUI: Boolean(permissions.customizeUI),
      },
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---- Conversations & Messages ----
export async function listConversations(uid: string): Promise<Conversation[]> {
  const path = `users/${uid}/conversations`;
  try {
    const q = query(
      collection(db, 'users', uid, 'conversations'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: data.ownerId,
        title: data.title,
        messageCount: data.messageCount ?? 0,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
        updatedAtMs: toMs(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createConversation(uid: string, title: string): Promise<Conversation> {
  const convId = makeSafeId('conv');
  const path = `users/${uid}/conversations/${convId}`;
  const cleanTitle = clampStr(title || 'Nova conversa', 140);
  try {
    await setDoc(doc(db, 'users', uid, 'conversations', convId), {
      ownerId: uid,
      title: cleanTitle,
      messageCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: convId,
      ownerId: uid,
      title: cleanTitle,
      messageCount: 0,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function renameConversation(
  uid: string,
  convId: string,
  title: string
): Promise<void> {
  const path = `users/${uid}/conversations/${convId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'conversations', convId), {
      title: clampStr(title, 140) || 'Conversa',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteConversationWithMessages(
  uid: string,
  convId: string
): Promise<void> {
  const path = `users/${uid}/conversations/${convId}`;
  try {
    const msgsQuery = query(
      collection(db, 'users', uid, 'conversations', convId, 'messages'),
      where('ownerId', '==', uid),
      limit(200)
    );
    const msgsSnap = await getDocs(msgsQuery);
    const batch = writeBatch(db);
    for (const m of msgsSnap.docs) {
      batch.delete(m.ref);
    }
    batch.delete(doc(db, 'users', uid, 'conversations', convId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteAllConversations(uid: string): Promise<void> {
  const convs = await listConversations(uid);
  for (const c of convs) {
    await deleteConversationWithMessages(uid, c.id);
  }
}

export async function listMessages(uid: string, convId: string): Promise<ChatMessage[]> {
  const path = `users/${uid}/conversations/${convId}/messages`;
  try {
    const q = query(
      collection(db, 'users', uid, 'conversations', convId, 'messages'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'asc'),
      limit(120)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: data.ownerId,
        role: data.role,
        content: data.content,
        sources: Array.isArray(data.sources) ? data.sources : [],
        knowledgeRefs: Array.isArray(data.knowledgeRefs) ? data.knowledgeRefs : [],
        createdAt: data.createdAt,
        createdAtMs: toMs(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveMessage(
  uid: string,
  convId: string,
  role: 'user' | 'assistant',
  content: string,
  sources?: SourceCitation[],
  knowledgeRefs?: string[]
): Promise<ChatMessage> {
  const msgId = makeSafeId('msg');
  const path = `users/${uid}/conversations/${convId}/messages/${msgId}`;
  const cleanContent = content.trim().slice(0, 16000);
  const cleanSources = (sources ?? [])
    .filter((s) => s && typeof s.url === 'string' && /^https?:\/\//i.test(s.url))
    .slice(0, 12)
    .map((s) => ({
      url: s.url.slice(0, 500),
      title: (s.title || s.url).slice(0, 160),
    }));
  const cleanKnowledgeRefs = (knowledgeRefs ?? [])
    .filter((r) => typeof r === 'string' && r.trim().length > 0)
    .slice(0, 12)
    .map((r) => r.trim().slice(0, 160));

  try {
    const batch = writeBatch(db);
    const msgRef = doc(db, 'users', uid, 'conversations', convId, 'messages', msgId);
    const payload: Record<string, unknown> = {
      ownerId: uid,
      role,
      content: cleanContent,
      createdAt: serverTimestamp(),
    };
    if (cleanSources.length > 0) payload.sources = cleanSources;
    if (cleanKnowledgeRefs.length > 0) payload.knowledgeRefs = cleanKnowledgeRefs;

    batch.set(msgRef, payload);
    batch.update(doc(db, 'users', uid, 'conversations', convId), {
      messageCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      id: msgId,
      ownerId: uid,
      role,
      content: cleanContent,
      sources: cleanSources,
      knowledgeRefs: cleanKnowledgeRefs,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---- Knowledge Base ----
export async function listKnowledgeDocs(includeInactive = false): Promise<KnowledgeDoc[]> {
  const path = 'knowledge';
  try {
    const q = includeInactive
      ? query(collection(db, path), orderBy('updatedAt', 'desc'), limit(150))
      : query(collection(db, path), where('active', '==', true), limit(150));
    const snap = await getDocs(q);
    const docs = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: data.title,
        category: data.category,
        content: data.content,
        tags: Array.isArray(data.tags) ? data.tags : [],
        sourceType: (data.sourceType as KnowledgeSourceType) || 'note',
        fileName: data.fileName,
        active: Boolean(data.active),
        createdBy: data.createdBy,
        updatedBy: data.updatedBy,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
        updatedAtMs: toMs(data.updatedAt),
      };
    });
    return docs.sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createKnowledgeDoc(
  uid: string,
  input: {
    title: string;
    category: string;
    content: string;
    tags: string[];
    sourceType: KnowledgeSourceType;
    fileName?: string;
    active: boolean;
  }
): Promise<KnowledgeDoc> {
  const docId = makeSafeId('kb');
  const path = `knowledge/${docId}`;
  const cleanTags = input.tags
    .map((t) => t.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 10);
  const payload: Record<string, unknown> = {
    title: clampStr(input.title, 180),
    category: clampStr(input.category || 'Geral', 80),
    content: clampStr(input.content, 24000),
    tags: cleanTags,
    sourceType: input.sourceType,
    active: Boolean(input.active),
    createdBy: uid,
    updatedBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.fileName?.trim()) {
    payload.fileName = clampStr(input.fileName, 180);
  }
  try {
    await setDoc(doc(db, 'knowledge', docId), payload);
    return {
      id: docId,
      title: payload.title as string,
      category: payload.category as string,
      content: payload.content as string,
      tags: cleanTags,
      sourceType: input.sourceType,
      fileName: payload.fileName as string | undefined,
      active: Boolean(input.active),
      createdBy: uid,
      updatedBy: uid,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateKnowledgeDoc(
  docId: string,
  uid: string,
  input: {
    title: string;
    category: string;
    content: string;
    tags: string[];
    sourceType: KnowledgeSourceType;
    fileName?: string;
    active: boolean;
  }
): Promise<void> {
  const path = `knowledge/${docId}`;
  const cleanTags = input.tags
    .map((t) => t.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 10);
  const payload: Record<string, unknown> = {
    title: clampStr(input.title, 180),
    category: clampStr(input.category || 'Geral', 80),
    content: clampStr(input.content, 24000),
    tags: cleanTags,
    sourceType: input.sourceType,
    active: Boolean(input.active),
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };
  if (input.fileName?.trim()) {
    payload.fileName = clampStr(input.fileName, 180);
  }
  try {
    await updateDoc(doc(db, 'knowledge', docId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteKnowledgeDoc(docId: string): Promise<void> {
  const path = `knowledge/${docId}`;
  try {
    await deleteDoc(doc(db, 'knowledge', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---- Platform Settings ----
export async function getPlatformSettings(): Promise<PlatformSettings> {
  const path = 'settings/platform';
  try {
    const snap = await getDoc(doc(db, 'settings', 'platform'));
    if (!snap.exists()) return { ...DEFAULT_PLATFORM_SETTINGS };
    const data = snap.data() as Partial<PlatformSettings>;
    return {
      ...DEFAULT_PLATFORM_SETTINGS,
      ...data,
      features: {
        ...DEFAULT_PLATFORM_SETTINGS.features,
        ...(data.features || {}),
      },
      theme: {
        ...DEFAULT_PLATFORM_SETTINGS.theme,
        ...(data.theme || {}),
      },
      quickPrompts: Array.isArray(data.quickPrompts)
        ? data.quickPrompts.slice(0, 6)
        : DEFAULT_PLATFORM_SETTINGS.quickPrompts,
    };
  } catch (error) {
    console.warn('Using default platform settings:', error);
    return { ...DEFAULT_PLATFORM_SETTINGS };
  }
}

export async function savePlatformSettings(
  uid: string,
  settings: PlatformSettings,
  scope: 'all' | 'ai' | 'ui' = 'all'
): Promise<void> {
  const path = 'settings/platform';
  const ref = doc(db, 'settings', 'platform');
  try {
    const snap = await getDoc(ref);
    const fullPayload = {
      aiName: clampStr(settings.aiName || 'PEAR AI', 60),
      tagline: clampStr(settings.tagline || 'PEAR BRASIL', 120),
      welcomeTitle: clampStr(settings.welcomeTitle || 'Como posso ajudar você hoje?', 140),
      welcomeMessage: clampStr(settings.welcomeMessage || '', 500),
      systemInstruction: clampStr(settings.systemInstruction || '', 6000),
      personalityPreset: settings.personalityPreset,
      thinkingLevel: settings.thinkingLevel,
      quickPrompts: settings.quickPrompts
        .map((q) => q.trim().slice(0, 120))
        .filter(Boolean)
        .slice(0, 6),
      features: {
        webSearchEnabled: Boolean(settings.features.webSearchEnabled),
        voiceEnabled: Boolean(settings.features.voiceEnabled),
        memoryEnabled: Boolean(settings.features.memoryEnabled),
        knowledgeBaseEnabled: Boolean(settings.features.knowledgeBaseEnabled),
        fileUploadEnabled: Boolean(settings.features.fileUploadEnabled),
      },
      theme: {
        primaryColor: clampStr(settings.theme.primaryColor || '#10b981', 20),
        backgroundColor: clampStr(settings.theme.backgroundColor || '#030504', 20),
        surfaceColor: clampStr(settings.theme.surfaceColor || '#0a0f0d', 20),
        logoUrl: clampStr(settings.theme.logoUrl || '', 500),
        sphereStyle: settings.theme.sphereStyle,
        sphereScale: Math.min(1.4, Math.max(0.6, Number(settings.theme.sphereScale) || 1)),
        animationSpeed: Math.min(2.5, Math.max(0.2, Number(settings.theme.animationSpeed) || 1)),
        animationsEnabled: Boolean(settings.theme.animationsEnabled),
        chatBubbleStyle: settings.theme.chatBubbleStyle,
        showSphereInChat: Boolean(settings.theme.showSphereInChat),
        compactMode: Boolean(settings.theme.compactMode),
      },
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    };

    if (!snap.exists()) {
      await setDoc(ref, fullPayload);
      return;
    }

    if (scope === 'ai') {
      await updateDoc(ref, {
        systemInstruction: fullPayload.systemInstruction,
        personalityPreset: fullPayload.personalityPreset,
        thinkingLevel: fullPayload.thinkingLevel,
        quickPrompts: fullPayload.quickPrompts,
        features: fullPayload.features,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    } else if (scope === 'ui') {
      await updateDoc(ref, {
        aiName: fullPayload.aiName,
        tagline: fullPayload.tagline,
        welcomeTitle: fullPayload.welcomeTitle,
        welcomeMessage: fullPayload.welcomeMessage,
        theme: fullPayload.theme,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, fullPayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---- Metrics ----
export async function logUsageMetric(input: {
  uid: string;
  usedWebSearch: boolean;
  usedVoice: boolean;
  usedKnowledge: boolean;
  promptChars: number;
  responseChars: number;
}): Promise<void> {
  const metricId = makeSafeId('met');
  const path = `usageMetrics/${metricId}`;
  const now = new Date();
  const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  try {
    await setDoc(doc(db, 'usageMetrics', metricId), {
      userId: input.uid,
      dateKey,
      usedWebSearch: Boolean(input.usedWebSearch),
      usedVoice: Boolean(input.usedVoice),
      usedKnowledge: Boolean(input.usedKnowledge),
      promptChars: Math.max(0, Math.min(500000, Math.round(input.promptChars))),
      responseChars: Math.max(0, Math.min(500000, Math.round(input.responseChars))),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Could not record usage metric:', error);
  }
}

export async function listUsageMetrics(): Promise<UsageMetric[]> {
  const path = 'usageMetrics';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(300));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<UsageMetric, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ---- Audit Logs ----
export async function writeAuditLog(actor: UserProfile, entry: {
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
}): Promise<void> {
  if (actor.role !== 'MASTER' && actor.role !== 'ADMIN') return;
  const logId = makeSafeId('aud');
  const path = `auditLogs/${logId}`;
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      actorUid: actor.uid,
      actorEmail: clampStr(actor.email, 200),
      actorRole: actor.role,
      action: clampStr(entry.action, 80),
      targetType: clampStr(entry.targetType, 60),
      targetId: clampStr(entry.targetId, 128),
      summary: clampStr(entry.summary, 500),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Could not write audit log:', error);
  }
}

export async function listAuditLogs(): Promise<AuditLog[]> {
  const path = 'auditLogs';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        actorUid: data.actorUid,
        actorEmail: data.actorEmail,
        actorRole: data.actorRole,
        action: data.action,
        targetType: data.targetType,
        targetId: data.targetId,
        summary: data.summary,
        createdAt: data.createdAt,
        createdAtMs: toMs(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
