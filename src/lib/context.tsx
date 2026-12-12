import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  emptyProgress,
  normalizeProgress,
  readProgress,
  STORAGE_KEY,
  recordQuiz,
} from "./progress";
import type { ProfileProgress } from "../content/types";
import { isDarkTheme, normalizeThemeIds } from "../content/themes";
import { isPremiumPlan, isVipPlan } from "../content/premium";
import { clearCachedLibrary } from "../content/cache";
import {
  api,
  ApiError,
  type AccountSession,
  type ChildProfile,
  type ProgressEvent,
  type RegisterInput,
  type ServerProgress,
} from "./api";
import {
  applyPending,
  eventId,
  outboxKey,
  progressEvents,
  quizScore,
  readOutbox,
  saveOutbox,
} from "./outbox";
import {
  createLocalChildProfile,
  deleteLocalProfile,
  getActiveLocalProfile,
  getLocalProfiles,
  saveLocalProfiles,
  setActiveLocalProfileId,
  updateActiveProfileProgress,
  type LocalChildProfile,
  type StorybookAvatarId,
} from "./localProfiles";
import { executeBackgroundAutoMerge } from "./autoMerge";
import { setParentSessionUnlocked } from "../features/parent/ParentalGateModal";

export type SyncState =
  | "local"
  | "loading"
  | "saving"
  | "saved"
  | "offline"
  | "error";

interface State extends AccountSession {
  progress: ProfileProgress;
  remote: ProfileProgress;
  revision: number;
  accountLoading: boolean;
  profileError: string;
  sessionError: string;
  sync: SyncState;
  syncError: string;
  storageError: boolean;
  toastMessage: string | null;
}

