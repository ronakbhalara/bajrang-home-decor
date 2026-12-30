"use client";

import { useRef, useState } from "react";
import { Eraser, Minus, Pencil, Square, Trash2, Undo2 } from "lucide-react";
import { SKETCH_HEIGHT, SKETCH_WIDTH } from "@/lib/follow-ups";

const TOOLS = [
  { id: "pen", label: "Pen", icon: Pencil },
  { id: "line", label: "Line", icon: Minus },
  { id: "box", label: "Box", icon: Square },
  { id: "eraser", label: "Eraser", icon: Eraser },
];
const COLORS = [
  { value: "#000000", label: "Black" },
  { value: "#bf3617", label: "Red" },
  { value: "#0c5675", label: "Blue" },
];
// Keeps a saved drawing well within what one database document can hold.
const MAX_STROKES = 1500;
const MAX_PATH_LENGTH = 6000;

export function SketchStrokes({ strokes }) {
  return strokes.map(({ d, color, width }, index) => (
    <path
      key={index}
      d={d}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ));
}

const getPath = (tool, start, end) =>
  tool === "box"
    ? `M${start.x} ${start.y}L${end.x} ${start.y}L${end.x} ${end.y}L${start.x} ${end.y}Z`
    : `M${start.x} ${start.y}L${end.x} ${end.y}`;

// Draw with a finger, a stylus or the mouse.
export default function SketchPad({ strokes, onChange }) {
  const [tool, setTool] = useState("pen");
  const [color, setColor] = useState(COLORS[0].value);
  // The stroke being drawn, before the pointer is lifted.
  const [draft, setDraft] = useState(null);
  const drawingRef = useRef(null);

  const getPoint = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const clamp = (value, max) => Math.min(max, Math.max(0, Math.round(value)));
    return {
      x: clamp(((event.clientX - rect.left) / rect.width) * SKETCH_WIDTH, SKETCH_WIDTH),
      y: clamp(((event.clientY - rect.top) / rect.height) * SKETCH_HEIGHT, SKETCH_HEIGHT),
    };
  };

  const start = (event) => {
    if (event.button !== 0 || drawingRef.current) return;
    if (strokes.length >= MAX_STROKES) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = getPoint(event);
    const stroke = {
      // A dot, until the pointer moves.
      d: `M${point.x} ${point.y}L${point.x} ${point.y}`,
      color: tool === "eraser" ? "#ffffff" : color,
      width: tool === "eraser" ? 26 : 3,
    };
    drawingRef.current = { pointerId: event.pointerId, start: point, last: point, stroke };
    setDraft(stroke);
  };

  const move = (event) => {
    const drawing = drawingRef.current;
    if (!drawing || drawing.pointerId !== event.pointerId) return;
    const point = getPoint(event);
    if (tool === "line" || tool === "box") {
      drawing.stroke = { ...drawing.stroke, d: getPath(tool, drawing.start, point) };
    } else {
      // Points very close to the last one add nothing to the shape.
      if (Math.hypot(point.x - drawing.last.x, point.y - drawing.last.y) < 3) return;
      if (drawing.stroke.d.length > MAX_PATH_LENGTH) return;
      drawing.last = point;
      drawing.stroke = { ...drawing.stroke, d: `${drawing.stroke.d}L${point.x} ${point.y}` };
    }
    setDraft(drawing.stroke);
  };

  const finish = (event) => {
    const drawing = drawingRef.current;
    if (!drawing || drawing.pointerId !== event.pointerId) return;
    drawingRef.current = null;
    setDraft(null);
    onChange([...strokes, drawing.stroke]);
  };

  return (
    <div className="sketch-pad">
      <div className="sketch-tools" role="toolbar" aria-label="Drawing tools">
        {TOOLS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className="sketch-tool"
            aria-pressed={tool === id}
            onClick={() => setTool(id)}
          >
            <Icon size={18} aria-hidden="true" />
            {label}
          </button>
        ))}
        <span className="sketch-colors">
          {COLORS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              className="sketch-color"
              style={{ background: value }}
              aria-label={label}
              aria-pressed={color === value}
              onClick={() => setColor(value)}
            />
          ))}
        </span>
        <button
          type="button"
          className="sketch-tool"
          onClick={() => onChange(strokes.slice(0, -1))}
          disabled={!strokes.length}
        >
          <Undo2 size={18} aria-hidden="true" />
          Undo
        </button>
        <button
          type="button"
          className="sketch-tool"
          onClick={() => {
            if (window.confirm("Clear the whole drawing?")) onChange([]);
          }}
          disabled={!strokes.length}
        >
          <Trash2 size={18} aria-hidden="true" />
          Clear
        </button>
      </div>
      <svg
        className="sketch-canvas"
        viewBox={`0 0 ${SKETCH_WIDTH} ${SKETCH_HEIGHT}`}
        role="img"
        aria-label="Sketch"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
      >
        <SketchStrokes strokes={draft ? [...strokes, draft] : strokes} />
      </svg>
    </div>
  );
}
