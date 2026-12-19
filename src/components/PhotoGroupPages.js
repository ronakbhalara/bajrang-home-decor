/* eslint-disable @next/next/no-img-element */

const GROUPS_PER_PAGE = 3;

// The space for text in a note box on the 794px wide page, without its border,
// padding and bullets. See .photo-group in globals.css.
const NOTE_HEIGHT = 280;
const NOTE_WIDTH = 295;
const WIDE_NOTE_WIDTH = 670;
const LINE_HEIGHT = 1.5;

// Every line of a note is a bullet point. Bullets typed by hand are dropped, so
// they are not printed twice.
const getNoteLines = (note) =>
  note
    .split("\n")
    .map((line) => line.replace(/^\s*(?:[•●▪*]|[-–]\s)\s*/, "").trim())
    .filter(Boolean);

const getColumnCount = (imageCount) => {
  if (imageCount <= 1) return 1;
  if (imageCount <= 4) return 2;
  return imageCount <= 9 ? 3 : 4;
};

// The largest size at which the whole note fits beside its photos.
const getNoteFontSize = (lines, width) =>
  [18, 16, 14, 12, 10, 9, 8].find((size) => {
    const lineLength = Math.floor(width / (size * 0.62));
    const lineCount = lines.reduce(
      (sum, line) => sum + Math.ceil(line.length / lineLength),
      0,
    );
    return lineCount * size * LINE_HEIGHT <= NOTE_HEIGHT;
  }) || 7;

/**
 * Photo pages of a final bill: each group has its photos on the left, its note
 * in a box on the right and a line below.
 */
export default function PhotoGroupPages({ groups }) {
  const pages = [];
  for (let index = 0; index < groups.length; index += GROUPS_PER_PAGE) {
    pages.push(groups.slice(index, index + GROUPS_PER_PAGE));
  }

  return pages.map((pageGroups) => (
    <section
      className="estimate-image-page photo-group-page"
      key={pageGroups[0].id}
    >
      {pageGroups.map(({ id, images, note }) => {
        const columns = getColumnCount(images.length);
        const rows = Math.ceil(images.length / columns);
        const noteLines = getNoteLines(note);
        return (
          <div className="photo-group" key={id}>
            {images.length ? (
              <div
                className="photo-group-images"
                style={{
                  gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
                  // Two photos side by side need only half the height.
                  height: `${Math.min(1, rows / columns) * 100}%`,
                }}
              >
                {images.map((image, index) => (
                  <div className="estimate-image-cell" key={image.storagePath || index}>
                    <img src={image.imageUrl} alt="" />
                  </div>
                ))}
              </div>
            ) : null}
            {noteLines.length ? (
              <ul
                className="photo-group-note"
                style={{
                  fontSize: getNoteFontSize(
                    noteLines,
                    images.length ? NOTE_WIDTH : WIDE_NOTE_WIDTH,
                  ),
                }}
              >
                {noteLines.map((line, index) => (
                  <li key={index}>
                    <span>•</span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        );
      })}
    </section>
  ));
}
