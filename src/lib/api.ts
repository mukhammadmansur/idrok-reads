import type { ProfileProgress } from "../content/types";
import type { StorybookAvatarId } from "./localProfiles";
export interface ParentAccount {
  id: string;
  email: string | null;
  phone: string | null;
  name: string;
  isStaff: boolean;
  mustChangePassword: boolean;
}
export interface ChildProfile {
  id: string;
  name: string;
  avatar: StorybookAvatarId;
  createdAt: string;
}
export interface ParentAccess {
  unlocked: boolean;
  pinSet: boolean;
  canUsePassword: boolean;
  googleLinked: boolean;
  mathChallenge?: {
    a: number;
    b: number;
    token: string;
  };
}
export interface FamilyChild {
  profile: ChildProfile;
  progress: ProfileProgress;
  metrics: {
    started: number;
    completed: number;
    quizAttempts: number;
    accuracy: number | null;
    todaySeconds: number;
    weekSeconds: number;
    totalSeconds: number;
    lastActiveAt: string | null;
  };
  week: {
    date: string;
    seconds: number;
    readingEvents: number;
    quizAttempts: number;
  }[];
  history: {
    date: string;
    seconds: number;
    readingEvents: number;
    quizAttempts: number;
  }[];
  recent: {
    type: "reading" | "completed" | "quiz";
    storyId: string;
    page: number | null;
    score: number | null;
    total: number | null;
    at: string;
  }[];
}
export interface FamilyOverview {
  generatedAt: string;
  report: { days: number | null };
  children: FamilyChild[];
}
export interface SubscriptionInfo {
  plan: string;
  planName: string;
  provider: string;
  maxChildren?: number | null;
  expiresAt: string;
}
export interface AccountSession {
  user: ParentAccount | null;
  children: ChildProfile[];
  selectedChildId: string | null;
  parent: ParentAccess | null;
  subscription: SubscriptionInfo | null;
  entitlements?: { stories: string[]; themes: string[] };
}
export interface ServerProgress {
  revision: number;
  progress: ProfileProgress;
}
export interface StoryVideoOverride {
  url: string;
  title: string;
  updatedAt: string;
}
export type StoryVideoMap = Record<string, StoryVideoOverride>;
export interface PricingPlan {
  slug: string;
  name: string;
  price: number;
  period: string;
  maxChildren: number | null;
  note: string;
  /** Bullet list under the price; edited in /control. */
  features: string[];
  featured: boolean;
}
export interface ShopTheme {
  id: string;
  name: string;
  price: number;
}
export interface NewsEntry {
  id: number;
  title: string;
  body: string;
  createdAt: string;
}
export interface GuideEntry {
  id: number;
  title: string;
  body: string;
}
export type GuidesBySection = Record<string, GuideEntry[]>;

// -- Control panel (staff) types -------------------------------------------
/**
 * Who the panel cookie belongs to. Deliberately not `ParentAccount`: the staff
 * sign-in is its own session and never carries children, a subscription or the
 * parent unlock — the family app cannot see it and the panel cannot see those.
 */
