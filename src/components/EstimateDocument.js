"use client";

/* eslint-disable @next/next/no-img-element */
import BillTemplate from "@/components/BillTemplate";

export const ITEMS_PER_PAGE = 23;

export function paginateEstimateItems(items) {
  const pages = [];
  for (let index = 0; index < items.length; index += ITEMS_PER_PAGE) {
    pages.push(items.slice(index, index + ITEMS_PER_PAGE));
  }
  return pages.length ? pages : [[]];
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
  const itemPages = paginateEstimateItems(estimate.items || []);
  const images = preparedImages || estimate.images || [];
  const imageLayout = getImageGridLayout(images.length);

  return (
    <div className={isPdf ? "pdf-document" : "print-document"}>
      {itemPages.map((items, pageIndex) => (
        <BillTemplate
          key={`bill-${pageIndex}`}
          customerName={estimate.customerName}
          address={estimate.address}
          estimateNumber={estimate.estimateNumber}
          date={estimate.date}
          items={items}
          startIndex={pageIndex * ITEMS_PER_PAGE}
          grandTotal={estimate.grandTotal}
          data-pdf-page={isPdf ? "bill" : undefined}
        />
      ))}

      {images.length ? (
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
                key={
                  preparedImages
                    ? `prepared-${index}`
                    : image.storagePath || image.imageUrl || `image-${index}`
                }
              >
                <img
                  src={preparedImages ? image : image.imageUrl}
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
