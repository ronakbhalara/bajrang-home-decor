"use client";

/* eslint-disable @next/next/no-img-element */
import BillTemplate, { ROW_COUNT } from "@/components/BillTemplate";
import PhotoPages from "@/components/PhotoPages";
import {
  calculatePayable,
  getBillRows,
  getBillSummary,
  getVisibleItems,
} from "@/lib/format";
import { groupPhotos, splitPhotoGroups } from "@/lib/photo-groups";

// The last page also needs room for the summary lines.
function paginateRows(rows, summaryLength) {
  const pages = [[]];
  rows.forEach((row) => {
    let page = pages.at(-1);
    // A room name never stands alone at the bottom of a page.
    const isFull =
      page.length >= (row.type === "heading" ? ROW_COUNT - 1 : ROW_COUNT);
    if (isFull) {
      page = [];
      pages.push(page);
    }
    page.push(row);
  });
  if (pages.at(-1).length + summaryLength > ROW_COUNT) pages.push([]);
  return pages;
}

const getImageGridLayout = (count) => {
  if (count <= 1) {
    return { columns: 1, rows: 1, wideIndex: -1 };
  }
  if (count === 2) {
    return { columns: 1, rows: 2, wideIndex: -1 };
  }
  if (count === 3) {
    return { columns: 2, rows: 2, wideIndex: 0 };
  }
  if (count === 4) {
    return { columns: 2, rows: 2, wideIndex: -1 };
  }
  if (count === 5) {
    return { columns: 2, rows: 3, wideIndex: 4 };
  }
  if (count === 6) {
    return { columns: 3, rows: 2, wideIndex: -1 };
  }
  if (count === 7) {
    return { columns: 4, rows: 2, wideIndex: -1 };
  }
  return { columns: 4, rows: Math.ceil(count / 4), wideIndex: -1 };
};

export default function EstimateDocument({
  estimate,
  preparedImages = null,
  isPdf = false,
}) {
  const summary = getBillSummary(estimate);
  const items = getVisibleItems(estimate.items || [], estimate.isFinalBill);
  const pages = paginateRows(getBillRows(items), summary.length);
  const images = (estimate.images || []).map((image, index) =>
    preparedImages ? { ...image, imageUrl: preparedImages[index] } : image,
  );
  // A final bill without any amount has an empty total, to be written by hand.
  const total =
    estimate.isFinalBill && !estimate.grandTotal
      ? null
      : calculatePayable(estimate);
  const imageLayout = getImageGridLayout(images.length);
  const split = splitPhotoGroups({ ...estimate, images });

  return (
    <div className={isPdf ? "pdf-document" : "print-document"}>
      {pages.map((rows, pageIndex) => (
        <BillTemplate
          key={`bill-${pageIndex}`}
          customerName={estimate.customerName}
          customerPhone={estimate.customerPhone}
          address={estimate.address}
          estimateNumber={estimate.estimateNumber}
          date={estimate.date}
          rows={rows}
          summary={pageIndex === pages.length - 1 ? summary : []}
          total={total}
          isFinalBill={estimate.isFinalBill}
          data-pdf-page={isPdf ? "bill" : undefined}
        />
      ))}

      {estimate.isFinalBill ? (
        <PhotoPages photos={groupPhotos(split.photoGroups, split.images)} />
      ) : null}

      {images.length && !estimate.isFinalBill ? (
        <section
          className="estimate-image-page"
          data-pdf-page={isPdf ? "image" : undefined}
        >
          <div
            className="estimate-image-grid"
            style={{
              gridTemplateColumns: `repeat(${imageLayout.columns}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${imageLayout.rows}, minmax(0, 1fr))`,
            }}
          >
            {images.map((image, index) => (
              <div
                className={`estimate-image-cell ${
                  index === imageLayout.wideIndex ? "is-wide" : ""
                }`}
                key={image.storagePath || `image-${index}`}
              >
                <img
                  src={image.imageUrl}
                  alt={`Estimate attachment ${index + 1}`}
                />
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
