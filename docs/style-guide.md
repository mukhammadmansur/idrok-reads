# IdrokReads Visual Style Guide

**Status:** official standard for every illustration shipped in this repository.
**Audience:** the `rassom` (art direction) agent, reviewers, and anyone generating or commissioning art.
**Companion document:** [`docs/characters.md`](./characters.md) — the character & location bible for each story.

> Rule zero: **this document and the story bible outrank any idea you have while prompting.** If a generation conflicts with either one, the generation is wrong, not the documents.

---

## 1. Medium and material

IdrokReads art must look **hand-made on paper**, like a printed picture book a child could hold.

| Do | Don't |
| --- | --- |
| Authentic **watercolor** washes: soft edges, visible pigment granulation, gentle bleed between colors | Airbrushed gradients, glossy 3D renders, plastic or metallic highlights |
| **Colored pencil** linework and hatching for detail, texture and facial features | Crisp vector outlines, flat corporate "flat design" shapes |
| **Warm cream paper** showing at the edges — a soft vignette/ragged border where the wash ends | Full-bleed digital edges, hard rectangular crops, drop shadows under objects |
| Slight, charming imperfection: uneven line weight, a wobble in a straight line | Mechanical symmetry, CAD-clean geometry, photorealism |
| Opaque gouache accents sparingly (lantern light, gold watch, embroidery) | Lens flare, bokeh, HDR glow, "AI sheen" |

**Never:** glossy 3D / Pixar-style render, anime or manga styling, photorealistic animals, AI-art signature artifacts, stock-photo composition.

## 2. Palette — limited and earthy

Stay inside a **small earthy palette**. A page should read as 5–7 dominant colors, not a rainbow.

| Role | Values (match `src/styles/tokens.css`) |
| --- | --- |
| Paper / cream ground | `#faf6ea`, `#fffdf7`, `#f2ecdc`, `#f5f0e2`, `#efe7d3` |
| Deep ink (linework, shadows, text-free darks) | `#20362d`, `#4d6056` |
| Signature green (foliage, cloth, trim) | `#24513f`, `#1b4032`, `#e3eee5` |
| Terracotta / clay (walls, brick, pottery) | `#a9542f`, `#f7e3d8` |
| Ochre & gold (wood, brass, watch, lamplight) | `#c89a3f`, `#7f5c19`, `#f5ead0` |
| Muted support (dusty indigo, olive, walnut) | use sparingly, one accent per scene at most |

- **No** pure `#000` and no pure `#fff` — darks are ink-green, lights are cream.
- **No** neon, saturated primaries, or color outside the list above without an explicit style-guide update.
- Skin tones: warm and varied, rendered with watercolor + pencil, never flat orange.

## 3. Uzbek cultural motifs

Uzbek identity is carried by **pattern, craft and architecture**, applied where it is genuinely part of the world:

- **Girih** geometric star-and-band borders for frames, carpets, door panels.
- **Suzani** embroidery: gul rosettes, chain-stitch vines — on wall hangings, cushions, tablecloths.
- **Ikat (abr)** bands on textiles and aprons.
- **Do'ppi** embroidery patterns; **ganch** (carved plaster) and **o'yma** (carved wood) on lintels, columns and furniture.
- **Kashin** tilework only where architecture calls for it (mosque/madrasa façades, fountains) — never as generic decoration.
- Architecture: flat-roofed clay houses, wooden columns and porches, carved verandas, courtyard wells, bazaars.

Motifs must be **consistent within a story**: once a carpet has a given gul, it has that gul on every page.

## 4. Text inside illustrations

- **No text, letters, numbers, logos, watermarks or signatures inside any illustration.**
- The **only** exception is the **cover**, and only when the brief explicitly requests title lettering. Even then, keep it minimal and let the layout team own typography wherever possible.
- Clock faces, signboards and shop plaques must be **blank or abstract** — no legible lettering.

## 5. Scene continuity rules (strict)

Continuity is the whole job. Before every generation:

1. **Read the bible.** `docs/style-guide.md` (here) and `docs/characters.md` for that story — both, every time.
2. **Pass the references.** Always include the character reference sheet and the location reference image via `--refs`. Text prompts alone drift.
3. **Fix the anchors.** Each location has fixed geometry (window on the left, workbench on the right edge, doorway on the right, clock tower in the center, well front-left). Keep them in the same screen position from page to page unless the camera deliberately moves — and if it moves, say so in the bible first.
4. **One light per sequence.** Time of day and light direction are set per scene block. Lanterns are **unlit** in daytime pages and **lit** in evening pages — never both in one sequence, never flip without a story reason.
5. **Wardrobe is frozen.** An outfit change is a story event that must be written into `docs/characters.md` before it is drawn. No mid-story restyling, no new accessories, no haircut.
6. **Props don't multiply.** Three wall clocks means three wall clocks. A terracotta plant pot on the workbench stays there. No new furniture, tools or buildings appear to fill a corner.
7. **Character proportions are constant.** Relative heights (child vs. elder vs. adult), build, hair and face stay identical across pages; keep characters on the same ground line scale.
8. **Key objects keep their identity.** The antique golden pocket watch with two tiny top buttons is golden, antique and two-buttoned on every page it appears.
9. **Palette and medium hold.** Same wash softness, same line weight, same cream border treatment across the whole story.
10. **One story, one world.** Never reuse an asset from another story, and never blend two stories' locations.

## 6. Technical standard

| Item | Standard |
| --- | --- |
| Page scenes | `16:9` (default), generated at 2K |
| Reference sheets | `16:9` or `1:1`, generated at 2K |
| Cover | aspect requested by the layout; never crop a page scene into a cover |
| Format | PNG masters with clean names (`cover.png`, `page-01.png`, …) |
| Location | `public/art/<story-slug>/` |
| Production encoding | WebP preferred for shipped page art — see `docs/ASSETS.md` for settings |
| Alt text | Every shipped image needs a descriptive Uzbek `alt` in `django/core/seed/library.json` |

Naming and folder layout are enforced by convention and by `src/lib/progress.test.ts`, which fails if any `cover` or `pages[].image` path does not exist under `public/art/`.

## 7. Pre-flight checklist (run before every hand-off)

- [ ] Read `docs/style-guide.md` and `docs/characters.md` for this story.
- [ ] Passed character sheet + location reference with `--refs`.
- [ ] No new buildings, props, outfits, hairstyles or colors introduced.
- [ ] Light direction / time of day matches the surrounding pages.
- [ ] Palette limited to the earthy list; cream paper edges visible.
- [ ] Watercolor + colored pencil only; no 3D gloss, no photorealism.
- [ ] No text, letters, numbers or watermark anywhere in the image.
- [ ] Correct aspect ratio, saved as `public/art/<slug>/<clean-name>.png`.
- [ ] Uzbek `alt` text supplied for `library.json`.