export interface StaffAccount {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  isStaff: boolean;
  mustChangePassword: boolean;
}
export interface StaffSession {
  staff: StaffAccount;
}
export interface ControlCounts {
  parents: number;
  children: number;
  activeSubscriptions: number;
  todayRegistrations: number;
  pendingRequests: number;
  googleLinked: number;
  googleNotLinked: number;
  staff: number;
}
export interface ControlOverview {
  generatedAt: string;
  counts: ControlCounts;
  childNames: { name: string; count: number }[];
}
export interface ControlUserBrief {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  isStaff: boolean;
  mustChangePassword: boolean;
  googleLinked: boolean;
  children: { id: string; name: string; avatar: string }[];
  subscription: SubscriptionInfo | null;
  lastLoginAt: string | null;
  createdAt: string;
}
export interface ControlUserDetail extends Omit<ControlUserBrief, "children"> {
  children: {
    id: string;
    name: string;
    avatar: string;
    createdAt: string;
    completedBooks: number;
    lastActiveAt: string | null;
  }[];
  subscriptions: {
    plan: string;
    planName: string;
    provider: string;
    createdAt: string;
    expiresAt: string;
    active: boolean;
  }[];
  requests: SubscriptionRequestInfo[];
  entitlements: Entitlement[];
}
export interface ControlSubscriber {
  userId: string;
  name: string;
  phone: string | null;
  email: string | null;
  plan: string;
  planName: string;
  provider: string;
  createdAt: string;
  expiresAt: string;
  active: boolean;
  /** Whole days left on the running subscription; 0 once it has expired. */
  daysLeft: number;
  /** How many books or worlds are currently opened for this family. */
  grants: number;
}
export interface ControlSubscriberList {
  total: number;
  counts: { active: number; expired: number };
  subscriptions: ControlSubscriber[];
}
export interface Entitlement {
  kind: "story" | "theme";
  key: string;
  title: string;
  price: number;
  provider: string;
  note: string;
  createdAt: string;
  /** null means the grant never expires. */
  expiresAt: string | null;
  active: boolean;
  grantedBy: string | null;
}
export interface EntitlementOptions {
  stories: {
    id: string;
    title: string;
    category: string;
    premium: boolean;
    price: number;
  }[];
  themes: { id: string; name: string }[];
  durations: (number | null)[];
}
export interface StorySeriesInput {
  id: string;
  name: string;
  part: number;
  total: number;
}
export interface StoryPageInput {
  text: string;
  image: string;
  alt: string;
}
export interface StoryQuestionInput {
  id: string;
  prompt: string;
  options: string[];
  answer: number;
  explanation?: string;
}
export interface StoryInput {
  id?: string;
  slug?: string;
  title?: string;
  subtitle?: string;
  description?: string;
  author?: string;
  cover?: string;
  age?: [number, number];
  minutes?: number;
  category?: string;
  reward?: string;
  premium?: boolean;
  price?: number;
  order?: number;
  status?: "published" | "draft";
  archived?: boolean;
  series?: StorySeriesInput | null;
  video?: { url: string; title?: string; credit?: string; poster?: string };
  pages?: StoryPageInput[];
  quiz?: StoryQuestionInput[];
}
export interface ControlStoryBrief {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  author: string;
  description: string;
  cover: string;
  age: [number, number];
  minutes: number;
  category: string;
  reward: string;
  premium: boolean;
  archived: boolean;
  price: number;
  order: number;
  status: "published" | "draft";
  series: StorySeriesInput | null;
  pageCount: number;
  questionCount: number;
  updatedAt: string;
}
export interface ControlStoryDetail extends Omit<
  ControlStoryBrief,
  "pageCount" | "questionCount"
> {
  pages: StoryPageInput[];
  quiz: Required<StoryQuestionInput>[];
  video?: { url: string; title: string; credit: string; poster: string };
}
export interface SubscriptionRequestInfo {
  id: number;
  /** null means "Maslahat kerak" — the parent did not pick a plan. */
  plan: string | null;
  planName: string;
  name: string;
  contact: string;
  note: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  reviewedAt: string | null;
  reviewNote: string;
}
export interface ControlRequest extends SubscriptionRequestInfo {
  user: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
  };
}
export interface ControlAuditEntry {
  id: number;
  actor: string | null;
  action: string;
  targetUser: string | null;
  /** Snapshot copied into the payload, so the row survives a deleted account. */
  targetName?: string | null;
  targetPhone?: string | null;
  targetEmail?: string | null;
  detail: Record<string, unknown>;
  createdAt: string;
}
export interface StaffPricingPlan extends PricingPlan {
  active: boolean;
  order: number;
}
export interface StaffThemePrice {
  id: string;
  name: string;
  price: number;
  active: boolean;
  order: number;
}
export interface StaffPricing {
  plans: StaffPricingPlan[];
  themes: StaffThemePrice[];
  periods: string[];
}
/** Every key is optional: the panel sends only what staff changed. */
export interface PlanInput {
  slug?: string;
  name?: string;
  price?: number;
  period?: string;
  maxChildren?: number | null;
  note?: string;
  features?: string[];
  featured?: boolean;
  active?: boolean;
  order?: number;
}
export interface ThemePriceInput {
  price?: number;
  active?: boolean;
  order?: number;
}
export interface RegisterInput {
  phone?: string;
  email?: string;
  password: string;
  name?: string;
  remember?: boolean;
}

function looksLikePhone(value: string): boolean {
  return /^[+\d][\d\s\-().]*$/.test(value.trim());
}
export type ProgressEvent =
  | { id: string; type: "theme"; theme: ProfileProgress["theme"] }
  | {
      id: string;
      type: "reading";
      storyId: string;
      page: number;
      complete: boolean;
    }
  | { id: string; type: "quiz"; quizId: string; answers: number[] };
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = "request_failed",
  ) {
    super(message);
  }
}
/** One GET may be retried: a sleeping API instance is not a user error. */
const retryable = (method: string, error: unknown) =>
  method === "GET" &&
  error instanceof ApiError &&
  (error.status === 0 || error.status === 502 || error.status === 503 || error.status === 504);

async function request<T>(
  path: string,
  body?: unknown,
  keepalive = false,
  method?: string,
): Promise<T> {
  const verb = method ?? (body === undefined ? "GET" : "POST");
  try {
    return await perform<T>(path, body, keepalive, verb);
  } catch (error) {
    if (!retryable(verb, error)) throw error;
    await new Promise((resolve) => setTimeout(resolve, 600));
    return perform<T>(path, body, keepalive, verb);
  }
}

