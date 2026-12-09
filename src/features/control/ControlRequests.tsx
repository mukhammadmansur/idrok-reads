import { useCallback, useEffect, useState } from "react";
import { Check, Inbox, X } from "lucide-react";
import { Button } from "../../design-system/Button";
import { api, type ControlRequest } from "../../lib/api";
import { errorMessage, formatDateTime } from "./ControlPage";
import styles from "./ControlPage.module.css";

type StatusFilter = "pending" | "approved" | "rejected" | "";

const filters: { id: StatusFilter; label: string }[] = [
  { id: "pending", label: "Kutilmoqda" },
  { id: "approved", label: "Tasdiqlangan" },
  { id: "rejected", label: "Rad etilgan" },
  { id: "", label: "Barchasi" },
];

const statusLabels: Record<ControlRequest["status"], string> = {
  pending: "Kutilmoqda",
  approved: "Tasdiqlangan",
  rejected: "Rad etilgan",
};

function RequestCard({
  request,
  onReviewed,
}: {
  request: ControlRequest;
  onReviewed: () => void;
}) {
  const [note, setNote] = useState("");
  const [days, setDays] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const review = async (action: "approve" | "reject") => {
    if (action === "reject" && !window.confirm("Ariza rad etilsinmi?")) return;
    setBusy(true);
    setError("");
    try {
      await api.control.reviewRequest(request.id, action, {
        ...(note.trim() ? { note: note.trim() } : {}),
        ...(action === "approve" && days ? { days: Number(days) } : {}),
      });
      onReviewed();
    } catch (cause) {
      setError(errorMessage(cause, "Amal bajarilmadi."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className={styles.requestCard}>
      <div className={styles.requestHead}>
        <strong>{request.planName}</strong>
        <span
          className={`${styles.statusChip} ${styles[`status_${request.status}`]}`}
        >
          {statusLabels[request.status]}
        </span>
      </div>
      <p className={styles.requestMeta}>
        {request.name || request.user.name || "Ismsiz"} ·{" "}
        {request.user.phone ?? request.user.email ?? "—"} ·{" "}
        {formatDateTime(request.createdAt)}
      </p>
      {request.contact && (
        <p className={styles.requestMeta}>Aloqa: {request.contact}</p>
      )}
      {request.note && <p className={styles.requestNote}>{request.note}</p>}
      {request.status !== "pending" && (
        <p className={styles.requestMeta}>
          Ko‘rib chiqilgan: {formatDateTime(request.reviewedAt)}
          {request.reviewNote ? ` · ${request.reviewNote}` : ""}
        </p>
      )}
      {request.status === "pending" && (
        <>
          {request.plan === null && (
            <p className={styles.requestMeta}>
              Maslahat arizasi: tarif tanlanmagan. Mijoz bilan bog‘laning va
              «Foydalanuvchilar» bo‘limida «Obuna berish» orqali tarif oching.
            </p>
          )}
          <div className={styles.actionRow}>
            <input
              type="text"
              maxLength={300}
              placeholder="Izoh (ixtiyoriy)"
              aria-label="Izoh"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            {request.plan !== null && (
              <input
                type="number"
                min={1}
                max={3650}
                placeholder="Kun (standart)"
                aria-label="Kunlar"
                value={days}
                onChange={(e) => setDays(e.target.value)}
              />
            )}
          </div>
          <div className={styles.actionRow}>
            <Button
              size="sm"
              icon={<Check size={14} />}
              disabled={busy || request.plan === null}
              onClick={() => void review("approve")}
            >
              Tasdiqlash
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={<X size={14} />}
              disabled={busy}
              onClick={() => void review("reject")}
            >
              Rad etish
            </Button>
          </div>
        </>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </article>
  );
}

export function ControlRequests() {
  const [status, setStatus] = useState<StatusFilter>("pending");
  const [requests, setRequests] = useState<ControlRequest[] | null>(null);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    try {
      const result = await api.control.requests(status);
      setRequests(result.requests);
      setError("");
    } catch (cause) {
      setError(errorMessage(cause, "Arizalar yuklanmadi."));
    }
  }, [status]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  return (
    <section className={styles.section}>
      <div className={styles.filterRow} role="group" aria-label="Ariza holati">
        {filters.map((filter) => (
          <button
            key={filter.id || "all"}
            type="button"
            aria-pressed={status === filter.id}
            className={status === filter.id ? styles.filterActive : ""}
            onClick={() => {
              setStatus(filter.id);
              setRequests(null);
            }}
          >
            {filter.label}
          </button>
        ))}
      </div>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {requests === null && !error && (
        <p className={styles.empty}>Yuklanmoqda…</p>
      )}
      {requests?.length === 0 && (
        <p className={styles.empty}>
          <Inbox size={16} /> Bu bo‘limda arizalar yo‘q.
        </p>
      )}
      <div className={styles.requestList}>
        {(requests ?? []).map((request) => (
          <RequestCard
            key={request.id}
            request={request}
            onReviewed={() => setReloadKey((key) => key + 1)}
          />
        ))}
      </div>
    </section>
  );
}
