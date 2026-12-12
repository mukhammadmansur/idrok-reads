import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { storyBySlug } from "../content/stories";
import { metaFor } from "./meta";

function upsert(selector: string, create: () => HTMLElement, apply: (el: HTMLElement) => void) {
  let el = document.head.querySelector<HTMLElement>(selector);
  if (!el) {
    el = create();
    document.head.appendChild(el);
  }
  apply(el);
}

const meta = (name: string) => `meta[name="${name}"]`;
const property = (name: string) => `meta[property="${name}"]`;

/**
 * Keeps the document head in step with the route. One component instead of a
 * hook in every page: the router already knows the path, and story pages can
 * look their own title up in the loaded library.
 */
export function PageMeta() {
  const { pathname } = useLocation();
  useEffect(() => {
    const slug = /^\/(?:story|read)\/([a-z0-9-]+)$/.exec(pathname)?.[1];
    const story = slug ? storyBySlug(slug) : undefined;
    const info = metaFor(pathname, story);

    document.title = info.title;
    upsert(meta("description"), () => {
      const el = document.createElement("meta");
      el.setAttribute("name", "description");
      return el;
    }, (el) => el.setAttribute("content", info.description));
    upsert(meta("robots"), () => {
      const el = document.createElement("meta");
      el.setAttribute("name", "robots");
      return el;
    }, (el) => el.setAttribute("content", info.noindex ? "noindex, nofollow" : "index, follow"));

    const setProperty = (key: string, value: string) =>
      upsert(property(key), () => {
        const el = document.createElement("meta");
        el.setAttribute("property", key);
        return el;
      }, (el) => el.setAttribute("content", value));
    setProperty("og:title", info.title);
    setProperty("og:description", info.description);
    setProperty("og:type", "website");
    setProperty("og:site_name", "IdrokReads");
    setProperty("og:url", info.canonical);
    setProperty("og:image", info.image);
    setProperty("og:locale", "uz_UZ");
    upsert(meta("twitter:card"), () => {
      const el = document.createElement("meta");
      el.setAttribute("name", "twitter:card");
      return el;
    }, (el) => el.setAttribute("content", "summary_large_image"));

    upsert('link[rel="canonical"]', () => {
      const el = document.createElement("link");
      el.setAttribute("rel", "canonical");
      return el;
    }, (el) => el.setAttribute("href", info.canonical));
  }, [pathname]);
  return null;
}
