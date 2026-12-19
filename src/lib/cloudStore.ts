import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  AppSettings,
  BillingCycle,
  BillingInvoice,
  ChatMessage,
  ChatThread,
  EffortLevel,
  PlanId,
  ReasoningMode,
  UserProfile,
  WebSearchInfo,
  WrapPersona,
} from '../types';
import { DEFAULT_SETTINGS } from '../utils/wraps';
import { getCheckoutTotalCents, getPlanById } from '../utils/billing';
import { db, handleFirestoreError, OperationType } from './firebase';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

export async function ensureUserAccount(user: User): Promise<{
  profile: UserProfile;
  settings: AppSettings;
}> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      const profile: UserProfile = {
        uid: user.uid,
        email: String(data.email ?? user.email ?? ''),
        displayName: String(data.displayName ?? user.displayName ?? 'Vesper User'),
        ...(data.photoURL ? { photoURL: String(data.photoURL) } : {}),
        planId: (data.planId as PlanId) ?? 'starter',
        billingCycle: (data.billingCycle as BillingCycle) ?? 'monthly',
        subscriptionStatus: data.subscriptionStatus ?? 'active',
        messagesUsed: Number(data.messagesUsed ?? 0),
        messageQuota: Number(data.messageQuota ?? 50),
      };
      const settings: AppSettings = {
        theme: data.theme === 'dark' ? 'dark' : 'light',
        defaultMode: (data.defaultMode as ReasoningMode) ?? 'balanced',
        ...(data.effortLevel ? { effortLevel: data.effortLevel as EffortLevel } : {}),
        streamResponses: Boolean(data.streamResponses ?? true),
        enterToSend: Boolean(data.enterToSend ?? true),
        compactDensity: Boolean(data.compactDensity ?? false),
      };
      return { profile, settings };
    }

    const displayName = (user.displayName || user.email?.split('@')[0] || 'Vesper User').slice(0, 120);
    const email = (user.email || `${user.uid}@vesper.app`).slice(0, 256);

    const payload = {
      uid: user.uid,
      email,
      displayName,
      ...(user.photoURL ? { photoURL: user.photoURL.slice(0, 500) } : {}),
      planId: 'starter' as PlanId,
      billingCycle: 'monthly' as BillingCycle,
      subscriptionStatus: 'active' as const,
      messagesUsed: 0,
      messageQuota: 50,
      theme: DEFAULT_SETTINGS.theme,
      defaultMode: DEFAULT_SETTINGS.defaultMode,
      effortLevel: DEFAULT_SETTINGS.effortLevel,
      streamResponses: DEFAULT_SETTINGS.streamResponses,
      enterToSend: DEFAULT_SETTINGS.enterToSend,
      compactDensity: DEFAULT_SETTINGS.compactDensity,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, payload);

    return {
      profile: {
        uid: user.uid,
        email,
        displayName,
        ...(user.photoURL ? { photoURL: user.photoURL } : {}),
        planId: 'starter',
        billingCycle: 'monthly',
        subscriptionStatus: 'active',
        messagesUsed: 0,
        messageQuota: 50,
      },
      settings: DEFAULT_SETTINGS,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserAccount(
  uid: string,
  onData: (data: { profile: UserProfile; settings: AppSettings }) => void,
  onError?: (err: unknown) => void,
): () => void {
  const ref = doc(db, 'users', uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      onData({
        profile: {
          uid,
          email: String(data.email ?? ''),
          displayName: String(data.displayName ?? 'Vesper User'),
          ...(data.photoURL ? { photoURL: String(data.photoURL) } : {}),
          planId: (data.planId as PlanId) ?? 'starter',
          billingCycle: (data.billingCycle as BillingCycle) ?? 'monthly',
          subscriptionStatus: data.subscriptionStatus ?? 'active',
          messagesUsed: Number(data.messagesUsed ?? 0),
          messageQuota: Number(data.messageQuota ?? 50),
        },
        settings: {
          theme: data.theme === 'dark' ? 'dark' : 'light',
          defaultMode: (data.defaultMode as ReasoningMode) ?? 'balanced',
          ...(data.effortLevel ? { effortLevel: data.effortLevel as EffortLevel } : {}),
          streamResponses: Boolean(data.streamResponses ?? true),
          enterToSend: Boolean(data.enterToSend ?? true),
          compactDensity: Boolean(data.compactDensity ?? false),
        },
      });
    },
    (err) => {
      onError?.(err);
    },
  );
}

