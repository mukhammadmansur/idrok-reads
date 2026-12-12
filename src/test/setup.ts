import seed from "../../django/core/seed/library.json";
import { applyLibrary, type AuthoredLibrary } from "../content/stories";

/**
 * Unit tests are the only place that reads the seed JSON.
 *
 * Production builds never import it — `scripts/check-bundle.mjs` fails the
 * build if any story text reaches `dist` — so the fixture is applied here to
 * give the content tests a catalogue to work with, exactly like a successful
 * `/api/content` response would.
 */
applyLibrary(seed as unknown as AuthoredLibrary);
