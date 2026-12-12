/**
 * The staff panel's only address.
 *
 * It is a secret path on purpose: nothing in the family app links here — not the
 * footer, not the sign-in card, not the parent panel — and the old public
 * address is gone from the router, so `/control` is just another 404. Staff type
 * this URL directly; the panel then signs them in on its own cookie.
 */
export const ADMIN_PATH = "/anor-panel-7k3q";
