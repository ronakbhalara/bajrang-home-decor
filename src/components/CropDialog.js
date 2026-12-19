"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";

// Everything is a fraction of the photo, so it does not depend on its size.
const FULL_PHOTO = { left: 0, top: 0, right: 1, bottom: 1 };
const MIN_SIZE = 0.1;
const KEY_STEP = 0.02;

const HANDLES = [
  { name: "top left corner", x: "left", y: "top" },
  { name: "top edge", y: "top" },
  { name: "top right corner", x: "right", y: "top" },
  { name: "right edge", x: "right" },
  { name: "bottom right corner", x: "right", y: "bottom" },
  { name: "bottom edge", y: "bottom" },
  { name: "bottom left corner", x: "left", y: "bottom" },
  { name: "left edge", x: "left" },
];

const ARROWS = {
  ArrowLeft: [-KEY_STEP, 0],
  ArrowRight: [KEY_STEP, 0],
  ArrowUp: [0, -KEY_STEP],
  ArrowDown: [0, KEY_STEP],
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Without a handle the whole frame moves.
const moveFrame = (frame, handle, dx, dy) => {
  if (!handle) {
    const x = clamp(dx, -frame.left, 1 - frame.right);
    const y = clamp(dy, -frame.top, 1 - frame.bottom);
    return {
      left: frame.left + x,
      right: frame.right + x,
      top: frame.top + y,
      bottom: frame.bottom + y,
    };
  }

  const next = { ...frame };
  if (handle.x === "left") {
    next.left = clamp(frame.left + dx, 0, frame.right - MIN_SIZE);
  } else if (handle.x === "right") {
    next.right = clamp(frame.right + dx, frame.left + MIN_SIZE, 1);
  }
  if (handle.y === "top") {
    next.top = clamp(frame.top + dy, 0, frame.bottom - MIN_SIZE);
  } else if (handle.y === "bottom") {
    next.bottom = clamp(frame.bottom + dy, frame.top + MIN_SIZE, 1);
  }
  return next;
};

const isFullPhoto = (frame) =>
  Object.keys(FULL_PHOTO).every((side) => frame[side] === FULL_PHOTO[side]);

const percent = (value) => `${value * 100}%`;

/**
 * Asks which part of a photo to add. `onDone` gets that part, or null for the
 * full photo; with `addRest`, the photos after it are added in full as well.
 */
export default function CropDialog({
  url,
  position,
  total,
  onDone,
  onSkip,
}) {
  const dialogRef = useRef(null);
  const addButtonRef = useRef(null);
  const photoRef = useRef(null);
  const dragRef = useRef(null);
  const [frame, setFrame] = useState(FULL_PHOTO);
  // The newest frame. A quick second drag can start before React has drawn the
  // result of the first one.
  const frameRef = useRef(FULL_PHOTO);
  const isFull = isFullPhoto(frame);
  const remaining = total - position;

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    addButtonRef.current.focus();
    return () => dialog.close();
  }, []);

  const updateFrame = (next) => {
    frameRef.current = next;
    setFrame(next);
  };

  const getCrop = () =>
    isFullPhoto(frameRef.current) ? null : frameRef.current;

  const startDrag = (event, handle) => {
    // A second finger must not take over the drag.
    if (event.button !== 0 || dragRef.current) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      handle,
      frame: frameRef.current,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    };
  };

  const drag = (event) => {
    const start = dragRef.current;
    if (start?.pointerId !== event.pointerId) return;
    const { width, height } = photoRef.current.getBoundingClientRect();
    updateFrame(
      moveFrame(
        start.frame,
        start.handle,
        (event.clientX - start.x) / width,
        (event.clientY - start.y) / height,
      ),
    );
  };

  // Comes after a release, and also when the browser takes the pointer away.
  const endDrag = (event) => {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  };

  const handleKeyDown = (event, handle) => {
    const arrow = ARROWS[event.key];
    if (!arrow) return;
    event.preventDefault();
    updateFrame(moveFrame(frameRef.current, handle, ...arrow));
  };

  return (
    <dialog
      ref={dialogRef}
      className="camera-dialog crop-dialog"
      aria-label="Crop photo"
      onCancel={(event) => {
        event.preventDefault();
        onSkip();
      }}
    >
      <p>
        {total > 1 ? <strong>{`Photo ${position} of ${total}. `}</strong> : null}
        Drag the corners to crop, or add the full photo.
      </p>

      <div className="crop-photo" ref={photoRef}>
        {/* A photo that cannot be opened is reported when it is added. */}
        <img src={url} alt="" draggable={false} onError={() => onDone(null)} />
        <div className="crop-shade">
          <div
            style={{
              left: percent(frame.left),
              top: percent(frame.top),
              width: percent(frame.right - frame.left),
              height: percent(frame.bottom - frame.top),
            }}
          />
        </div>
        <div
          className="crop-frame"
          style={{
            left: percent(frame.left),
            top: percent(frame.top),
            width: percent(frame.right - frame.left),
            height: percent(frame.bottom - frame.top),
          }}
          onPointerDown={(event) => startDrag(event, null)}
          onPointerMove={drag}
          // The last move may be missing, so the release sets the frame too.
          onPointerUp={drag}
          onLostPointerCapture={endDrag}
        >
          {HANDLES.map((handle) => (
            <button
              type="button"
              key={handle.name}
              className={`crop-handle${handle.x && handle.y ? "" : " is-edge"}`}
              style={{
                left: { left: "0%", right: "100%" }[handle.x] || "50%",
                top: { top: "0%", bottom: "100%" }[handle.y] || "50%",
                cursor: !handle.x
                  ? "ns-resize"
                  : !handle.y
                    ? "ew-resize"
                    : (handle.x === "left") === (handle.y === "top")
                      ? "nwse-resize"
                      : "nesw-resize",
              }}
              aria-label={`Move ${handle.name} with the arrow keys`}
              onPointerDown={(event) => startDrag(event, handle)}
              onKeyDown={(event) => handleKeyDown(event, handle)}
            />
          ))}
        </div>
      </div>

      <div className="camera-actions">
        <button type="button" className="button secondary" onClick={onSkip}>
          {total > 1 ? "Skip photo" : "Cancel"}
        </button>
        <button
          type="button"
          className="button secondary"
          onClick={() => updateFrame(FULL_PHOTO)}
          disabled={isFull}
        >
          Reset
        </button>
        {remaining > 0 ? (
          <button
            type="button"
            className="button secondary"
            onClick={() => onDone(getCrop(), { addRest: true })}
          >
            {`Add all ${remaining + 1}`}
          </button>
        ) : null}
        <button
          ref={addButtonRef}
          type="button"
          className="button primary"
          onClick={() => onDone(getCrop())}
        >
          {isFull ? "Add full photo" : "Crop and add"}
        </button>
      </div>
    </dialog>
  );
}
