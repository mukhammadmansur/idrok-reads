import styles from "./WorldStage.module.css";

/**
 * The "Mushukcha" world as a calm pink reading room instead of the old
 * flower-garden photograph. Everything is drawn inline (no raster asset) so the
 * backdrop stays resolution independent, weighs a few kilobytes and can be
 * asserted from the tests through the `data-room-part` hooks.
 *
 * Composition rule: the middle of the frame is deliberately quiet — wall,
 * window light and a few soft sparkles — because the book spread (desktop) and
 * the single sheet (phone) sit on top of it. Furniture, shelves and the tea
 * table live in the outer bands, which is also what the E2E suite checks.
 */

/** Spine palette: pastel pinks plus cream, lilac and mint so the rows never read as one block. */
const SPINES = [
  "#f7a8c4",
  "#ffd0de",
  "#fbe3c7",
  "#e7d7f7",
  "#cfe9de",
  "#ffd3c2",
  "#f9bfd4",
  "#dcc9f0",
];

/** Glyphs are centred on their own origin so one `scale(size / base)` fits any world. */
const HEART = "M0 13 C-17 2 -14 -14 0 -6 C16 -14 17 2 0 13 Z";
const HEART_BASE = 32;
const STAR =
  "M0 -12 C1.4 -3.8 3.8 -1.4 12 0 C3.8 1.4 1.4 3.8 0 12 C-1.4 3.8 -3.8 1.4 -12 0 C-3.8 -1.4 -1.4 -3.8 0 -12 Z";
const STAR_BASE = 24;
const BOW_LOOPS = [
  "M0 1 C-9 -11 -20 -9 -18 -1 C-16 8 -7 8 0 1 Z",
  "M0 1 C9 -11 20 -9 18 -1 C16 8 7 8 0 1 Z",
];
const BOW_BASE = 40;

type Book = { w: number; h: number; tilt?: number; band?: boolean };

// Two fixed rows, reused per shelf with a colour offset — deterministic on purpose.
const ROW_A: Book[] = [
  { w: 20, h: 74, band: true },
  { w: 16, h: 62 },
  { w: 22, h: 80, band: true },
  { w: 15, h: 58, tilt: -9 },
  { w: 19, h: 70 },
  { w: 21, h: 78, band: true },
  { w: 15, h: 64 },
];

const ROW_B: Book[] = [
  { w: 18, h: 66, band: true },
  { w: 22, h: 80 },
  { w: 15, h: 56, band: true },
  { w: 20, h: 72 },
  { w: 17, h: 64, tilt: -8 },
  { w: 21, h: 76 },
  { w: 14, h: 58, band: true },
];

const heart = (
  x: number,
  y: number,
  size: number,
  fill: string,
  opacity = 1,
) => (
  <path
    d={HEART}
    transform={`translate(${x} ${y}) scale(${size / HEART_BASE})`}
    fill={fill}
    opacity={opacity}
  />
);

const sparkle = (x: number, y: number, size: number, opacity: number) => (
  <path
    d={STAR}
    transform={`translate(${x} ${y}) scale(${size / STAR_BASE})`}
    fill="#fff4f9"
    opacity={opacity}
  />
);

const bow = (x: number, y: number, size: number, fill: string) => (
  <g transform={`translate(${x} ${y}) scale(${size / BOW_BASE})`} fill={fill}>
    {BOW_LOOPS.map((d) => (
      <path key={d} d={d} />
    ))}
    <circle cx={0} cy={1} r={4.6} />
  </g>
);

/** One book row standing on `baseY`, growing upward. */
function BookRow({
  x,
  baseY,
  innerWidth,
  row,
  colourOffset,
}: {
  x: number;
  baseY: number;
  innerWidth: number;
  row: Book[];
  colourOffset: number;
}) {
  // Spines are laid left to right by a fold, never by mutating a cursor.
  const placed = row.reduce<{
    items: { book: Book; left: number }[];
    at: number;
  }>(
    (state, book) => ({
      items: [...state.items, { book, left: state.at }],
      at: state.at + book.w + 5,
    }),
    { items: [], at: x + 10 },
  ).items;
  return (
    <g>
      {placed.map(({ book, left }, index) => {
        const fill = SPINES[(index + colourOffset) % SPINES.length];
        return (
          <g
            key={`${baseY}-${index}`}
            transform={
              book.tilt ? `rotate(${book.tilt} ${left} ${baseY})` : undefined
            }
          >
            <rect
              x={left}
              y={baseY - book.h}
              width={book.w}
              height={book.h}
              rx={5}
              fill={fill}
            />
            {book.band && (
              <rect
                x={left + 3}
                y={baseY - book.h + 9}
                width={book.w - 6}
                height={4}
                rx={2}
                fill="#fffdf8"
                opacity={0.75}
              />
            )}
          </g>
        );
      })}
      {/* the row never fills the whole bay; the gap is closed by a bookend heart */}
      {heart(x + innerWidth - 16, baseY - 16, 26, "#fbc7da", 0.9)}
    </g>
  );
}

