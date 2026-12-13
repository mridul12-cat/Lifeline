import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { idle, type Frame } from "./data";
const pi = Math.PI;
export function world(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  get: () => {
    frame?: Frame;
    first: boolean;
    split: boolean;
    width: number;
    height: number;
  },
  dpr: number,
) {
  const context = canvas.getContext("webgl2", {
    antialias: true,
    alpha: false,
  })!;
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: false });
  const gl = renderer.getContext(),
    debug = gl.getExtension("WEBGL_debug_renderer_info");
  const software =
    debug &&
    /swiftshader|llvmpipe/i.test(
      gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),
    );
  renderer.setPixelRatio(software ? 0.76 : Math.min(dpr, 1.5));
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(56, 1, 0.035, 95);
  scene.background = new T.Color(0xfff4d3);
  scene.fog = new T.FogExp2(0xffefd2, 0.034);
  scene.add(new T.HemisphereLight(0xfff7ed, 0xffe9db, 1.86));
  const sun = new T.DirectionalLight(0xffebc9, 2.05);
  sun.position.set(-6, 8, -3);
  scene.add(sun);
  const rim = new T.DirectionalLight(0xe4f7ff, 0.63);
  rim.position.set(3, 2, 4);
  scene.add(rim);
  const fixed = new T.Group();
  scene.add(fixed);
  let seed = 44;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const materials = new Map<string, T.Material>();
  function mesh(
    g: T.Object3D,
    geo: T.BufferGeometry,
    c: string | T.Material,
    x: number,
    y: number,
    z: number,
  ) {
    if (typeof c === "string" && !materials.has(c))
      materials.set(
        c,
        new T.MeshLambertMaterial({ color: c, flatShading: true }),
      );
    const o = new T.Mesh(geo, typeof c === "string" ? materials.get(c) : c);
    o.position.set(x, y, z);
    g.add(o);
    return o;
  }
  function group(g: T.Object3D, x = 0, y = 0, z = 0) {
    const o = new T.Group();
    o.position.set(x, y, z);
    g.add(o);
    return o;
  }
  function box(
    g: T.Object3D,
    c: string | T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    return mesh(g, new T.BoxGeometry(w, h, d), c, x, y, z);
  }
  function ball(
    g: T.Object3D,
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h = w,
    d = w,
    n = 0,
  ) {
    const o = mesh(g, new T.DodecahedronGeometry(1, n), c, x, y, z);
    o.scale.set(w, h, d);
    return o;
  }
  function rod(
    g: T.Object3D,
    c: string,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    r2 = r,
  ) {
    return mesh(g, new T.CylinderGeometry(r, r2, h, 12), c, x, y, z);
  }
  function line(g: T.Object3D, c: string, a: number[], b: number[], r: number) {
    const u = new T.Vector3(...a),
      v = new T.Vector3(...b),
      m = u.clone().lerp(v, 0.5);
    const o = rod(g, c, m.x, m.y, m.z, r, u.distanceTo(v));
    o.quaternion.setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      v.sub(u).normalize(),
    );
    return o;
  }
  function paint(
    w: number,
    h: number,
    draw: (c: CanvasRenderingContext2D) => void,
    transparent = false,
  ) {
    const el = new OffscreenCanvas(w, h);
    draw(el.getContext("2d")! as unknown as CanvasRenderingContext2D);
    const map = new T.CanvasTexture(el);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return new T.MeshBasicMaterial({
      map,
      transparent,
      depthWrite: !transparent,
    });
  }
  const shade = paint(
    128,
    128,
    (c) => {
      const grad = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      grad.addColorStop(0, "#261823a0");
      grad.addColorStop(0.55, "#38253055");
      grad.addColorStop(1, "#30142500");
      c.fillStyle = grad;
      c.fillRect(0, 0, 128, 128);
    },
    true,
  );
  function shadow(
    g: T.Object3D,
    x: number,
    z: number,
    w: number,
    d: number,
    y = 0.013,
  ) {
    mesh(g, new T.PlaneGeometry(w, d), shade, x, y, z).rotation.x = -pi / 2;
  }
  const teal = "#177d79",
    white = "#fbf7e8",
    wood = "#bc7950",
    dark = "#192836",
    steel = "#84989e",
    hair = "#372331",
    skin = "#b96644";
  function sign(
    g: T.Object3D,
    text: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    angle = 0,
    bg = "#096761",
    fg = "#fffef1",
  ) {
    const m = paint(768, Math.round((768 * h) / w), (c) => {
      let H = c.canvas.height;
      c.fillStyle = bg;
      c.fillRect(0, 0, 768, H);
      c.fillStyle = fg;
      c.font = "bold " + Math.min(H * 0.66, 1180 / text.length) + "px Arial";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(text, 384, H * 0.53, 710);
    });
    mesh(g, new T.PlaneGeometry(w, h), m, x, y, z).rotation.y = angle;
  }
  function tree(x: number, z: number, s: number, pink = false) {
    const g = group(fixed, x, z < -21 ? 0.6 : -1, z);
    g.scale.setScalar(s);
    rod(g, "#77543e", 0, 1.6, 0, 0.12, 3.2, 0.24);
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4,
        r = rand() * 1.7,
        b = [Math.cos(a) * r, 2.6 + rand() * 1.8, Math.sin(a) * r];
      if (i % 2) line(g, "#77543e", [0, 1.6, 0], b, 0.079);
      ball(
        g,
        (pink
          ? ["#e5867f", "#ffa886", "#fcb0a2"]
          : ["#779d47", "#acc955", "#cbce5a", "#598445"])[i % (pink ? 3 : 4)],
        b[0],
        b[1],
        b[2],
        0.85 + rand(),
        0.83 + rand() * 0.5,
        1.2,
      );
    }
  }
  function plant(x: number, z: number, s = 1) {
    shadow(fixed, x + 0.45, z + 0.29, 2.3, 1.33);
    const g = group(fixed, x, 0, z);
    g.scale.setScalar(s);
    shadow(g, 0, 0, 1.45, 1.25);
    rod(g, "#e9d6bb", 0, 0.31, 0, 0.36, 0.61, 0.25);
    rod(g, "#fff3db", 0, 0.6, 0, 0.38, 0.09);
    rod(g, "#654330", 0, 0.65, 0, 0.34, 0.025);
    for (let i = 0; i < 17; i++) {
      const a = i * 2.4,
        k = group(g);
      k.rotation.y = a;
      let h = 0.48 + rand() * 0.54;
      const leaf = ball(
        k,
        ["#23694c", "#45844c", "#7fae48", "#347e5a"][i % 4],
        0.21,
        0.68 + h * 0.42,
        0,
        0.105,
        h * 0.62,
        0.16,
      );
      leaf.rotation.z = -0.18 - rand() * 0.83;
    }
  }
  // Sunlit stone floor with window frame shadows baked into the texture.
  const floor = paint(1024, 3584, (c) => {
    c.fillStyle = "#b6bab4";
    c.fillRect(0, 0, 1024, 3584);
    for (let j = 0; j < 28; j++)
      for (let i = 0; i < 8; i++) {
        c.fillStyle = "rgba(248,234,219," + (0.17 + rand() * 0.19) + ")";
        c.fillRect(i * 128 + 1, j * 128 + 1, 126, 126);
      }
    c.save();
    c.transform(1, 0.46, 0, 1, 0, 0);
    c.shadowBlur = 16;
    c.shadowColor = "#fff8d7";
    for (let j = -2; j < 13; j++) {
      const grad = c.createLinearGradient(0, 0, 900, 0);
      grad.addColorStop(0, "#fff7d8");
      grad.addColorStop(0.86, "#ffecb5");
      grad.addColorStop(1, "#fff3c940");
      c.fillStyle = grad;
      c.fillRect(12, j * 384 + 16, 205, 345);
      c.fillRect(234, j * 384 + 16, 604, 345);
    }
    c.restore();
    c.save();
    c.globalAlpha = 0.48;
    for (let j = 0; j < 9; j++) {
      c.fillStyle = "#63574922";
      for (let i = 0; i < 34; i++) {
        const x = rand() * 420,
          z = j * 450 + x * 0.45 + rand() * 128;
        c.beginPath();
        c.ellipse(x, z, 12 + rand() * 37, 6 + rand() * 21, 0.5, 0, 2 * pi);
        c.fill();
      }
    }
    c.restore();
    for (const i of [0, 1024]) {
      const g = c.createLinearGradient(i, 0, i ? 855 : 160, 0);
      g.addColorStop(0, "#36243975");
      g.addColorStop(1, "#382d3200");
      c.fillStyle = g;
      c.fillRect(0, 0, 1024, 3584);
    }
    for (const x of [152, 864]) {
      c.fillStyle = "#50877a99";
      c.fillRect(x, 0, 7, 3584);
      c.fillRect(x + 11, 0, 2, 3584);
    }
  });
  mesh(fixed, new T.PlaneGeometry(8, 28), floor, 0, 0, -8).rotation.x = -pi / 2;
  box(fixed, "#ece2d0", 0, 4.14, -8, 8.3, 0.28, 28);
  box(fixed, "#eee8d8", 4.11, 2, -8, 0.24, 4, 28);
  box(fixed, "#6ba9a0", 3.97, 0.56, -8, 0.06, 1.12, 28);
  box(fixed, "#496064", 3.91, 0.09, -8, 0.09, 0.18, 28);
  box(fixed, "#f8edd6", -4, 0.27, -8, 0.22, 0.54, 28);
  box(fixed, white, -3.94, 0.565, -8, 0.4, 0.1, 28);
  for (let i = 0; i < 64; i++)
    ball(
      fixed,
      ["#93b44d", "#bdd361", "#789843"][i % 3],
      -5.5 - rand(),
      -0.07,
      6 - rand() * 32,
      0.83,
      0.5 + rand() * 0.34,
      0.78,
    );
  box(fixed, "#9bbd66", -12, -0.95, -8, 17, 0.1, 40);
  for (let i = 0; i < 25; i++)
    tree(-7 - rand() * 8, 7 - rand() * 32, 0.62 + rand() * 0.51, i % 6 === 0);
  for (let i = -2; i <= 7; i++) {
    const z = i * 3;
    box(fixed, white, -3.97, 2, z, 0.22, 4, 0.16);
    box(fixed, "#747e78", -4, 2, z - 1.5, 0.08, 3.7, 0.047);
    box(fixed, "#dbd4bf", 0, 3.985, z, 8, 0.04, 0.035);
    for (let x of [-2.9, 2.9])
      box(fixed, "#d4c4aa", x, 3.96, z, 0.055, 0.07, 3);
    box(fixed, "#bdbab1", 0, 3.945, z, 1, 0.1, 1.95);
    box(
      fixed,
      new T.MeshBasicMaterial({ color: "#fffff1" }),
      0,
      3.88,
      z,
      0.91,
      0.04,
      1.83,
    );
  }
  for (const y of [1.08, 3.36])
    box(fixed, white, -3.96, y, -8, 0.13, 0.084, 28);
  sign(
    fixed,
    "✚   EAST WING",
    0,
    3.53,
    -21.817,
    3.24,
    0.66,
    0,
    "#fdf4df",
    "#20726c",
  );
  for (let i = 0; i < 4; i++) {
    const z = 1 - i * 6;
    box(fixed, "#885639", 3.91, 1.43, z, 0.23, 2.86, 1.72);
    box(fixed, "#d09b6f", 3.78, 1.37, z, 0.08, 2.74, 1.51);
    for (let j = 0; j < 8; j++)
      box(
        fixed,
        "#c28a61",
        3.73,
        1.37,
        z - 0.71 + j * 0.19,
        0.012,
        2.72,
        0.012,
      );
    box(fixed, dark, 3.72, 1.84, z, 0.04, 0.91, 0.62);
    box(fixed, "#9dc4c1", 3.69, 1.84, z, 0.04, 0.82, 0.54);
    box(fixed, steel, 3.66, 1.05, z + 0.48, 0.13, 0.09, 0.31);
    box(fixed, teal, 3.64, 2.54, z - 1.07, 0.71, 0.39, 0.08);
    sign(fixed, "2" + (12 + i), 3.64, 2.54, z - 1.02, 0.71, 0.37);
    sign(fixed, "2" + (12 + i), 3.93, 1.63, z + 1.27, 0.68, 0.41, -pi / 2);
    box(fixed, wood, 3.84, 1.03, z - 3, 0.16, 0.113, 4.2);
    box(fixed, white, 3.91, 2.16, z - 3, 0.12, 1.49, 2.04);
    const art = paint(512, 352, (c) => {
      c.fillStyle = "#f9e2b4";
      c.fillRect(0, 0, 512, 352);
      c.fillStyle = "#ee8853";
      c.beginPath();
      c.arc(321, 110, 66, 0, 2 * pi);
      c.fill();
      ["#8ec3b0", "#4e9487", "#286667"].forEach((col, i) => {
        c.fillStyle = col;
        c.beginPath();
        c.moveTo(0, 352);
        for (let j = 0; j <= 512; j++)
          c.lineTo(j, 186 + i * 56 + 54 * Math.sin(j * 0.011 + i * 3));
        c.lineTo(512, 352);
        c.fill();
      });
    });
    mesh(
      fixed,
      new T.PlaneGeometry(1.88, 1.33),
      art,
      3.84,
      2.16,
      z - 3,
    ).rotation.y = -pi / 2;
  }
  for (const z of [-5, -14, -19]) {
    shadow(fixed, 3.37, z, 2.3, 3.6);
    for (const d of [-0.88, 0, 0.88]) {
      box(fixed, "#288783", 3.3, 0.49, z + d, 0.8, 0.18, 0.85);
      box(fixed, "#369e95", 3.64, 0.81, z + d, 0.17, 0.72, 0.85).rotation.z =
        -0.17;
      for (const x of [3.03, 3.59])
        rod(fixed, steel, x, 0.23, z + d, 0.046, 0.46);
    }
    for (const d of [-1.33, 1.33]) {
      box(fixed, wood, 3.29, 0.75, z + d, 0.78, 0.095, 0.077);
      rod(fixed, steel, 3, 0.55, z + d, 0.042, 0.38);
    }
  }
  for (const z of [-3, -11, -18]) plant(-3.34, z, 1.14);
  plant(3.31, -3.23);
  plant(3.36, -12.13);
  for (const z of [-6]) {
    for (const x of [-1.15, 1.15]) rod(fixed, steel, x, 3.69, z, 0.021, 0.59);
    box(fixed, "#154f4b", 0, 3.12, z, 3.16, 0.72, 0.13);
    sign(fixed, "↑   Garden", 0, 3.12, z + 0.07, 3.1, 0.67);
  }
  // parked supply cart
  const cart = group(fixed, 1.38, 0, -12);
  shadow(cart, 0, 0, 1.8, 1.4);
  for (const x of [-0.41, 0.41])
    for (const z of [-0.25, 0.25]) {
      rod(cart, steel, x, 0.56, z, 0.029, 0.99);
      ball(cart, dark, x, 0.105, z, 0.095);
    }
  for (let i = 0; i < 3; i++) {
    box(cart, i === 2 ? teal : white, 0, 0.23 + i * 0.33, 0, 0.9, 0.3, 0.61);
    box(cart, steel, 0, 0.24 + i * 0.33, 0.32, 0.34, 0.04, 0.04);
  }
  for (let i = 0; i < 4; i++)
    box(cart, white, 0.15, 1.06 + i * 0.08, 0, 0.49, 0.076, 0.39);
  const doors = [-1, 1].map((k) => {
    box(fixed, "#b3cec8", k * 2.93, 1.85, -22, 2.14, 3.7, 0.2);
    const g = group(scene, k * 0.93, 0, -22);
    const glass = new T.MeshBasicMaterial({
      color: "#97d4ce",
      transparent: true,
      opacity: 0.31,
    });
    box(g, glass, 0, 1.53, 0, 1.84, 3, 0.05);
    for (const x of [-0.9, 0.9]) box(g, steel, x, 1.55, 0, 0.07, 3.1, 0.1);
    for (const y of [0.1, 1.22, 3.05]) box(g, teal, 0, y, 0, 1.84, 0.14, 0.1);
    return g;
  });
  box(fixed, white, 0, 3.56, -22, 8, 0.94, 0.34);
  const ramp = box(fixed, "#d9b082", 0, 0.22, -24, 4, 0.16, 4.1);
  ramp.rotation.x = 0.149;
  box(fixed, "#a7c560", 0, 0.48, -33, 40, 0.23, 14);
  box(fixed, "#e5c799", 0, 0.58, -30, 4, 0.06, 8);
  for (let k of [-1, 1]) {
    line(fixed, wood, [k * 1.95, 0.85, -22], [k * 1.95, 1.45, -26], 0.06);
    for (let i = 0; i < 5; i++)
      rod(fixed, steel, k * 1.95, 0.43 + i * 0.15, -22 - i, 0.04, 0.86);
    for (let i = 0; i < 7; i++)
      tree(k * (3 + rand() * 6), -26 - rand() * 11, 1.1, i % 3 === 0);
    for (let i = 0; i < 80; i++) {
      let x = k * (2 + rand() * 2),
        z = -26 - rand() * 8;
      ball(fixed, "#669345", x, 0.72, z, 0.35);
      ball(fixed, ["#ff8d74", "#fff4b9", "#f07898"][i % 3], x, 0.96, z, 0.116);
    }
  }
  for (let i = 0; i < 6; i++) tree(i * 3 - 8, -36, 1.35, i % 2 === 0);
  function person(x: number, z: number, shirt: string, child = false) {
    const g = group(scene, x, child ? 0.61 : 0, z);
    if (child) g.scale.setScalar(0.72);
    shadow(g, 0, 0, 1.1, 0.8);
    const legs = [-1, 1].map((k) => {
      const l = group(g, k * 0.11, 0.86, 0);
      rod(l, child ? "#fae0d2" : "#324757", 0, -0.39, 0, 0.099, 0.78, 0.078);
      ball(l, white, 0, -0.795, 0.039, 0.094, 0.082, 0.165);
      return l;
    });
    const arms = [-1, 1].map((k) => {
      const l = group(g, k * 0.235, 1.34, 0);
      rod(l, shirt, 0, -0.15, 0, 0.086, 0.33, 0.07);
      rod(l, skin, 0, -0.423, 0, 0.059, 0.26);
      ball(l, skin, 0, -0.59, 0, 0.072);
      return l;
    });
    rod(g, shirt, 0, 1.105, 0, 0.23, 0.592, child ? 0.34 : 0.196);
    rod(g, skin, 0, 1.435, 0, 0.079, 0.15);
    ball(g, skin, 0, 1.616, 0, 0.181, 0.214, 0.18, 1);
    ball(g, hair, 0, 1.713, -0.033, 0.196, 0.159, 0.201, 1);
    for (const k of [-1, 1]) {
      ball(g, dark, k * 0.066, 1.61, 0.165, 0.017, 0.024, 0.013);
      if (child) ball(g, hair, k * 0.2, 1.68, 0, 0.1, 0.11, 0.11);
    }
    if (child) {
      // Ribbon, collar and a smile for the reunion.
      for (const k of [-1, 1]) {
        ball(g, "#ffb74a", k * 0.165, 1.74, 0.082, 0.05, 0.053, 0.04);
        ball(g, "#e58c70", k * 0.096, 1.556, 0.15, 0.03, 0.014, 0.012);
        line(g, white, [0, 1.31, 0.221], [k * 0.117, 1.377, 0.178], 0.025);
      }
      const smile = mesh(
        g,
        new T.TorusGeometry(0.052, 0.007, 5, 14, 1.8),
        hair,
        0,
        1.556,
        0.172,
      );
      smile.rotation.z = 1.5 * pi - 0.9;
    }
    if (!child) {
      box(g, white, 0.1, 1.276, 0.204, 0.109, 0.072, 0.024);
      box(g, teal, 0.1, 1.291, 0.222, 0.087, 0.01, 0.01);
    }
    return { g, legs, arms };
  }
  const people = [
    person(-1.55, -7, "#3b9996"),
    person(1.7, -16, white),
    person(0.65, -30, "#f36c61", true),
  ];
  // Golden dust inside, drifting petals outside. Both views use the frame clock.
  const specks = new T.BufferGeometry();
  const dust = Float32Array.from({ length: 720 }, (_, i) =>
    i % 3 === 0
      ? rand() * 4.9 - 3.9
      : i % 3 === 1
        ? rand() * 3.7
        : -rand() * 24 + 2,
  );
  specks.setAttribute("position", new T.BufferAttribute(dust, 3));
  const jewels = new T.Points(
    specks,
    new T.PointsMaterial({
      color: 0xfff5c9,
      transparent: true,
      opacity: 0.5,
      size: 0.014,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  scene.add(jewels);
  const petals = Array.from({ length: 56 }, () => ({
    o: ball(
      scene,
      rand() > 0.5 ? "#ff9e97" : "#fff0bc",
      0,
      0,
      0,
      0.046,
      0.012,
      0.028,
    ),
    x: rand() * 8 - 4,
    z: -25 - rand() * 9,
    phase: rand() * 7,
  }));
  for (let j = 0; j < 9; j++) {
    const z = -25.9 - j;
    box(fixed, "#d4b084", 0, 0.614, z, 3.98, 0.004, 0.018);
  }
  for (const k of [-1, 1]) {
    for (let j = 0; j < 7; j++)
      rod(fixed, wood, k * 2, 0.78, -26 - j, 0.065, 0.34);
    line(fixed, wood, [k * 2, 0.91, -26], [k * 2, 0.91, -32], 0.044);
    for (let j = 0; j < 3; j++) {
      const x = k * (2.4 + j * 1.2);
      shadow(fixed, x, -31, 3, 4, 0.621);
    }
  }
  const chair = group(scene),
    maya = group(chair),
    black = "#14232f",
    rubber = "#202430",
    orange = "#ec842b";
  shadow(chair, 0, 0.02, 1.3, 0.96, 0.015);
  shadow(chair, 0, 0.01, 2.45, 1.83);
  box(chair, black, 0, 0.426, 0, 0.635, 0.13, 0.62);
  box(chair, "#344657", 0, 0.252, 0.06, 0.466, 0.238, 0.38);
  const wheels: T.Group[] = [];
  for (const k of [-1, 1]) {
    const x = k * 0.383;
    const wheel = group(chair, x, 0.35, 0.105);
    wheels.push(wheel);
    for (const [r, t, c] of [
      [0.313, 0.041, rubber],
      [0.266, 0.019, steel],
      [0.272, 0.013, teal],
    ] as const) {
      const o = mesh(
        wheel,
        new T.TorusGeometry(r, t, 8, 40),
        c,
        k * (c === teal ? 0.061 : 0),
        0,
        0,
      );
      o.rotation.y = pi / 2;
    }
    for (let i = 0; i < 12; i++) {
      const a = (i * pi) / 6;
      line(
        wheel,
        steel,
        [0, 0, 0],
        [0, 0.27 * Math.cos(a), 0.27 * Math.sin(a)],
        0.007,
      );
    }
    rod(wheel, black, 0, 0, 0, 0.084, 0.117).rotation.z = pi / 2;
    line(chair, teal, [x * 0.78, 0.19, -0.38], [x * 0.78, 0.394, 0.19], 0.033);
    rod(chair, steel, x * 0.78, 0.193, -0.368, 0.03, 0.17);
    mesh(
      chair,
      new T.TorusGeometry(0.093, 0.026, 7, 20),
      rubber,
      x * 0.78,
      0.119,
      -0.37,
    ).rotation.y = pi / 2;
    line(
      chair,
      black,
      [x * 0.735, 0.33, 0.24],
      [x * 0.735, 0.988, 0.324],
      0.027,
    );
    line(
      chair,
      rubber,
      [x * 0.735, 0.985, 0.324],
      [x * 0.735, 1.002, 0.474],
      0.037,
    );
    box(chair, black, x * 0.84, 0.711, -0.068, 0.088, 0.073, 0.51);
    rod(chair, steel, x * 0.84, 0.581, -0.196, 0.02, 0.23);
    line(
      maya,
      "#385170",
      [k * 0.128, 0.548, 0.05],
      [k * 0.145, 0.536, -0.412],
      0.116,
    );
    line(
      maya,
      "#344b67",
      [k * 0.145, 0.536, -0.412],
      [k * 0.142, 0.19, -0.462],
      0.092,
    );
    ball(maya, white, k * 0.144, 0.155, -0.518, 0.106, 0.09, 0.181);
    box(chair, black, k * 0.15, 0.063, -0.508, 0.261, 0.042, 0.255);
    line(
      maya,
      orange,
      [k * 0.193, 0.987, 0.034],
      [k * 0.338, 0.804, 0.035],
      0.111,
    );
    ball(maya, orange, k * 0.23, 0.966, 0.02, 0.115, 0.118, 0.116, 1);
    line(
      maya,
      "#f3983a",
      [k * 0.338, 0.804, 0.035],
      [k * 0.317, 0.811, -0.268],
      0.08,
    );
    ball(maya, skin, k * 0.32, 0.807, -0.325, 0.071, 0.063, 0.087);
  }
  box(chair, black, 0.321, 0.737, -0.34, 0.144, 0.07, 0.197);
  rod(chair, black, 0.321, 0.804, -0.385, 0.023, 0.127);
  ball(maya, orange, 0, 0.799, 0.042, 0.3, 0.337, 0.211, 1);
  rod(maya, skin, 0, 1.12, 0.005, 0.087, 0.18);
  ball(maya, "#ffac3d", 0, 1.023, 0.153, 0.282, 0.147, 0.179, 1);
  ball(maya, "#cf6625", 0, 1.062, 0.163, 0.205, 0.092, 0.148);
  ball(maya, skin, 0, 1.293, 0, 0.213, 0.254, 0.211, 1);
  for (const k of [-1, 1]) {
    ball(maya, skin, k * 0.207, 1.266, 0, 0.044, 0.066, 0.043);
    ball(maya, "#ffe29c", k * 0.223, 1.223, 0.016, 0.019);
  }
  ball(maya, hair, 0, 1.36, 0.044, 0.249, 0.247, 0.246, 1);
  for (let i = 0; i < 17; i++) {
    let a = i * 2.4;
    ball(
      maya,
      i % 2 ? "#412636" : "#352331",
      Math.cos(a) * 0.158,
      1.31 + rand() * 0.155,
      0.058 + Math.sin(a) * 0.156,
      0.106,
      0.132,
      0.101,
    );
  }
  ball(maya, "#b84832", 0, 1.553, 0.131, 0.134, 0.073, 0.126);
  ball(maya, hair, 0, 1.654, 0.128, 0.179, 0.151, 0.17, 1);
  for (let i = 0; i < 8; i++)
    ball(
      maya,
      i % 2 ? "#482938" : hair,
      0.1 * Math.cos(i * 2.4),
      1.66 + rand() * 0.045,
      0.13 + 0.1 * Math.sin(i * 2.4),
      0.085,
    );
  box(chair, "#152b39", 0, 0.716, 0.291, 0.552, 0.47, 0.112).rotation.x = 0.113;
  box(chair, "#2b4251", 0, 0.731, 0.354, 0.494, 0.364, 0.04).rotation.x = 0.113;
  box(chair, "#142737", 0, 0.646, 0.39, 0.43, 0.15, 0.056);
  box(chair, "#48e4cd", 0, 0.729, 0.42, 0.426, 0.016, 0.01);
  sign(chair, "L I F E L I N E", 0, 0.829, 0.398, 0.33, 0.066, 0, "#2b4251");
  for (const k of [-1, 1])
    box(chair, "#f64b32", k * 0.19, 0.268, 0.268, 0.067, 0.038, 0.01);
  // Batch static geometry to reduce draw calls on integrated GPUs.
  const batches = new Map<T.Material, T.BufferGeometry[]>();
  fixed.updateMatrixWorld();
  fixed.traverse((o) => {
    if (o instanceof T.Mesh) {
      let geo = o.geometry.index
        ? o.geometry.toNonIndexed()
        : o.geometry.clone();
      geo.applyMatrix4(o.matrixWorld);
      if (!batches.has(o.material)) batches.set(o.material, []);
      batches.get(o.material)!.push(geo);
      o.geometry.dispose();
    }
  });
  scene.remove(fixed);
  batches.forEach((geos, m) => {
    const merged = mergeGeometries(geos);
    mesh(scene, merged, m, 0, 0, 0);
    geos.forEach((g) => g.dispose());
  });
  let raf = 0,
    width = 0,
    height = 0;
  let pending: WebGLSync | null = null,
    reported = false;
  function draw() {
    raf = requestAnimationFrame(draw);
    // Never queue expensive frames behind unfinished GPU work.
    if (pending) {
      if (context.clientWaitSync(pending, 0, 0) === context.TIMEOUT_EXPIRED)
        return;
      context.deleteSync(pending);
      if (!reported) {
        reported = true;
        self.postMessage("ready");
      }
    }
    const { frame, first, split, width: cw, height: ch } = get(),
      t = (frame?.t ?? 0) / 1000;
    if (width !== cw || height !== ch) {
      width = cw;
      height = ch;
      renderer.setSize(width, height, false);
    }
    const w = width / (split ? 2 : 1);
    camera.aspect = w / height;
    camera.fov = first ? 72 : Math.max(53, Math.min(74, 53 / camera.aspect));
    camera.updateProjectionMatrix();
    jewels.position.set(
      0.12 * Math.sin(t * 0.52),
      0.13 * Math.sin(t * 0.62),
      0.2 * Math.cos(t * 0.5),
    );
    petals.forEach(({ o, x, z, phase }) => {
      const f = t * 0.52 + phase;
      o.position.set(
        x + 0.66 * Math.sin(f),
        0.65 + ((phase * 5 + 4 - ((t * 0.33) % 4)) % 4),
        z + 0.4 * Math.sin(f * 2),
      );
      o.rotation.set(f * 2, f, f * 0.65);
    });
    people.forEach(({ g, legs, arms }, i) => {
      if (i === 2) {
        arms[1].rotation.z = 2.49 + 0.27 * Math.sin(t * 5);
        return;
      }
      const phase = i ? t * 0.7 : t;
      g.position.z = -(i ? 16 : 7) - (i ? 1.5 : 0.95) * Math.sin(phase);
      g.rotation.y = Math.PI * (0.5 + Math.tanh(6 * Math.cos(phase)) * 0.5);
      legs.forEach((l, j) => {
        l.rotation.x = Math.sin(t * 4 + j * pi) * 0.31;
        arms[j].rotation.x = -l.rotation.x * 0.7;
      });
    });
    renderer.setScissorTest(true);
    for (let i = 0; i < (split ? 2 : 1); i++) {
      const p = (split && !i ? frame?.base : frame?.safe) ?? idle;
      const y = Math.max(0, Math.min(0.61, (p.z - 22) * 0.1525));
      chair.position.set(p.x, y, -p.z);
      chair.rotation.order = "YXZ";
      chair.rotation.y = -p.a;
      chair.rotation.x = y > 0 && y < 0.61 ? 0.149 * Math.cos(p.a) : 0;
      chair.visible = !first;
      maya.position.y = 0.005 * Math.sin(t * 2.6);
      wheels.forEach(
        (v, j) =>
          (v.rotation.x = -(p.travel + (j ? -0.38 : 0.38) * p.a) / 0.35),
      );
      doors.forEach(
        (d, j) =>
          (d.position.x =
            (j ? 1 : -1) *
            (0.93 +
              1.83 * T.MathUtils.clamp((4 - Math.abs(22 - p.z)) / 2, 0, 1))),
      );
      const s = Math.sin(p.a),
        c = Math.cos(p.a);
      let dist = first ? -0.22 : 4.18;
      if (!first) {
        if (Math.abs(s) > 0.01)
          dist = Math.min(dist, (3.62 + Math.sign(s) * p.x) / Math.abs(s));
        if (
          p.z > 22.5 &&
          c > 0.1 &&
          Math.abs(p.x - (s * (p.z - 22)) / c) > 1.45
        )
          dist = Math.min(dist, (p.z - 22.36) / c);
      }
      camera.position.set(
        p.x - dist * s,
        y + (first ? 1.31 : 2.22),
        -p.z + dist * c,
      );
      // Keep the view inside the corridor and clear of the automatic doors.
      const offset =
        first || split
          ? 0
          : Math.min(1, Math.abs(22 - p.z) / 6) *
            Math.min(1, camera.aspect) *
            0.46;
      camera.position.x = T.MathUtils.clamp(
        camera.position.x + c * offset,
        -3.64,
        3.64,
      );
      camera.position.z += s * offset;
      camera.lookAt(p.x + s * 4, y + (first ? 1.05 : 0.42), -p.z - c * 4);
      if (!split && p.z > 26 && c > 0.5) {
        const blend = T.MathUtils.smoothstep(p.z, 26, 29);
        const focus = camera.quaternion.clone();
        camera.lookAt(0.65, first ? 1.63 : 1.65, -30);
        camera.quaternion.slerpQuaternions(
          focus,
          camera.quaternion.clone(),
          blend,
        );
      }
      renderer.setViewport(i * w, 0, w, height);
      renderer.setScissor(i * w, 0, w, height);
      renderer.render(scene, camera);
    }
    pending = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
    context.flush();
  }
  draw();
  return () => {
    cancelAnimationFrame(raf);
    scene.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.geometry.dispose();
        o.material.map?.dispose();
        o.material.dispose();
      }
    });
    jewels.material.dispose();
    specks.dispose();
    renderer.dispose();
  };
}
