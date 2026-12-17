/* eslint-disable @next/next/no-img-element */

const GROUPS_PER_PAGE = 3;

// The space for a note on the 794px wide page, see .photo-group in globals.css.
const NOTE_HEIGHT = 325;
const NOTE_WIDTH = 350;
const LINE_HEIGHT = 1.4;

const getColumnCount = (imageCount) => {
  if (imageCount <= 1) return 1;
  if (imageCount <= 4) return 2;
  return imageCount <= 9 ? 3 : 4;
};

// The largest size at which the whole note fits beside its photos.
const getNoteFontSize = (note, width) =>
  [18, 16, 14, 12, 10].find((size) => {
    const lineLength = Math.floor(width / (size * 0.62));
    const lineCount = note
      .split("\n")
      .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / lineLength)), 0);
    return lineCount * size * LINE_HEIGHT <= NOTE_HEIGHT;
  }) || 9;

/** Photo pages of a final bill: each group has its photos left, its note right. */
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
            <div
              className="photo-group-note"
              style={{
                fontSize: getNoteFontSize(
                  note,
                  images.length ? NOTE_WIDTH : NOTE_WIDTH * 2,
                ),
              }}
            >
              {note.trim()}
            </div>
          </div>
        );
      })}
    </section>
  ));
}
