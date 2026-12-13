import { makeControl } from "@/components/hourglass/Hourglass";

/** Shared mutable state between the DOM chapters and the WebGL scene. */
export const stage = {
  /** 0..4, continuous chapter position from scroll */
  progress: 0,
  pointer: { x: 0, y: 0 },
  /** 0..1 opening sequence */
  reveal: { current: 0 },
  introDone: false,
  reduced: false,
  mobile: false,
  ctl: makeControl({ rate: 12 }),
};

export type Stage = typeof stage;