async function perform<T>(
  path: string,
  body: unknown,
  keepalive: boolean,
  method: string,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch("/api" + path, {
      method,
      credentials: "same-origin",
      signal: AbortSignal.timeout(15000),
      keepalive,
      headers:
        body === undefined
          ? {}
          : { "Content-Type": "application/json", "X-WBooks-Client": "web" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(
      0,
      "Serverga ulanib bo‘lmadi. Internetni tekshiring.",
      "network_error",
    );
  }
  let result;
  try {
    result = await response.json();
  } catch {
    throw new ApiError(
      response.status,
      "Server hozir javob bermayapti.",
      "server_unavailable",
    );
  }
  if (!response.ok)
    throw new ApiError(
      response.status,
      result.error ?? "So‘rov bajarilmadi.",
      result.code,
    );
  return result as T;
}
export const api = {
  authOptions: () =>
    request<{ googleClientId: string; nonce: string | null }>("/auth/options"),
  google: (credential: string) =>
    request<AccountSession>("/auth/google", { credential }),
  linkGoogle: (credential: string) =>
    request<{ linked: boolean }>("/auth/google", { credential, link: true }),
  parentStatus: () => request<ParentAccess>("/parent/status"),
  parentUnlock: (method: "pin" | "password" | "math", secret: string) =>
    request<ParentAccess>("/parent/unlock", { method, secret }),
  parentLock: () => request<ParentAccess>("/parent/lock", {}),
  setParentPin: (pin: string) => request<ParentAccess>("/parent/pin", { pin }),
  family: () => request<FamilyOverview>("/parent/overview"),
  videos: () => request<{ videos: StoryVideoMap }>("/videos"),
  activity: (
    id: string,
    body: {
      streamId: string;
      storyId: string;
      phase: "start" | "pulse" | "stop";
    },
    keepalive = false,
  ) =>
    request<{ ok: boolean; creditedSeconds: number }>(
      `/children/${id}/activity`,
      body,
      keepalive,
    ),
  session: () => request<AccountSession>("/session"),
  pricing: () =>
    request<{ plans: PricingPlan[]; themes: ShopTheme[] }>("/pricing"),
  subscribe: (plan: string) =>
    request<AccountSession>("/subscribe/checkout", { plan }),
  purchaseItem: (kind: "story" | "theme", key: string) =>
    request<AccountSession>("/shop/purchase", { kind, key }),
  news: () => request<{ news: NewsEntry[] }>("/news"),
  guides: () => request<{ guides: GuidesBySection }>("/guides"),
  register: (input: RegisterInput) =>
    request<AccountSession>("/auth/register", input),
  login: (identifier: string, password: string, remember = false) =>
    request<AccountSession>("/auth/login", {
      ...(looksLikePhone(identifier)
        ? { phone: identifier.trim() }
        : { email: identifier.trim() }),
      password,
      ...(remember ? { remember: true } : {}),
    }),
  changePassword: (password: string) =>
    request<AccountSession>("/auth/password-change", { password }),
  subscribeRequest: (input: {
    plan: string;
    name?: string;
    contact: string;
    note?: string;
  }) =>
    request<{ request: SubscriptionRequestInfo }>("/subscribe/request", {
      plan: input.plan,
      name: input.name ?? "",
      contact: input.contact,
      note: input.note ?? "",
    }),
  logout: () => request<{ ok: boolean }>("/auth/logout", {}),
  confirmPasswordReset: (token: string, password: string) =>
    request<AccountSession>("/auth/password-reset/confirm", {
      token,
      password,
    }),
  createChild: (name: string, avatar: ChildProfile["avatar"]) =>
    request<AccountSession>("/children", { name, avatar }),
  updateChild: (
    id: string,
    updates: { name?: string; avatar?: ChildProfile["avatar"] },
  ) => request<AccountSession>(`/children/${id}`, updates, false, "PATCH"),
  deleteChild: (id: string) =>
    request<AccountSession>(`/children/${id}`, {}, false, "DELETE"),
  selectChild: (id: string) =>
    request<AccountSession>(`/children/${id}/select`, {}),
  progress: (id: string) => request<ServerProgress>(`/children/${id}/progress`),
  events: (id: string, events: ProgressEvent[]) =>
    request<ServerProgress>(`/children/${id}/events`, { events }),
  staff: {
    /** Who the panel cookie belongs to; throws 401 when there is no sign-in. */
    session: () => request<StaffSession>("/control/session"),
    login: (identifier: string, password: string) =>
      request<StaffSession>("/control/login", {
        ...(looksLikePhone(identifier)
          ? { phone: identifier.trim() }
          : { email: identifier.trim() }),
        password,
      }),
    logout: () => request<{ ok: boolean }>("/control/logout", {}),
    changePassword: (password: string) =>
      request<StaffSession>("/control/password", { password }),
  },
  control: {
    overview: () => request<ControlOverview>("/control/overview"),
    users: (q: string, offset = 0, limit = 30) =>
      request<{ users: ControlUserBrief[]; total: number }>(
        `/control/users?${new URLSearchParams({ q, offset: String(offset), limit: String(limit) })}`,
      ),
    user: (id: string) => request<ControlUserDetail>(`/control/users/${id}`),
    requests: (status: "pending" | "approved" | "rejected" | "") =>
      request<{ requests: ControlRequest[] }>(
        `/control/requests?status=${status}`,
      ),
    reviewRequest: (
      id: number,
      action: "approve" | "reject",
      body: { days?: number; note?: string } = {},
    ) =>
      request<{ request: SubscriptionRequestInfo }>(
        `/control/requests/${id}/${action}`,
        body,
      ),
    createUser: (input: {
      phone?: string;
      email?: string;
      name?: string;
      plan?: string;
    }) =>
      request<{
        user: ControlUserBrief;
        tempPassword: string;
        subscription: SubscriptionInfo | null;
      }>("/control/users", input),
    grantSubscription: (id: string, plan: string, days?: number) =>
      request<{
        subscription: SubscriptionInfo | null;
        /** Staff grants this call replaced with the new one. */
        replaced: number;
        /** False when a subscription the family paid for is still running. */
        takesEffect: boolean;
      }>(`/control/users/${id}/subscription`, {
        plan,
        ...(days ? { days } : {}),
      }),
    cancelSubscription: (id: string) =>
      request<{ subscription: SubscriptionInfo | null }>(
        `/control/users/${id}/subscription`,
        {},
        false,
        "DELETE",
      ),
    subscribers: (
      status: "" | "active" | "expired" | "all" = "active",
      q = "",
      offset = 0,
      limit = 30,
    ) =>
      request<ControlSubscriberList>(
        `/control/subscriptions?${new URLSearchParams({
          status,
          q,
          offset: String(offset),
          limit: String(limit),
        })}`,
      ),
    resetPassword: (id: string) =>
      request<{ tempPassword: string }>(
        `/control/users/${id}/reset-password`,
        {},
      ),
    audit: () => request<{ entries: ControlAuditEntry[] }>("/control/audit"),
    stories: (
      filters: {
        q?: string;
        category?: string;
        premium?: "" | "1" | "0";
        status?: "" | "published" | "draft" | "archived";
      } = {},
    ) =>
      request<{ stories: ControlStoryBrief[]; categories: string[] }>(
        `/control/stories?${new URLSearchParams({
          q: filters.q ?? "",
          category: filters.category ?? "",
          premium: filters.premium ?? "",
          status: filters.status ?? "",
        })}`,
      ),
    story: (id: string) =>
      request<ControlStoryDetail>(`/control/stories/${encodeURIComponent(id)}`),
    createStory: (input: StoryInput) =>
      request<ControlStoryDetail>("/control/stories", input),
    updateStory: (id: string, input: StoryInput) =>
      request<ControlStoryDetail>(
        `/control/stories/${encodeURIComponent(id)}`,
        input,
        false,
        "PATCH",
      ),
    deleteStory: (id: string) =>
      request<{ deleted: string }>(
        `/control/stories/${encodeURIComponent(id)}`,
        {},
        false,
        "DELETE",
      ),
    entitlementOptions: () =>
      request<EntitlementOptions>("/control/entitlements/options"),
    grantEntitlement: (
      uid: string,
      input: {
        kind: "story" | "theme";
        key: string;
        days: number | null;
        note?: string;
      },
    ) =>
      request<{ entitlement: Entitlement }>(
        `/control/users/${uid}/entitlements`,
        input,
      ),
    revokeEntitlement: (uid: string, kind: "story" | "theme", key: string) =>
      request<{ revoked: { kind: string; key: string } }>(
        `/control/users/${uid}/entitlements/${kind}/${encodeURIComponent(key)}`,
        {},
        false,
        "DELETE",
      ),
    pricing: () => request<StaffPricing>("/control/pricing"),
    createPlan: (input: PlanInput) =>
      request<StaffPricingPlan>("/control/pricing/plans", input),
    updatePlan: (slug: string, input: PlanInput) =>
      request<StaffPricingPlan>(
        `/control/pricing/plans/${encodeURIComponent(slug)}`,
        input,
        false,
        "PATCH",
      ),
    updateThemePrice: (theme: string, input: ThemePriceInput) =>
      request<StaffThemePrice>(
        `/control/pricing/themes/${encodeURIComponent(theme)}`,
        input,
        false,
        "PATCH",
      ),
  },
};
