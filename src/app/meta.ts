import type { Story } from "../content/types";

/** Every page needs the same six tags; this keeps them in one testable place. */
export const SITE_URL = "https://idrok-reads.vercel.app";
export const SITE_NAME = "IdrokReads";
export const DEFAULT_DESCRIPTION =
  "IdrokReads — kichik kitobxonlar uchun katta sarguzashtlar. Original hikoyalar, sehrli muhitlar va qiziqarli savollar.";
export const DEFAULT_IMAGE = "/art/worlds/cover-oy-dosti-v2.jpg";

export interface PageMetaInfo {
  title: string;
  description: string;
  canonical: string;
  image: string;
  /** Private areas (account, parent, staff) must not be indexed. */
  noindex: boolean;
}

const STATIC: Record<string, { title: string; description?: string; noindex?: boolean }> = {
  "/": { title: "IdrokReads — Hikoyalar olami" },
  "/library": {
    title: "Kutubxona — IdrokReads",
    description:
      "Barcha hikoyalar bir joyda: sarguzasht, ertak va sehrli olamlar. O‘qishni davom ettiring.",
  },
  "/quiz": {
    title: "Savol-javob — IdrokReads",
    description:
      "Har bir hikoyadan keyin qiziqarli savollar: o‘qilganini mustahkamlaymiz va yulduz yig‘amiz.",
  },
  "/rewards": {
    title: "Mening olamim — IdrokReads",
    description: "O‘qilgan kitoblar javoni, kitobxonlik bosqichlari va sevimli hikoyalarga qaytish.",
  },
  "/account": { title: "Akkaunt — IdrokReads", noindex: true },
  "/account/login": { title: "Kirish — IdrokReads", noindex: true },
  "/account/register": { title: "Ro‘yxatdan o‘tish — IdrokReads", noindex: true },
  "/profile": { title: "Profil — IdrokReads", noindex: true },
  "/parent": { title: "Ota-onalar paneli — IdrokReads", noindex: true },
  "/parent/login": { title: "Ota-onalar kirishi — IdrokReads", noindex: true },
  "/parent/register": { title: "Ota-onalar ro‘yxati — IdrokReads", noindex: true },
  "/control": { title: "Boshqaruv paneli — IdrokReads", noindex: true },
};

const absolute = (path: string) =>
  path.startsWith("http") ? path : `${SITE_URL}${path.startsWith("/") ? "" : "/"}${path}`;

export function metaFor(pathname: string, story?: Pick<Story, "title" | "description" | "cover">): PageMetaInfo {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const storyMatch = /^\/(?:story|read)\/([a-z0-9-]+)$/.exec(clean);
  if (storyMatch && story) {
    return {
      title: `${story.title} — ${SITE_NAME}`,
      description: story.description || DEFAULT_DESCRIPTION,
      canonical: `${SITE_URL}/story/${storyMatch[1]}`,
      image: absolute(story.cover || DEFAULT_IMAGE),
      noindex: false,
    };
  }
  const page = STATIC[clean];
  if (page) {
    return {
      title: page.title,
      description: page.description ?? DEFAULT_DESCRIPTION,
      canonical: `${SITE_URL}${clean === "/" ? "/" : clean}`,
      image: absolute(DEFAULT_IMAGE),
      noindex: page.noindex ?? false,
    };
  }
  if (clean.startsWith("/parent/") || clean.startsWith("/account/")) {
    return {
      title: `${SITE_NAME} — hisob`,
      description: DEFAULT_DESCRIPTION,
      canonical: `${SITE_URL}${clean}`,
      image: absolute(DEFAULT_IMAGE),
      noindex: true,
    };
  }
  return {
    title: `Sahifa topilmadi — ${SITE_NAME}`,
    description: DEFAULT_DESCRIPTION,
    canonical: `${SITE_URL}${clean}`,
    image: absolute(DEFAULT_IMAGE),
    noindex: true,
  };
}
