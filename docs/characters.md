# IdrokReads — Character & Location Bible

**Purpose:** the single source of visual truth for every story. The `rassom` (art) agent reads this file — together with [`docs/style-guide.md`](./style-guide.md) — **before generating any image**. The `muharrir` (writing) agent maintains it so names, ages, outfits, objects and places never drift between pages.

**Rules for this file**

- One section per story. New story → copy the template below, then fill it in *before* any art is generated.
- Descriptions must be **concrete and checkable** (what color, what shape, what is on the left). Vague entries cause drift.
- Nothing may be drawn that is not written here. If a scene needs a new prop or outfit, add it here first and get approval — then draw it.
- Update the **Change log** whenever anything changes, so old pages can be re-checked.

---

## Template (copy this for a new story)

```md
### <Story title>
**Slug:** `<story-slug>`  ·  **Status:** draft | illustrated | published

#### Characters
| Name | Age | Appearance | Outfit (frozen) | Personality / voice |
| --- | --- | --- | --- | --- |

#### Key objects
| Object | Description (exact) | Where it appears |
| --- | --- | --- |

#### Locations
##### <Location name>
- **Camera / layout anchors:** what sits left, right, center, foreground
- **Fixed props:** count them and keep the count
- **Light:** default time of day; lanterns lit / unlit
- **Never appears in this location:** (things to actively avoid)

#### Reference assets
| Asset | Path | Used as `--refs` for |
| --- | --- | --- |

#### Continuity checklist
- [ ] …

#### Open questions
- Details not yet decided — resolve before illustrating.

#### Change log
- YYYY-MM-DD — what changed and why
```

---
---

# Story 1 — Soatsozning Sirli Ustaxonasi

**Slug:** `soatsoz-ustxonasi`  ·  **Status:** bible drafted (art not yet generated)

### Characters

| Name | Age | Appearance | Outfit (frozen) | Personality / voice |
| --- | --- | --- | --- | --- |
| **Ali** | 9 | Neat, short **dark-brown hair**; bright, curious face; small for his age | **Cream shirt with rolled-up sleeves**, **brown vest** over it, **dark grey-brown trousers**, **beige canvas satchel** worn across the body | Curious, polite, observant — asks before he touches; the reader's guide |
| **Usta Bobo** | elder | **White beard**, **round spectacles** | Dark **Uzbek do'ppi** (black/dark navy with embroidery), **grey-brown craftsman apron** over ordinary clothes | Warm, patient, a little mysterious; speaks in short wise sentences |
| **Minora Qorovuli** (tower keeper) | adult | — | **Dark do'ppi**, **grey-green vest** | Dutiful and friendly; knows the town's clocks |

### Key objects

| Object | Description (exact) | Where it appears |
| --- | --- | --- |
| **Antique golden pocket watch** | Antique **golden** pocket watch with **two tiny top buttons**; round face, aged brass-gold casing, hangs from a chain | The story's central object — Usta Bobo's workshop, then carried through the plot. Must read as *golden, antique, two top buttons* on every page |

### Locations

#### Workshop (Usta Bobo's ustaxona)

- **Camera / layout anchors:** **window on the LEFT**; **workbench with drawers on the RIGHT edge**, with a **terracotta plant pot on the right edge of the workbench**; **3 wall clocks** on the wall; **kitchen doorway on the RIGHT**.
- **Fixed props:** exactly **3** wall clocks (never 2, never 4); workbench drawers; one terracotta plant pot; the golden pocket watch when the scene calls for it.
- **Light:** daytime by default — daylight entering from the left window; warm, soft, dust-mote watercolor light.
- **Never appears in this location:** extra clocks, modern tools, electronics, signage or lettering of any kind.

#### Town Square (maydon)

- **Camera / layout anchors:** **central stone clock tower with a wooden balcony** as the center anchor; **round stone well with a bucket in FRONT-LEFT**; festival **lanterns** strung around the square.
- **Fixed props:** clock tower + wooden balcony; round stone well + bucket (front-left); the lanterns.
- **Lanterns — continuity rule:** **unlit** in daytime pages, **lit** in evening/night pages. Never both within one sequence.
- **Light:** matches the story beat — golden afternoon for daytime, warm amber from lanterns at night.
- **Never appears in this location:** vehicles, glass towers, foreign architecture, banners with readable text.

### Reference assets

| Asset | Path | Used as `--refs` for |
| --- | --- | --- |
| Character reference sheet (Ali, Usta Bobo, Minora Qorovuli) | `public/art/soatsoz-ustxonasi/characters.png` | Every page containing a character |
| Workshop reference | `public/art/soatsoz-ustxonasi/workshop.png` | All workshop scenes |
| Town Square reference | `public/art/soatsoz-ustxonasi/town-square.png` | All square scenes |
| Key object reference (golden pocket watch) | `public/art/soatsoz-ustxonasi/watch.png` | Any close-up of the watch |

> These paths are the **target** names for the `rassom` agent. They do not exist yet — generate them first, and never wire a `library.json` path to a file that is not on disk (`src/lib/progress.test.ts` fails the build otherwise).

### Continuity checklist

- [ ] Ali: cream rolled-sleeve shirt + brown vest + dark grey-brown trousers + beige canvas satchel on **every** page.
- [ ] Usta Bobo: white beard + round spectacles + dark do'ppi + grey-brown apron on **every** page.
- [ ] Minora Qorovuli: do'ppi + grey-green vest, never any other outfit.
- [ ] Pocket watch: golden, antique, **two** tiny top buttons — always.
- [ ] Workshop: window left · workbench + drawers + terracotta pot right edge · exactly 3 wall clocks · kitchen doorway right.
- [ ] Town Square: stone clock tower with wooden balcony centered · round stone well with bucket front-left · lanterns lit/unlit per time of day.
- [ ] No new buildings, props, outfits or hairstyles introduced mid-story.
- [ ] No lettering anywhere in the art (cover only, if explicitly requested).

### Open questions

- Wall color / plaster tone of the workshop (cream clay vs. white-washed) — decide once, then freeze.
- Ali's eye color and the exact embroidery pattern on each do'ppi — record after the first approved character sheet.
- Number and placement of festival lanterns in the square — fix it after the first square illustration.
- Time of day for the story's climax (day vs. night) — this decides the lantern state on the final pages.

### Change log

- 2026-12-09 — Initial bible created for Story #1 from the founder's brief (characters, key object, workshop and town square layouts).