/** A white, round-cornered shelf: carcass, four boards and three book rows. */
function Shelf({ x }: { x: number }) {
  const width = 196;
  const top = 132;
  const height = 612;
  const boards = [top + 118, top + 246, top + 374, top + 502];
  return (
    <g data-room-part="shelf" data-room-detail="true">
      <rect
        x={x + 6}
        y={top + 10}
        width={width}
        height={height}
        rx={30}
        fill="#c9628f"
        opacity={0.12}
      />
      <rect
        x={x}
        y={top}
        width={width}
        height={height}
        rx={30}
        fill="url(#kitty-room-shelf)"
        stroke="#f6c0d6"
        strokeWidth={3}
      />
      <rect
        x={x + 12}
        y={top + 12}
        width={width - 24}
        height={height - 24}
        rx={22}
        fill="#fff4f9"
      />
      {boards.map((boardY) => (
        <rect
          key={boardY}
          x={x + 12}
          y={boardY}
          width={width - 24}
          height={11}
          rx={5}
          fill="#fbd9e6"
        />
      ))}
      <BookRow
        x={x + 12}
        baseY={boards[0]}
        innerWidth={width - 24}
        row={ROW_A}
        colourOffset={0}
      />
      <BookRow
        x={x + 12}
        baseY={boards[1]}
        innerWidth={width - 24}
        row={ROW_B}
        colourOffset={3}
      />
      <BookRow
        x={x + 12}
        baseY={boards[2]}
        innerWidth={width - 24}
        row={ROW_A}
        colourOffset={5}
      />
      {/* bottom bay: a lying stack instead of upright spines */}
      <g>
        {[0, 1, 2].map((index) => (
          <rect
            key={index}
            x={x + 26 + index * 4}
            y={boards[3] - 16 - index * 15}
            width={width - 74 - index * 8}
            height={13}
            rx={6}
            fill={SPINES[(index + 2) % SPINES.length]}
          />
        ))}
        {bow(x + width - 46, boards[3] - 58, 30, "#f472b6")}
      </g>
    </g>
  );
}

/** Round window with pink curtains — the room's only light source. */
function Window() {
  const cx = 800;
  const cy = 150;
  /** One tied-back curtain panel; `side` is -1 (left) or 1 (right). */
  const panel = (side: number) => {
    const x = (offset: number) => cx + side * offset;
    return (
      <g key={`curtain-${side}`}>
        <path
          d={`M${x(214)} -12 H${x(154)} C${x(158)} 46 ${x(160)} 96 ${x(156)} 134
            Q${x(166)} 150 ${x(176)} 134 Q${x(186)} 150 ${x(196)} 134
            Q${x(206)} 150 ${x(218)} 134 Z`}
          fill="url(#kitty-room-curtain)"
          opacity={0.92}
        />
        {[172, 188, 204].map((offset, index) => (
          <path
            key={offset}
            d={`M${x(offset)} -4 C${x(offset + 3)} 44 ${x(offset + 5)} 88 ${x(
              offset + 1,
            )} 128`}
            stroke="#ffe3ee"
            strokeWidth={6}
            strokeLinecap="round"
            fill="none"
            opacity={0.5 - index * 0.12}
          />
        ))}
        {bow(x(186), 96, 32, "#f472b6")}
      </g>
    );
  };
  /** Scalloped valance hanging from the rod across the top of the window. */
  const valance = (() => {
    const bumps = 5;
    const width = 456;
    const step = width / bumps;
    let path = `M${cx - 228} -12 H${cx + 228} V 34`;
    for (let index = 0; index < bumps; index += 1) {
      const right = cx + 228 - index * step;
      const left = right - step;
      path += ` Q${(right + left) / 2} 62 ${left} 34`;
    }
    return `${path} Z`;
  })();
  return (
    <g data-room-part="window">
      <rect
        x={cx - 232}
        y={-10}
        width={464}
        height={14}
        rx={7}
        fill="#ffffff"
      />
      {heart(cx - 232, -2, 18, "#f7a8c4", 0.9)}
      {heart(cx + 232, -2, 18, "#f7a8c4", 0.9)}
      <circle cx={cx} cy={cy} r={158} fill="#ffffff" opacity={0.96} />
      <circle cx={cx} cy={cy} r={134} fill="url(#kitty-room-sky)" />
      <ellipse
        cx={cx - 44}
        cy={cy - 26}
        rx={54}
        ry={22}
        fill="#ffffff"
        opacity={0.55}
      />
      <ellipse
        cx={cx + 52}
        cy={cy + 18}
        rx={44}
        ry={18}
        fill="#ffffff"
        opacity={0.4}
      />
      {sparkle(cx + 6, cy - 52, 22, 0.9)}
      {sparkle(cx - 62, cy + 34, 16, 0.7)}
      <rect
        x={cx - 5}
        y={cy - 134}
        width={10}
        height={268}
        rx={5}
        fill="#ffffff"
      />
      <rect
        x={cx - 134}
        y={cy - 5}
        width={268}
        height={10}
        rx={5}
        fill="#ffffff"
      />
      <circle
        cx={cx}
        cy={cy}
        r={146}
        fill="none"
        stroke="#fbd9e6"
        strokeWidth={16}
      />
      {/* curtains hug the ring and stop above the reading zone */}
      {[-1, 1].map(panel)}
      {/* the valance ties the rod, the panels and the wall into one window */}
      <path d={valance} fill="url(#kitty-room-curtain)" />
      {[0, 1, 2, 3, 4].map((index) => (
        <circle
          key={`tassel-${index}`}
          cx={cx + 182 - index * 91}
          cy={62}
          r={6}
          fill="#f472b6"
          opacity={0.75}
        />
      ))}
    </g>
  );
}