export function subscribeUserThreads(
  uid: string,
  onData: (threads: ChatThread[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const q = query(
    collection(db, 'users', uid, 'threads'),
    where('ownerId', '==', uid),
    orderBy('updatedAt', 'desc'),
    limit(40),
  );
  return onSnapshot(
    q,
    (snap) => {
      const mapped = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          title: String(data.title ?? 'New Conversation'),
          wrapId: String(data.wrapId ?? 'wrap-general'),
          mode: (data.mode as ReasoningMode) ?? 'balanced',
          pinned: Boolean(data.pinned),
          messages: [],
          messagesLoaded: false,
          messageCount: typeof data.messageCount === 'number' ? data.messageCount : 0,
          createdAt: toMillis(data.createdAt),
          updatedAt: toMillis(data.updatedAt),
        } satisfies ChatThread;
      });
      onData(mapped);
    },
    (err) => {
      onError?.(err);
    },
  );
}

export function subscribeThreadMessages(
  uid: string,
  threadId: string,
  onData: (messages: ChatMessage[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const q = query(
    collection(db, 'users', uid, 'threads', threadId, 'messages'),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'asc'),
    limit(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      const mapped = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          role: data.role === 'assistant' ? 'assistant' : 'user',
          text: String(data.text ?? ''),
          mode: data.mode as ReasoningMode | undefined,
          thoughts: data.thoughts ? String(data.thoughts) : undefined,
          thinkingMs: typeof data.thinkingMs === 'number' ? data.thinkingMs : undefined,
          webSearch: (data.webSearch as WebSearchInfo | undefined) ?? undefined,
          model: data.model ? String(data.model) : undefined,
          latencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : undefined,
          createdAt: toMillis(data.createdAt),
        } satisfies ChatMessage;
      });
      onData(mapped);
    },
    (err) => {
      onError?.(err);
    },
  );
}

export function subscribeUserWraps(
  uid: string,
  onData: (wraps: WrapPersona[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const q = query(
    collection(db, 'users', uid, 'wraps'),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(30),
  );
  return onSnapshot(
    q,
    (snap) => {
      const mapped = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          name: String(data.name ?? 'Custom Wrap'),
          subtitle: String(data.subtitle ?? ''),
          category: (data.category as WrapPersona['category']) ?? 'Custom',
          defaultMode: (data.defaultMode as ReasoningMode) ?? 'balanced',
          iconName: (data.iconName as WrapPersona['iconName']) ?? 'sparkles',
          systemInstruction: String(data.systemInstruction ?? ''),
          starterPrompts: [
            `Help me with ${String(data.name ?? 'this wrap').toLowerCase()}`,
            'Review my draft and tighten the key points',
          ],
          isCustom: true,
          pinned: Boolean(data.pinned),
        } satisfies WrapPersona;
      });
      onData(mapped);
    },
    (err) => {
      onError?.(err);
    },
  );
}

