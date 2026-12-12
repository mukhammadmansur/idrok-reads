import {
  useEffect,
  useId,
  useRef,
  type CSSProperties,
  type MouseEvent,
} from "react";
import { BookOpen, MessageCircleQuestion, X } from "lucide-react";
import { Link } from "react-router-dom";
import type { Story } from "../../content/types";
import { imageSrcSet } from "../../content/images";
import { buttonClass } from "../../design-system/Button";
import styles from "./ShelfBookPreview.module.css";

export interface ShelfBookOrigin {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function ShelfBookPreview({
  story,
  origin,
  onClose,
  onRead,
}: {
  story: Story;
  origin?: ShelfBookOrigin;
  onClose: () => void;
  onRead: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const book = useRef<HTMLDivElement>(null);
  const cover = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const modal = dialog.current!;
    const previousFocus = document.activeElement as HTMLElement | null;
    modal.showModal();
    const body = book.current!;
    // Measure the final book before starting the flight from the chosen spine.
    const rect = body.getBoundingClientRect();
    if (origin) {
      body.style.setProperty(
        "--from-x",
        `${origin.x + origin.width / 2 - (rect.x + rect.width / 2)}px`,
      );
      body.style.setProperty(
        "--from-y",
        `${origin.y + origin.height / 2 - (rect.y + rect.height / 2)}px`,
      );
      body.style.setProperty(
        "--from-scale",
        String(Math.min(1, origin.height / rect.height)),
      );
    }
    body.dataset.ready = "true";
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
      modal.close();
      queueMicrotask(() => previousFocus?.focus({ preventScroll: true }));
    };
  }, [origin]);

  async function returnToShelf() {
    if (closing.current) return;
    closing.current = true;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const body = book.current!;
      const front = cover.current!;
      // Freeze in-flight entrance animations before reversing the same book.
      const frontTransform = getComputedStyle(front).transform;
      const bodyTransform = getComputedStyle(body).transform;
      body.style.animation = "none";
      body.style.transform = bodyTransform;
      front.style.animation = "none";
      front.style.transform = frontTransform;
      await front
        .animate(
          [{ transform: frontTransform }, { transform: "rotateY(0deg)" }],
          { duration: 220, fill: "forwards", easing: "ease-in-out" },
        )
        .finished.catch(() => {});
      const computed = getComputedStyle(body);
      await body
        .animate(
          [
            { transform: bodyTransform },
            {
              transform: `translate3d(${computed.getPropertyValue("--from-x") || "0px"}, ${computed.getPropertyValue("--from-y") || "0px"}, 0) scale(${computed.getPropertyValue("--from-scale") || ".55"}) rotateY(78deg)`,
              opacity: 0,
            },
          ],
          { duration: 360, fill: "forwards", easing: "ease-in" },
        )
        .finished.catch(() => {});
    }
    onClose();
  }

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        void returnToShelf();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) void returnToShelf();
      }}
    >
      <div className={styles.content}>
        <button
          type="button"
          className={styles.close}
          aria-label="Javonga qaytarish"
          autoFocus
          onClick={() => void returnToShelf()}
        >
          <X size={24} />
        </button>
        <p className={styles.kicker} id={descriptionId}>
          Javoningdagi sevimli hikoya
        </p>
        <div className={styles.scene} data-book-scene>
          <div
            ref={book}
            className={styles.book}
            style={
              {
                "--from-x": "0px",
                "--from-y": "80px",
                "--from-scale": ".55",
              } as CSSProperties
            }
          >
            <div className={styles.backCover} aria-hidden="true" />
            <div className={styles.pageEdges} aria-hidden="true" />
            <div className={styles.page}>
              <span className={styles.pageKicker}>SENING KITOBING</span>
              <h2 id={titleId}>{story.title}</h2>
              <p>{story.subtitle}</p>
              <span className={styles.ornament} aria-hidden="true">
                ✦
              </span>
              <span className={styles.pageMeta}>
                {story.pageCount ?? story.pages.length} sahifa
              </span>
              <span className={styles.pageNumber}>1</span>
            </div>
            <div className={styles.turningLeaf} aria-hidden="true" />
            <div
              ref={cover}
              className={styles.cover}
              data-book-cover
              aria-hidden="true"
            >
              <div className={styles.coverFront}>
                <img
                  src={story.cover}
                  srcSet={imageSrcSet(story.cover)}
                  sizes="(max-width: 720px) 44vw, 280px"
                  alt=""
                />
                <span className={styles.coverTitle}>{story.title}</span>
              </div>
              <div className={styles.coverInside}>
                <img src={story.cover} alt="" />
                <span>{story.reward}</span>
              </div>
            </div>
          </div>
        </div>
        <div className={styles.actions}>
          <Link
            to={`/read/${story.slug}`}
            className={buttonClass({ size: "lg" })}
            onClick={onRead}
          >
            <BookOpen size={20} aria-hidden="true" /> O‘qish
          </Link>
          <Link to={`/quiz/${story.id}`} className={styles.quiz}>
            <MessageCircleQuestion size={18} aria-hidden="true" /> Savollar
            bilan mustahkamlash
          </Link>
        </div>
      </div>
    </dialog>
  );
}