interface ProgressContext extends State {
  premium: boolean;
  vip: boolean;
  ownedStories: string[];
  ownedThemes: string[];
  update: (change: (p: ProfileProgress) => ProfileProgress) => void;
  answerQuiz: (id: string, answers: number[]) => void;
  login: (
    identifier: string,
    password: string,
    remember?: boolean,
  ) => Promise<void>;
  googleLogin: (credential: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  changePassword: (password: string) => Promise<void>;
  resetPassword: (token: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  createChild: (name: string, avatar: ChildProfile["avatar"]) => Promise<void>;
  updateChild: (
    id: string,
    updates: { name?: string; avatar?: StorybookAvatarId },
  ) => Promise<void>;
  deleteChild: (id: string) => Promise<void>;
  selectChild: (id: string) => Promise<void>;
  retrySync: () => void;
  clearToast: () => void;
  setToast: (msg: string | null) => void;
}

const Context = createContext<ProgressContext | null>(null);

const anonymous: AccountSession = {
  user: null,
  children: [],
  selectedChildId: null,
  parent: null,
  subscription: null,
  entitlements: { stories: [], themes: [] },
};

function initialGuestProgress(): ProfileProgress {
  const localActive = getActiveLocalProfile();
  if (localActive) return localActive.progress;
  try {
    return readProgress(localStorage.getItem(STORAGE_KEY));
  } catch {
    return emptyProgress();
  }
}

function localToChildProfiles(locals: LocalChildProfile[]): ChildProfile[] {
  return locals.map((p) => ({
    id: p.id,
    name: p.name,
    avatar: p.avatarId,
    createdAt: p.createdAt,
  }));
}

export function ProgressProvider({ children }: { children: ReactNode }) {
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const initialLocalProfiles = getLocalProfiles();
  const initialActive = getActiveLocalProfile();

  const initial: State = {
    ...anonymous,
    children: localToChildProfiles(initialLocalProfiles),
    selectedChildId: initialActive?.id ?? null,
    progress: initialGuestProgress(),
    remote: emptyProgress(),
    revision: 0,
    accountLoading: true,
    profileError: "",
    sessionError: "",
    sync: "local",
    syncError: "",
    storageError: false,
    toastMessage: null,
  };

  const live = useRef(initial);
  const [state, setState] = useState(initial);
  const generation = useRef(0);
  const flushing = useRef(false);
  const singleStep = useRef(false);
  const flushRef = useRef<() => Promise<void>>(async () => {});
  const volatile = useRef(new Map<string, ProgressEvent[]>());

  const publish = useCallback((next: State) => {
    live.current = next;
    setState(next);
  }, []);

  const pending = useCallback(
    (key: string) => [
      ...new Map(
        [...(volatile.current.get(key) ?? []), ...readOutbox(key)].map(
          (event) => [event.id, event],
        ),
      ).values(),
    ],
    [],
  );

  const persist = useCallback((key: string, events: ProgressEvent[]) => {
    volatile.current.set(key, events);
    try {
      saveOutbox(key, events);
      return false;
    } catch {
      return true;
    }
  }, []);

  const actorKey = (value: State) =>
    value.user && value.selectedChildId
      ? outboxKey(value.user.id, value.selectedChildId)
      : null;

  const expire = useCallback(() => {
    generation.current++;
    const locals = getLocalProfiles();
    const active = getActiveLocalProfile();
    publish({
      ...live.current,
      ...anonymous,
      children: localToChildProfiles(locals),
      selectedChildId: active?.id ?? null,
      progress: active?.progress ?? emptyProgress(),
      remote: emptyProgress(),
      revision: 0,
      accountLoading: false,
      profileError: "",
      sessionError: "",
      sync: "local",
      syncError: "Sessiya tugadi. Akkauntga qayta kiring.",
      toastMessage: null,
    });
  }, [publish]);

  const refresh = useCallback(async () => {
    const value = live.current,
      key = actorKey(value),
      stamp = generation.current;
    if (!key || !value.selectedChildId || value.accountLoading) return;
    try {
      const result = await api.progress(value.selectedChildId);
      if (stamp !== generation.current) return;
      const current = live.current;
      if (result.revision < current.revision) return;
      const queue = pending(key);
      const server = normalizeProgress(result.progress);
      publish({
        ...current,
        remote: server,
        revision: result.revision,
        progress: applyPending(server, queue),
        profileError: "",
        sessionError: "",
        sync: queue.length ? "saving" : "saved",
        syncError: "",
      });
    } catch (error) {
      if (stamp !== generation.current) return;
      if (error instanceof ApiError && error.status === 401) expire();
      else
        publish({
          ...live.current,
          sync: "offline",
          syncError: "Serverga ulanilmadi. Qayta urinib ko‘ring.",
        });
    }
  }, [pending, publish, expire]);

  const flush = useCallback(async () => {
    if (flushing.current) return;
    const value = live.current,
      key = actorKey(value),
      stamp = generation.current;
    if (
      !key ||
      !value.selectedChildId ||
      value.accountLoading ||
      value.profileError
    )
      return;
    const batch = pending(key).slice(0, singleStep.current ? 1 : 50);
    if (!batch.length) {
      singleStep.current = false;
      return;
    }
    flushing.current = true;
    let shouldContinue = false;
    try {
      const result = await api.events(value.selectedChildId, batch);
      singleStep.current = false;
      const ids = new Set(batch.map((event) => event.id));
      const remaining = pending(key).filter((event) => !ids.has(event.id));
      const storageError = persist(key, remaining);
      shouldContinue = remaining.length > 0;
      if (stamp === generation.current) {
        const current = live.current;
        const newer = result.revision >= current.revision;
        const remote = newer
          ? normalizeProgress(result.progress)
          : current.remote;
        publish({
          ...current,
          remote,
          revision: Math.max(result.revision, current.revision),
          progress: applyPending(remote, remaining),
          sync: remaining.length ? "saving" : "saved",
          syncError: "",
          storageError,
        });
      }
    } catch (error) {
      if (stamp === generation.current) {
        if (error instanceof ApiError && error.status === 401) {
          singleStep.current = false;
          expire();
        } else if (
          error instanceof ApiError &&
          (error.status === 400 || error.status === 402 || error.status === 409)
        ) {
          if (batch.length > 1) {
            singleStep.current = true;
            shouldContinue = true;
          } else {
            singleStep.current = false;
            const badId = batch[0].id;
            const remaining = pending(key).filter((event) => event.id !== badId);
            const storageError = persist(key, remaining);
            const current = live.current;
            shouldContinue = remaining.length > 0;
            publish({
              ...current,
              progress: applyPending(current.remote, remaining),
              sync: remaining.length ? "saving" : "error",
              syncError: error.message,
              storageError,
            });
          }
        } else {
          publish({
            ...live.current,
            sync:
              error instanceof ApiError && error.status > 0
                ? "error"
                : "offline",
            syncError:
              error instanceof Error ? error.message : "Natijalar saqlanmadi.",
          });
        }
      }
    } finally {
      flushing.current = false;
      if (shouldContinue || stamp !== generation.current)
        queueMicrotask(() => void flushRef.current());
    }
  }, [pending, persist, publish, expire]);

  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  const hydrate = useCallback(
    async (view: AccountSession) => {
      const stamp = ++generation.current;
      if (!view.user) {
        const locals = getLocalProfiles();
        const active = getActiveLocalProfile();
        publish({
          ...live.current,
          ...anonymous,
          children: localToChildProfiles(locals),
          selectedChildId: active?.id ?? null,
          progress: active?.progress ?? emptyProgress(),
          remote: emptyProgress(),
          revision: 0,
          accountLoading: false,
          profileError: "",
          sessionError: "",
          sync: "local",
          syncError: "",
        });
        return;
      }

      // Execute background auto-merge if there are unsynced local profiles
      try {
        const mergeResult = await executeBackgroundAutoMerge(view, api);
        if (stamp !== generation.current) return;
        if (mergeResult.mergedProfilesCount > 0) {
          view = await api.session();
          if (stamp !== generation.current) return;
          if (mergeResult.toastMessage) {
            setToastMessage(mergeResult.toastMessage);
          }
        } else if (mergeResult.toastMessage) {
          setToastMessage(mergeResult.toastMessage);
        }
      } catch {
        if (stamp !== generation.current) return;
        // Continue even if auto-merge hits a temporary error
      }

      publish({
        ...live.current,
        ...view,
        progress: emptyProgress(),
        remote: emptyProgress(),
        revision: 0,
        accountLoading: !!view.selectedChildId,
        profileError: "",
        sessionError: "",
        sync: "loading",
        syncError: "",
      });

      if (!view.user || !view.selectedChildId) {
        publish({ ...live.current, accountLoading: false });
        return;
      }
      const user = view.user;
      const childId = view.selectedChildId;

      try {
        const result: ServerProgress = await api.progress(childId);
        if (stamp !== generation.current) return;
        const key = outboxKey(user.id, childId),
          queue = pending(key),
          server = normalizeProgress(result.progress);
        publish({
          ...live.current,
          remote: server,
          revision: result.revision,
          progress: applyPending(server, queue),
          accountLoading: false,
          sync: queue.length ? "saving" : "saved",
        });
        queueMicrotask(() => void flushRef.current());
      } catch (error) {
        if (stamp !== generation.current) return;
        if (error instanceof ApiError && error.status === 401) expire();
        else
          publish({
            ...live.current,
            accountLoading: false,
            profileError:
              "Profil yuklanmadi. Internetni tekshirib, qayta urinib ko‘ring.",
            sync: "error",
          });
      }
    },
    [pending, publish, expire],
  );

  const sessionPending = useRef(false);
  const loadSession = useCallback(async () => {
    if (sessionPending.current) return;
    sessionPending.current = true;
    const stamp = generation.current;
    publish({ ...live.current, accountLoading: true, sessionError: "" });
    try {
      const view = await api.session();
      if (stamp === generation.current) await hydrate(view);
    } catch {
      if (stamp === generation.current)
        publish({
          ...live.current,
          accountLoading: false,
          sessionError:
            "Akkaunt holatini tekshirib bo‘lmadi. Internet yoki server ulanishini tekshirib, qayta urinib ko‘ring.",
        });
    } finally {
      sessionPending.current = false;
    }
  }, [hydrate, publish]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  useEffect(() => {
    document.documentElement.dataset.theme = state.progress.theme;
    document.documentElement.style.colorScheme = isDarkTheme(state.progress.theme)
      ? "dark"
      : "light";
  }, [state.progress.theme]);

  useEffect(() => {
    const reconnect = () => {
      if (live.current.sessionError) void loadSession();
      else if (live.current.profileError) void hydrate(live.current);
      else {
        void flushRef.current();
        void refresh();
      }
    };
    const visible = () => {
      if (document.visibilityState === "visible") reconnect();
    };
    window.addEventListener("online", reconnect);
    window.addEventListener("focus", reconnect);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("online", reconnect);
      window.removeEventListener("focus", reconnect);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [hydrate, loadSession, refresh]);

  const commit = useCallback(
    (progress: ProfileProgress, events: ProgressEvent[]) => {
      const current = live.current;
      if (current.accountLoading || current.profileError) return;
      const key = actorKey(current);

      if (!current.user) {
        updateActiveProfileProgress(() => progress);
        publish({ ...current, progress, storageError: false });
      } else if (key) {
        const queue = [...pending(key), ...events],
          storageError = events.length
            ? persist(key, queue)
            : current.storageError;
        publish({
          ...current,
          progress,
          storageError,
          sync: queue.length ? "saving" : current.sync,
        });
        if (events.length) queueMicrotask(() => void flushRef.current());
      }
    },
    [pending, persist, publish],
  );

  const update = useCallback(
    (change: (p: ProfileProgress) => ProfileProgress) => {
      const previous = live.current.progress;
      const next = change(previous);
      commit(next, progressEvents(previous, next));
    },
    [commit],
  );

  const answerQuiz = useCallback(
    (id: string, answers: number[]) => {
      const { score, total } = quizScore(id, answers);
      commit(recordQuiz(live.current.progress, id, score, total), [
        { id: eventId(), type: "quiz", quizId: id, answers: [...answers] },
      ]);
    },
    [commit],
  );

  const login = useCallback(
    async (identifier: string, password: string, remember = false) =>
      hydrate(await api.login(identifier, password, remember)),
    [hydrate],
  );

  const googleLogin = useCallback(
    async (credential: string) => hydrate(await api.google(credential)),
    [hydrate],
  );

  const register = useCallback(
    async (input: RegisterInput) => hydrate(await api.register(input)),
    [hydrate],
  );

  const changePassword = useCallback(
    async (password: string) => hydrate(await api.changePassword(password)),
    [hydrate],
  );

  const resetPassword = useCallback(
    async (token: string, password: string) =>
      hydrate(await api.confirmPasswordReset(token, password)),
    [hydrate],
  );

  const logout = useCallback(async () => {
    await api.logout();
    // The cached library was filtered for the session that is now gone; the
    // next visitor boots from the server instead of someone else's grants.
    clearCachedLibrary();
    generation.current++;
    singleStep.current = false;
    setParentSessionUnlocked(false);
    const locals = getLocalProfiles();
    const active = getActiveLocalProfile();
    publish({
      ...live.current,
      ...anonymous,
      children: localToChildProfiles(locals),
      selectedChildId: active?.id ?? null,
      progress: active?.progress ?? emptyProgress(),
      remote: emptyProgress(),
      revision: 0,
      accountLoading: false,
      profileError: "",
      sessionError: "",
      sync: "local",
      syncError: "",
      toastMessage: null,
    });
  }, [publish]);

  const createChild = useCallback(
    async (name: string, avatar: ChildProfile["avatar"]) => {
      if (!live.current.user) {
        const locals = getLocalProfiles();
        if (!live.current.subscription && locals.length >= 1) {
          throw new ApiError(
            403,
            "Tekin tarifda bitta bola profili bo‘ladi. Yana profil qo‘shish uchun obunani rasmiylashtiring.",
            "child_limit",
          );
        }
        const created = createLocalChildProfile(name, avatar);
        publish({
          ...live.current,
          children: localToChildProfiles(getLocalProfiles()),
          selectedChildId: created.id,
          progress: created.progress,
        });
      } else {
        await hydrate(await api.createChild(name, avatar));
      }
    },
    [hydrate, publish],
  );

  const updateChild = useCallback(
    async (
      id: string,
      updates: { name?: string; avatar?: StorybookAvatarId },
    ) => {
      if (!live.current.user) {
        const list = getLocalProfiles();
        const idx = list.findIndex((p) => p.id === id);
        if (idx !== -1) {
          list[idx] = {
            ...list[idx],
            ...(updates.name ? { name: updates.name.trim() } : {}),
            ...(updates.avatar ? { avatarId: updates.avatar } : {}),
          };
          saveLocalProfiles(list);
          const active = getActiveLocalProfile();
          publish({
            ...live.current,
            children: localToChildProfiles(list),
            progress: active?.progress ?? live.current.progress,
          });
        }
      } else {
        await hydrate(await api.updateChild(id, updates));
      }
    },
    [hydrate, publish],
  );

  const deleteChild = useCallback(
    async (id: string) => {
      if (!live.current.user) {
        deleteLocalProfile(id);
        const locals = getLocalProfiles();
        const active = getActiveLocalProfile();
        publish({
          ...live.current,
          children: localToChildProfiles(locals),
          selectedChildId: active?.id ?? null,
          progress: active?.progress ?? emptyProgress(),
        });
      } else {
        await hydrate(await api.deleteChild(id));
      }
    },
    [hydrate, publish],
  );

  const selectChild = useCallback(
    async (id: string) => {
      if (!live.current.user) {
        setActiveLocalProfileId(id);
        const active = getActiveLocalProfile();
        if (active) {
          publish({
            ...live.current,
            selectedChildId: active.id,
            progress: active.progress,
          });
        }
      } else {
        await hydrate(await api.selectChild(id));
      }
    },
    [hydrate, publish],
  );

  const retrySync = useCallback(() => {
    if (live.current.sessionError) void loadSession();
    else if (live.current.profileError) void hydrate(live.current);
    else {
      void flushRef.current();
      void refresh();
    }
  }, [hydrate, loadSession, refresh]);

  return (
    <Context.Provider
      value={{
        ...state,
        premium: isPremiumPlan(state.subscription?.plan),
        vip: isVipPlan(state.subscription?.plan),
        ownedStories: state.entitlements?.stories ?? [],
        ownedThemes: normalizeThemeIds(state.entitlements?.themes ?? []),
        toastMessage,
        clearToast: () => setToastMessage(null),
        setToast: (msg: string | null) => setToastMessage(msg),
        update,
        answerQuiz,
        login,
        register,
        changePassword,
        resetPassword,
        googleLogin,
        logout,
        createChild,
        updateChild,
        deleteChild,
        selectChild,
        retrySync,
      }}
    >
      {children}
    </Context.Provider>
  );
}

export function useProgress() {
  const context = useContext(Context);
  if (!context) throw new Error("Missing progress provider");
  return context;
}