export async function updateCloudSettings(
  uid: string,
  settings: AppSettings,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      theme: settings.theme,
      defaultMode: settings.defaultMode,
      ...(settings.effortLevel ? { effortLevel: settings.effortLevel } : {}),
      streamResponses: settings.streamResponses,
      enterToSend: settings.enterToSend,
      compactDensity: settings.compactDensity,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchUserThreads(uid: string): Promise<ChatThread[]> {
  const path = `users/${uid}/threads`;
  try {
    const q = query(
      collection(db, 'users', uid, 'threads'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(40),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        title: String(data.title ?? 'New Conversation'),
        wrapId: String(data.wrapId ?? 'wrap-general'),
        mode: (data.mode as ReasoningMode) ?? 'balanced',
        pinned: Boolean(data.pinned),
        messages: [],
        messagesLoaded: false,
        messageCount: typeof data.messageCount === 'number' ? data.messageCount : 0,
        createdAt: toMillis(data.createdAt),
        updatedAt: toMillis(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchThreadMessages(
  uid: string,
  threadId: string,
): Promise<ChatMessage[]> {
  const path = `users/${uid}/threads/${threadId}/messages`;
  try {
    const q = query(
      collection(db, 'users', uid, 'threads', threadId, 'messages'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'asc'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        role: data.role === 'assistant' ? 'assistant' : 'user',
        text: String(data.text ?? ''),
        mode: data.mode as ReasoningMode | undefined,
        thoughts: data.thoughts ? String(data.thoughts) : undefined,
        thinkingMs: typeof data.thinkingMs === 'number' ? data.thinkingMs : undefined,
        webSearch: (data.webSearch as WebSearchInfo | undefined) ?? undefined,
        model: data.model ? String(data.model) : undefined,
        latencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : undefined,
        createdAt: toMillis(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCloudThread(
  uid: string,
  thread: ChatThread,
): Promise<void> {
  const path = `users/${uid}/threads/${thread.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'threads', thread.id), {
      id: thread.id,
      ownerId: uid,
      title: thread.title.slice(0, 160),
      wrapId: thread.wrapId,
      mode: thread.mode,
      pinned: Boolean(thread.pinned),
      messageCount: thread.messages.length,
      lastMessagePreview: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudThreadMeta(
  uid: string,
  thread: ChatThread,
): Promise<void> {
  const path = `users/${uid}/threads/${thread.id}`;
  try {
    const lastText = thread.messages[thread.messages.length - 1]?.text ?? '';
    await updateDoc(doc(db, 'users', uid, 'threads', thread.id), {
      title: thread.title.slice(0, 160),
      wrapId: thread.wrapId,
      mode: thread.mode,
      pinned: Boolean(thread.pinned),
      messageCount: thread.messages.length,
      lastMessagePreview: lastText.slice(0, 240),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudThread(uid: string, threadId: string): Promise<void> {
  const path = `users/${uid}/threads/${threadId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'threads', threadId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function persistCloudExchange(params: {
  uid: string;
  thread: ChatThread;
  userMsg?: ChatMessage;
  assistantMsg: ChatMessage;
  nextMessagesUsed: number;
  ensureThreadCreated?: boolean;
}): Promise<void> {
  const { uid, thread, userMsg, assistantMsg, nextMessagesUsed, ensureThreadCreated } = params;
  const path = `users/${uid}/threads/${thread.id}/messages`;

  try {
    const threadRef = doc(db, 'users', uid, 'threads', thread.id);

    // Ensure parent thread document exists on the server BEFORE writing messages
    // so Firestore security rules' `exists(.../threads/$(threadId))` check passes.
    if (ensureThreadCreated) {
      const existingSnap = await getDoc(threadRef);
      if (existingSnap.exists()) {
        await updateDoc(threadRef, {
          title: thread.title.slice(0, 160),
          wrapId: thread.wrapId,
          mode: thread.mode,
          pinned: Boolean(thread.pinned),
          messageCount: thread.messages.length,
          lastMessagePreview: assistantMsg.text.slice(0, 240),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(threadRef, {
          id: thread.id,
          ownerId: uid,
          title: thread.title.slice(0, 160),
          wrapId: thread.wrapId,
          mode: thread.mode,
          pinned: Boolean(thread.pinned),
          messageCount: thread.messages.length,
          lastMessagePreview: assistantMsg.text.slice(0, 240),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    const batch = writeBatch(db);
    if (!ensureThreadCreated) {
      batch.update(threadRef, {
        title: thread.title.slice(0, 160),
        wrapId: thread.wrapId,
        mode: thread.mode,
        pinned: Boolean(thread.pinned),
        messageCount: thread.messages.length,
        lastMessagePreview: assistantMsg.text.slice(0, 240),
        updatedAt: serverTimestamp(),
      });
    }

    if (userMsg) {
      batch.set(doc(db, 'users', uid, 'threads', thread.id, 'messages', userMsg.id), {
        id: userMsg.id,
        ownerId: uid,
        role: 'user',
        text: userMsg.text.slice(0, 40000),
        createdAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'users', uid, 'threads', thread.id, 'messages', assistantMsg.id), {
      id: assistantMsg.id,
      ownerId: uid,
      role: 'assistant',
      text: assistantMsg.text.slice(0, 40000),
      ...(assistantMsg.mode ? { mode: assistantMsg.mode } : {}),
      ...(assistantMsg.thoughts ? { thoughts: assistantMsg.thoughts.slice(0, 20000) } : {}),
      ...(typeof assistantMsg.thinkingMs === 'number'
        ? { thinkingMs: Math.round(assistantMsg.thinkingMs) }
        : {}),
      ...(assistantMsg.webSearch ? { webSearch: assistantMsg.webSearch } : {}),
      ...(assistantMsg.model ? { model: assistantMsg.model.slice(0, 80) } : {}),
      ...(typeof assistantMsg.latencyMs === 'number'
        ? { latencyMs: Math.round(assistantMsg.latencyMs) }
        : {}),
      createdAt: serverTimestamp(),
    });

    batch.update(doc(db, 'users', uid), {
      messagesUsed: nextMessagesUsed,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserWraps(uid: string): Promise<WrapPersona[]> {
  const path = `users/${uid}/wraps`;
  try {
    const q = query(
      collection(db, 'users', uid, 'wraps'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        name: String(data.name ?? 'Custom Wrap'),
        subtitle: String(data.subtitle ?? ''),
        category: (data.category as WrapPersona['category']) ?? 'Custom',
        defaultMode: (data.defaultMode as ReasoningMode) ?? 'balanced',
        iconName: (data.iconName as WrapPersona['iconName']) ?? 'sparkles',
        systemInstruction: String(data.systemInstruction ?? ''),
        starterPrompts: [
          `Help me with ${String(data.name ?? 'this wrap').toLowerCase()}`,
          'Review my draft and tighten the key points',
        ],
        isCustom: true,
        pinned: Boolean(data.pinned),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCloudWrap(uid: string, wrap: WrapPersona): Promise<void> {
  const path = `users/${uid}/wraps/${wrap.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'wraps', wrap.id), {
      id: wrap.id,
      ownerId: uid,
      name: wrap.name.slice(0, 80),
      subtitle: wrap.subtitle.slice(0, 160),
      category: wrap.category,
      defaultMode: wrap.defaultMode,
      iconName: wrap.iconName,
      systemInstruction: wrap.systemInstruction.slice(0, 4000),
      pinned: Boolean(wrap.pinned),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudWrap(uid: string, wrap: WrapPersona): Promise<void> {
  const path = `users/${uid}/wraps/${wrap.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'wraps', wrap.id), {
      name: wrap.name.slice(0, 80),
      subtitle: wrap.subtitle.slice(0, 160),
      category: wrap.category,
      defaultMode: wrap.defaultMode,
      iconName: wrap.iconName,
      systemInstruction: wrap.systemInstruction.slice(0, 4000),
      pinned: Boolean(wrap.pinned),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudWrap(uid: string, wrapId: string): Promise<void> {
  const path = `users/${uid}/wraps/${wrapId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'wraps', wrapId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchUserInvoices(uid: string): Promise<BillingInvoice[]> {
  const path = `users/${uid}/invoices`;
  try {
    const q = query(
      collection(db, 'users', uid, 'invoices'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        planId: (data.planId as PlanId) ?? 'starter',
        billingCycle: (data.billingCycle as BillingCycle) ?? 'monthly',
        amountCents: Number(data.amountCents ?? 0),
        currency: String(data.currency ?? 'USD'),
        status: data.status === 'void' ? 'void' : 'paid',
        description: String(data.description ?? 'Plan update'),
        createdAt: toMillis(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateCloudPlanWithInvoice(params: {
  uid: string;
  planId: PlanId;
  billingCycle: BillingCycle;
}): Promise<{ newQuota: number; invoice: BillingInvoice }> {
  const { uid, planId, billingCycle } = params;
  const plan = getPlanById(planId);
  const amountCents = getCheckoutTotalCents(planId, billingCycle);
  const invoiceId = `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const description = `Vesper ${plan.name} (${billingCycle === 'annual' ? 'Annual' : 'Monthly'})`;

  const path = `users/${uid}/invoices/${invoiceId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid), {
      planId,
      billingCycle,
      subscriptionStatus: 'active',
      messageQuota: plan.messageQuota,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'users', uid, 'invoices', invoiceId), {
      id: invoiceId,
      ownerId: uid,
      planId,
      billingCycle,
      amountCents,
      currency: 'USD',
      status: 'paid',
      description,
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    return {
      newQuota: plan.messageQuota,
      invoice: {
        id: invoiceId,
        planId,
        billingCycle,
        amountCents,
        currency: 'USD',
        status: 'paid',
        description,
        createdAt: Date.now(),
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
