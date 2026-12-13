import { world } from "./world";
import type { Frame } from "./data";
let state: {
  frame?: Frame;
  first: boolean;
  split: boolean;
  width: number;
  height: number;
};
self.onmessage = ({ data }) => {
  state = data.view;
  if (data.canvas) world(data.canvas, () => state, data.dpr);
};
