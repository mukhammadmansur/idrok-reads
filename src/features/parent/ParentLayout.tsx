import { ArrowLeft, BookOpen, ShieldCheck } from "lucide-react";
import { useEffect, useRef } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { Credit } from "../../design-system/Credit";
import { useProgress } from "../../lib/context";
import { api } from "../../lib/api";
import { setParentSessionUnlocked } from "./ParentalGateModal";
import styles from "./ParentLayout.module.css";

export function ParentLayout() {
  const { user } = useProgress();
  const nav = useRef<HTMLElement>(null);
  const location = useLocation();
  // The sign-in card already carries the authorship line, so the shell keeps
  // out of the way — but only while the card is actually on the page.
  const creditInCard =
    !user && /^\/parent\/(login|register)$/.test(location.pathname);

  useEffect(() => {
    const container = nav.current;
    const active = container?.querySelector<HTMLElement>(
      '[aria-current="page"]',
    );
    if (!container || !active) return;
    const box = container.getBoundingClientRect();
    const tab = active.getBoundingClientRect();
    if (tab.left < box.left || tab.right > box.right) {
      // The mobile nav scrolls horizontally; keep the current tab in view.
      container.scrollBy({ left: tab.left - box.left - 12, behavior: "smooth" });
    }
  }, [location.pathname]);

  useEffect(() => {
    const root = document.documentElement;
    const previousTheme = root.dataset.theme;
    const previousScheme = root.style.colorScheme;
    root.dataset.theme = "classic";
    root.style.colorScheme = "light";
    return () => {
      if (previousTheme) root.dataset.theme = previousTheme;
      else delete root.dataset.theme;
      root.style.colorScheme = previousScheme;
    };
  }, []);

  return (
    <div className={styles.layout}>
      <a
        className="skip-link"
        href="#parent-main"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("parent-main")?.focus();
        }}
      >
        Asosiy qismga o‘tish
      </a>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link to="/parent" className={styles.brand}>
            <span className={styles.mark}>
              <BookOpen size={22} strokeWidth={1.8} />
            </span>
            <span className={styles.brandText}>
              Idrok<span className={styles.brandReads}>Reads</span>
            </span>
            <span className={styles.badge}>
              <ShieldCheck size={13} />
              Ota-onalar
            </span>
          </Link>
          <nav className={styles.nav} aria-label="Ota-onalar menyusi" ref={nav}>
            <NavLink to="/parent" end>
              Umumiy
            </NavLink>
            <NavLink to="/parent/children">Farzandlar</NavLink>
            <NavLink to="/parent/shop">Obuna</NavLink>
            <NavLink to="/parent/news">Yangiliklar</NavLink>
            <NavLink to="/parent/settings">Sozlamalar</NavLink>
            <Link
              to="/"
              className={styles.libraryLink}
              onClick={() => {
                setParentSessionUnlocked(false);
                if (user) {
                  void api.parentLock().catch(() => {});
                }
              }}
            >
              <ArrowLeft size={16} />
              Kutubxonaga qaytish
            </Link>
          </nav>
        </div>
        </header>
      <main id="parent-main" tabIndex={-1} className={styles.main}>
        <Outlet />
      </main>
      <footer className={styles.footer}>
        <span className={styles.footerNote}>Faqat ota-onalar uchun</span>
        {/* one credit line per page: the sign-in card owns it while it shows */}
        {!creditInCard && <Credit />}
      </footer>
    </div>
  );
}