/** Soft armchair on the left of the rug, heart cushion included. */
function Seat() {
  return (
    <g data-room-part="seat" data-room-detail="true">
      <ellipse
        cx={392}
        cy={858}
        rx={176}
        ry={26}
        fill="#c9628f"
        opacity={0.1}
      />
      <path
        d="M246 700 C238 596 268 540 392 540 C516 540 546 596 538 700 L538 806 L246 806 Z"
        fill="url(#kitty-room-chair)"
        stroke="#f6c0d6"
        strokeWidth={3}
      />
      <ellipse cx={268} cy={712} rx={40} ry={62} fill="#ffd0de" />
      <ellipse cx={516} cy={712} rx={40} ry={62} fill="#ffd0de" />
      <rect x={252} y={690} width={280} height={86} rx={34} fill="#ffe3ee" />
      <rect x={262} y={800} width={26} height={44} rx={12} fill="#e9b7a6" />
      <rect x={496} y={800} width={26} height={44} rx={12} fill="#e9b7a6" />
      {heart(392, 646, 62, "#fff6fa", 1)}
      <path
        d="M392 672 C356 646 362 616 392 630 C422 616 428 646 392 672 Z"
        fill="none"
        stroke="#f7a8c4"
        strokeWidth={4}
      />
    </g>
  );
}

/** Small round table with a book stack and tea — the room's "story time" prop. */
function Table() {
  return (
    // The prop lives in the floor band: on a phone it is the only furniture the
    // portrait crop shows, on a desktop it peeks out from under the book. The
    // 100 unit drop keeps even the steam below the paragraph box, so nothing
    // busy ever sits behind the words (asserted by the themes suite).
    <g
      data-room-part="table"
      data-room-detail="true"
      transform="translate(0 100)"
    >
      <ellipse
        cx={812}
        cy={864}
        rx={132}
        ry={22}
        fill="#c9628f"
        opacity={0.1}
      />
      <rect x={796} y={742} width={32} height={96} rx={14} fill="#f3cddd" />
      <ellipse cx={812} cy={840} rx={84} ry={18} fill="#f0bcd2" />
      <ellipse cx={812} cy={730} rx={128} ry={30} fill="#ffffff" />
      <ellipse
        cx={812}
        cy={722}
        rx={128}
        ry={30}
        fill="url(#kitty-room-table)"
      />
      {/* two books lying flat, slightly offset */}
      <rect x={712} y={690} width={112} height={16} rx={7} fill="#e7d7f7" />
      <rect x={722} y={676} width={96} height={15} rx={7} fill="#fbe3c7" />
      <rect x={726} y={676} width={9} height={15} rx={4} fill="#fffdf8" />
      {/* teacup on its saucer with two steam curls */}
      <ellipse cx={886} cy={708} rx={38} ry={10} fill="#fbd9e6" />
      <path
        d="M868 704 C868 688 904 688 904 704 C904 714 868 714 868 704 Z"
        fill="#fff6fa"
        stroke="#f7a8c4"
        strokeWidth={3}
      />
      <path
        d="M904 696 C918 694 918 708 904 708"
        fill="none"
        stroke="#f7a8c4"
        strokeWidth={4}
        strokeLinecap="round"
      />
      <path
        d="M876 682 C868 672 884 666 876 654"
        fill="none"
        stroke="#f7a8c4"
        strokeWidth={4}
        strokeLinecap="round"
        opacity={0.55}
      />
      <path
        d="M894 684 C886 674 902 668 894 658"
        fill="none"
        stroke="#f7a8c4"
        strokeWidth={4}
        strokeLinecap="round"
        opacity={0.4}
      />
    </g>
  );
}

