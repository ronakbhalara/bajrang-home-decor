import { callApi } from "@/lib/api";

export const FOLLOW_UP_TYPES = [
  { value: "shop", label: "Shop" },
  { value: "online", label: "Online" },
];

export const MAX_PRODUCTS = 40;

// The size of the drawing area. Strokes are stored in these units, so they look
// the same on any screen and on paper.
export const SKETCH_WIDTH = 700;
export const SKETCH_HEIGHT = 500;

export const listFollowUps = () => callApi("listFollowUps");

// Without an id a new follow up is added.
export const saveFollowUp = (id, record) =>
  callApi("saveFollowUp", { id, record });

export const deleteFollowUp = (id) => callApi("deleteFollowUp", { id });
