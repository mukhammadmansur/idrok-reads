import styles from "./Credit.module.css";

/**
 * The one authorship sentence the whole app shares. Footer, parent panel,
 * reader and the auth card all render this exact string, so changing it here
 * changes it everywhere.
 */
export const SITE_CREDIT =
  "Developed in collaboration with Muhammadmaqsud | AnorTeam";

export function Credit({ className = "" }: { className?: string }) {
  return (
    <p className={`${styles.credit} ${className}`.trim()} data-credit="site">
      {SITE_CREDIT}
    </p>
  );
}