/** The same room reduced to the 58px swatch used by the world picker. */
export function KittyRoomMark() {
  const rows = [
    [
      [7, 10, "#f7a8c4"],
      [10, 13, "#fbe3c7"],
      [13, 8, "#e7d7f7"],
      [16, 12, "#cfe9de"],
    ],
    [
      [7, 9, "#ffd0de"],
      [10, 12, "#f9bfd4"],
      [13, 7, "#fbe3c7"],
      [16, 11, "#dcc9f0"],
    ],
  ] as const;
  return (
    <svg
      data-room-mark="kitty-library"
      viewBox="0 0 58 58"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="kitty-mark-wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff2f8" />
          <stop offset="1" stopColor="#f9c6db" />
        </linearGradient>
      </defs>
      <rect x={0} y={0} width={58} height={58} fill="url(#kitty-mark-wall)" />
      <rect x={0} y={44} width={58} height={14} fill="#fff3e6" />
      <rect x={4} y={12} width={17} height={34} rx={5} fill="#ffffff" />
      {rows.map((row, rowIndex) =>
        row.map(([x, h, fill]) => (
          <rect
            key={`book-${rowIndex}-${x}`}
            x={x}
            y={29 - (h as number) + rowIndex * 15}
            width={3}
            height={h as number}
            rx={1.4}
            fill={fill as string}
          />
        )),
      )}
      <rect x={4} y={29} width={17} height={2.4} rx={1.2} fill="#fbd9e6" />
      <rect x={4} y={44} width={17} height={2.4} rx={1.2} fill="#fbd9e6" />
      <circle cx={40} cy={20} r={12} fill="#ffffff" />
      <circle cx={40} cy={20} r={9} fill="#f2f8ff" />
      <rect x={39.2} y={11} width={1.6} height={18} rx={0.8} fill="#ffffff" />
      <rect x={31} y={19.2} width={18} height={1.6} rx={0.8} fill="#ffffff" />
      <path
        d="M50 8 C45 16 47 26 51 33 L56 33 C57 22 56 14 55 8 Z"
        fill="#f7a8c4"
        opacity={0.9}
      />
      {heart(14, 50, 9, "#f7a8c4", 0.85)}
      {sparkle(48, 44, 8, 0.8)}
      {sparkle(30, 9, 6, 0.7)}
    </svg>
  );
}

