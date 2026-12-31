import { SketchStrokes } from "@/components/SketchPad";
import { SKETCH_HEIGHT, SKETCH_WIDTH } from "@/lib/follow-ups";
import { formatDate } from "@/lib/format";

// Positions on the 794x1123 page, the same size as the bill.
const CONTENT_WIDTH = 730;
const BOTTOM = 1091;
const PRODUCTS_TOP = 262;
const TABLE_HEADER = 30;
const ROW_HEIGHT = 24;
const MIN_ROWS = 6;
// The "Sketch" label and the space around it.
const SKETCH_GAP = 40;

/**
 * The printed A4 sheet of a follow up: the details, the products and the sketch,
 * always on one page. It is a "bill-template", so it prints like the bill.
 */
export default function FollowUpDocument({ followUp, isPdf = false }) {
  const products = followUp.products.filter((product) => product.trim());
  // A long list is printed in two columns, to leave room for the sketch.
  const columns = products.length > 12 ? 2 : 1;
  const rows = Math.max(MIN_ROWS, Math.ceil(products.length / columns));

  const sketchTop = PRODUCTS_TOP + TABLE_HEADER + rows * ROW_HEIGHT + SKETCH_GAP;
  const sketchHeight = Math.min(
    BOTTOM - sketchTop,
    (CONTENT_WIDTH * SKETCH_HEIGHT) / SKETCH_WIDTH,
  );
  const sketchWidth = (sketchHeight * SKETCH_WIDTH) / SKETCH_HEIGHT;

  return (
    <div className={isPdf ? "pdf-document" : "print-document"}>
      <section className="bill-template follow-sheet" aria-label="Follow up">
        <div className="follow-sheet-title">
          <strong>Follow Up</strong>
          <span>{followUp.type === "online" ? "Online" : "Shop"}</span>
        </div>

        <div className="follow-sheet-field is-name">
          <b>Customer name</b>
          <span>{followUp.customerName}</span>
        </div>
        <div className="follow-sheet-field is-date">
          <b>Date</b>
          <span>{formatDate(followUp.date)}</span>
        </div>
        <div className="follow-sheet-field is-address">
          <b>Address</b>
          <span>{followUp.address}</span>
        </div>
        <div className="follow-sheet-field is-follow-date">
          <b>Follow Up date</b>
          <span>{formatDate(followUp.followUpDate)}</span>
        </div>

        <div className="follow-sheet-field is-phone">
          <b>Mobile no.</b>
          <span>{followUp.customerPhone}</span>
        </div>

        <div className="follow-sheet-products" style={{ top: PRODUCTS_TOP }}>
          {Array.from({ length: columns }, (_, column) => (
            <div key={column}>
              <div className="follow-sheet-row is-head">
                <span>No.</span>
                <span>Product</span>
              </div>
              {Array.from({ length: rows }, (_, row) => {
                const index = column * rows + row;
                return (
                  <div className="follow-sheet-row" key={row}>
                    <span>{products[index] ? index + 1 : ""}</span>
                    <span>{products[index]}</span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        <div className="follow-sheet-label" style={{ top: sketchTop - 28 }}>
          Sketch
        </div>
        <div className="follow-sheet-sketch" style={{ top: sketchTop, height: sketchHeight }}>
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width={sketchWidth}
            height={sketchHeight}
            viewBox={`0 0 ${SKETCH_WIDTH} ${SKETCH_HEIGHT}`}
          >
            <SketchStrokes strokes={followUp.sketch} />
          </svg>
        </div>
      </section>
    </div>
  );
}
