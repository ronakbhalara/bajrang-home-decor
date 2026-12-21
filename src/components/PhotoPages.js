/* eslint-disable @next/next/no-img-element */

// A page has room for five photos, so they print large. A page with fewer keeps
// the same row size.
const MAX_ROWS = 5;
const MIN_ROWS = 5;

// The space for text in a note on the 794px wide page with five rows, without
// padding and bullets. See .photo-page in globals.css.
const ROW_HEIGHT = 205;
const ROW_GAP = 10;
const NOTE_PADDING = 20;
const NOTE_WIDTH = 315;
const LINE_HEIGHT = 1.4;

// Every line of a note is a bullet point. Bullets typed by hand are dropped, so
// they are not printed twice.
const getNoteLines = (note) =>
  note
    .split("\n")
    .map((line) => line.replace(/^\s*(?:[•●▪*]|[-–]\s)\s*/, "").trim())
    .filter(Boolean);

const getNoteHeight = (lines, fontSize) => {
  const lineLength = Math.floor(NOTE_WIDTH / (fontSize * 0.62));
  const lineCount = lines.reduce(
    (sum, line) => sum + Math.ceil(line.length / lineLength),
    0,
  );
  return lineCount * fontSize * LINE_HEIGHT;
};

// The largest readable size at which the note fits in its row. A note that is
// too long for that gets the height of several rows.
const getNoteSize = (lines) => {
  for (let span = 1; span <= MAX_ROWS; span += 1) {
    const height = span * (ROW_HEIGHT + ROW_GAP) - ROW_GAP - NOTE_PADDING;
    const fontSize = [17, 15, 13, 11].find(
      (size) => getNoteHeight(lines, size) <= height,
    );
    if (fontSize) return { span, fontSize };
  }
  return { span: MAX_ROWS, fontSize: 8 };
};

const paginate = (photos) => {
  const pages = [];
  photos.forEach(({ id, images, note }) => {
    const lines = getNoteLines(note);
    const row = { id, image: images[0], lines, ...getNoteSize(lines) };
    const page = pages.at(-1);
    if (page && page.rowCount + row.span <= MAX_ROWS) {
      page.rows.push(row);
      page.rowCount += row.span;
    } else {
      pages.push({ rows: [row], rowCount: row.span });
    }
  });
  return pages;
};

/** Photo pages of a final bill: each photo on the left, its note on the right. */
export default function PhotoPages({ photos }) {
  return paginate(photos).map(({ rows, rowCount }) => (
    <section
      className="estimate-image-page photo-page"
      key={rows[0].id}
      style={{
        gridTemplateRows: `repeat(${Math.max(MIN_ROWS, rowCount)}, minmax(0, 1fr))`,
      }}
    >
      {rows.map(({ id, image, lines, span, fontSize }) => (
        <div className="photo-row" key={id} style={{ gridRow: `span ${span}` }}>
          <div className="estimate-image-cell">
            {image ? <img src={image.imageUrl} alt="" /> : null}
          </div>
          <ul className="photo-row-note" style={{ fontSize }}>
            {lines.map((line, index) => (
              <li key={index}>
                <span>•</span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  ));
}
