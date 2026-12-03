import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useNavigate, Outlet } from "react-router-dom";
import { api, type ParentAccess } from "../../lib/api";
import { useProgress } from "../../lib/context";
import {
  ParentalGateModal,
  isParentSessionUnlocked,
  setParentSessionUnlocked,
} from "./ParentalGateModal";

const Access = createContext<{
  status: ParentAccess | null;
  refresh: () => Promise<void>;
} | null>(null);

export const useParentAccess = () => useContext(Access);

export function ParentGate() {
  const navigate = useNavigate();
  const { user } = useProgress();
  const [status, setStatus] = useState<ParentAccess | null>(null);
  const [loading, setLoading] = useState(Boolean(user));
  const [statusError, setStatusError] = useState("");
  const [localUnlocked, setLocalUnlocked] = useState(isParentSessionUnlocked);

  const refresh = useCallback(async () => {
    if (!user) {
      setStatus(null);
      setStatusError("");
      setLoading(false);
      return;
    }
    setLoading(true);
    setStatusError("");
    try {
      const s = await api.parentStatus();
      setStatus(s);
      setParentSessionUnlocked(s.unlocked);
      setLocalUnlocked(s.unlocked);
    } catch (cause) {
      setStatus(null);
      setStatusError(
        cause instanceof Error
          ? cause.message
          : "Himoya holatini tekshirib bo‘lmadi.",
      );
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (user && loading && !status) {
    return (
      <div style={{ padding: "2rem", textAlign: "center" }} role="status">
        Tekshirilmoqda…
      </div>
    );
  }

  if (user && statusError && !status) {
    return (
      <div style={{ padding: "2rem", textAlign: "center" }}>
        <p role="alert">{statusError}</p>
        <button type="button" onClick={() => void refresh()}>
          Qayta urinish
        </button>
      </div>
    );
  }

  const isUnlocked = user ? Boolean(status?.unlocked) : localUnlocked;

  if (isUnlocked) {
    return (
      <Access.Provider value={{ status, refresh }}>
        <Outlet />
      </Access.Provider>
    );
  }

  return (
    <ParentalGateModal
      isOpen={true}
      parentStatus={status}
      onRefreshStatus={refresh}
      onClose={() => navigate("/")}
      onSuccess={() => {
        setParentSessionUnlocked(true);
        setLocalUnlocked(true);
        void refresh();
      }}
    />
  );
}