export function KittyRoom() {
  return (
    <svg
      className={styles.room}
      data-room="kitty-library"
      viewBox="0 0 1600 900"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="kitty-room-wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff2f8" />
          <stop offset="0.52" stopColor="#ffd9e6" />
          <stop offset="1" stopColor="#f9c6db" />
        </linearGradient>
        <linearGradient id="kitty-room-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff3e6" />
          <stop offset="1" stopColor="#f7dfd0" />
        </linearGradient>
        <linearGradient id="kitty-room-shelf" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#fff0f6" />
        </linearGradient>
        <linearGradient id="kitty-room-curtain" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fbd0e0" />
          <stop offset="1" stopColor="#f7a8c4" />
        </linearGradient>
        <linearGradient id="kitty-room-chair" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd0de" />
          <stop offset="1" stopColor="#f8b6cd" />
        </linearGradient>
        <linearGradient id="kitty-room-table" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#ffe6f0" />
        </linearGradient>
        <radialGradient id="kitty-room-sky" cx="0.5" cy="0.35" r="0.75">
          <stop offset="0" stopColor="#f2f8ff" />
          <stop offset="0.6" stopColor="#ffe9f4" />
          <stop offset="1" stopColor="#ffd6e8" />
        </radialGradient>
        <radialGradient id="kitty-room-glow" cx="0.5" cy="0.2" r="0.62">
          <stop offset="0" stopColor="#fff8ec" stopOpacity="0.85" />
          <stop offset="0.55" stopColor="#fff1f7" stopOpacity="0.35" />
          <stop offset="1" stopColor="#fff1f7" stopOpacity="0" />
        </radialGradient>
      </defs>

      <g data-room-part="wall">
        <rect
          x={0}
          y={0}
          width={1600}
          height={742}
          fill="url(#kitty-room-wall)"
        />
        {/* two quiet cream panels frame the reading zone */}
        <rect
          x={300}
          y={44}
          width={1000}
          height={654}
          rx={40}
          fill="#fff0f6"
          opacity={0.5}
        />
        <rect
          x={330}
          y={70}
          width={940}
          height={602}
          rx={32}
          fill="none"
          stroke="#fbd9e6"
          strokeWidth={3}
        />
        <rect x={0} y={640} width={1600} height={102} fill="#ffe9f1" />
        <rect x={0} y={636} width={1600} height={7} rx={3} fill="#f9bfd4" />
      </g>

      <g data-room-part="floor">
        <rect
          x={0}
          y={742}
          width={1600}
          height={158}
          fill="url(#kitty-room-floor)"
        />
        <ellipse
          cx={800}
          cy={838}
          rx={600}
          ry={84}
          fill="#fbd5e5"
          opacity={0.85}
        />
        <ellipse
          cx={800}
          cy={838}
          rx={540}
          ry={68}
          fill="#ffe3ee"
          opacity={0.9}
        />
        <ellipse
          cx={800}
          cy={838}
          rx={500}
          ry={54}
          fill="none"
          stroke="#f7a8c4"
          strokeWidth={5}
          strokeDasharray="4 22"
          strokeLinecap="round"
          opacity={0.7}
        />
        {heart(560, 852, 22, "#f7a8c4", 0.5)}
        {heart(1044, 830, 18, "#f7a8c4", 0.45)}
      </g>

      <g data-room-part="light">
        <rect
          x={0}
          y={0}
          width={1600}
          height={900}
          fill="url(#kitty-room-glow)"
        />
        <path d="M690 250 L520 742 L700 742 Z" fill="#fffaf2" opacity={0.22} />
        <path d="M910 250 L1080 742 L900 742 Z" fill="#fffaf2" opacity={0.18} />
      </g>

      <Window />

      {/* bow garland swagged along the top band, clear of the window */}
      <g data-room-part="garland">
        <path
          d="M40 26 C220 128 420 128 560 34"
          fill="none"
          stroke="#f7a8c4"
          strokeWidth={4}
          strokeLinecap="round"
          opacity={0.8}
        />
        <path
          d="M1040 34 C1180 128 1380 128 1560 26"
          fill="none"
          stroke="#f7a8c4"
          strokeWidth={4}
          strokeLinecap="round"
          opacity={0.8}
        />
      </g>
      <g data-room-part="garland-bows">
        {[130, 250, 370, 480].map((x, index) => (
          <g key={`bow-left-${x}`}>
            {bow(x, 78 + index * 10, 30, index % 2 ? "#fbc7da" : "#f472b6")}
          </g>
        ))}
        {[1120, 1230, 1350, 1470].map((x, index) => (
          <g key={`bow-right-${x}`}>
            {bow(x, 78 + index * 10, 30, index % 2 ? "#f472b6" : "#fbc7da")}
          </g>
        ))}
      </g>

      <Shelf x={58} />
      <Shelf x={1346} />

      <Seat />
      <Table />

      {/* a few floating hearts and sparkles keep the wall alive without noise */}
      <g data-room-part="sparks">
        {[
          [372, 196, 26, 0.5],
          [1226, 240, 22, 0.45],
          [252, 402, 18, 0.4],
          [1348, 430, 20, 0.4],
          [640, 372, 16, 0.35],
          [968, 356, 18, 0.35],
        ].map(([x, y, size, opacity]) => (
          <g key={`spark-heart-${x}`}>
            {heart(x, y, size, "#f7a8c4", opacity)}
          </g>
        ))}
        {[
          [430, 120, 20, 0.75],
          [1180, 150, 16, 0.65],
          [300, 300, 14, 0.55],
          [1300, 330, 16, 0.5],
          [700, 470, 14, 0.4],
          [900, 520, 12, 0.35],
          [520, 620, 12, 0.3],
          [1080, 640, 12, 0.3],
        ].map(([x, y, size, opacity]) => (
          <g key={`spark-star-${x}`}>{sparkle(x, y, size, opacity)}</g>
        ))}
      </g>
    </svg>
  );
}
