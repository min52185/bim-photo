import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  NeutralToneMapping,
  Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  ShadowMaterial,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { FLOORS, roomsOn, type DemoRoom } from "./demo-site";

// 소개 화면의 3D 건물 (결정 D-32). 외부 모델 없이 코드로 짓는다.
// 층을 고르면 위층이 들어 올려지고, 고른 층은 Revit 평면처럼 잘려 방이 드러난다.
// 바뀌는 것이 있을 때만 그리고, 화면 밖에서는 그리지 않는다

const WIDTH = 28;
const DEPTH = 16;
const STOREY = 3.4;
const SLAB = 0.3;
const WALL = STOREY - SLAB;
const CUT = 0.34; // 고른 층을 자르는 높이 (벽 높이의 비율) — 약 1.0m
const LIFT = 7;
const FADED = 0.14;
const CAMERA = new Vector3(45, 35, 51);
const CENTER_Y = 11;

const x = (px: number) => (px - 350) / 20;
const z = (py: number) => (py - 230) / 20;

// 재질 색. 건물은 차분하게 두어 고른 방 · 사진 있는 방이 가장 눈에 띄게 한다
const COLOR = {
  stone: "#c4c1b8",
  brick: "#9c6a55",
  base: "#6f7670",
  slab: "#a3a69f",
  frame: "#3b433e",
  glass: "#6f9db3",
  wall: "#ece8df",
  door: "#8f6240",
  steel: "#59605b",
  fixture: "#fbfaf6",
  roof: "#5f655f",
  room: "#d6d0c2",
  photo: "#7fbf95",
  picked: "#f5b301",
  lawn: "#93ad80",
  paver: "#d4d4cc",
  leaf: "#5f8a58",
  trunk: "#6b5240",
} as const;

const unitBox = new BoxGeometry(1, 1, 1);

/** 같은 재질의 상자를 한 번에 그린다 — 창호처럼 반복되는 부품이 많아도 가볍다 */
class Boxes {
  private matrices: Matrix4[] = [];

  add(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) {
    this.matrices.push(new Matrix4().makeScale(sx, sy, sz).setPosition(cx, cy, cz));
  }

  into(parent: Object3D, material: MeshStandardMaterial, castShadow = true) {
    if (this.matrices.length === 0) return;
    const mesh = new InstancedMesh(unitBox, material, this.matrices.length);
    this.matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.castShadow = castShadow;
    mesh.userData.casts = castShadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
  }
}

type Fade = { material: MeshStandardMaterial; opacity: number };

type Storey = {
  floor: number;
  root: Group;
  walls: Group; // 고른 층을 자를 때 이 묶음의 높이를 줄인다
  tiles: Mesh[];
  fades: Fade[];
  lift: number;
  liftTo: number;
  fade: number;
  fadeTo: number;
  cut: number;
  cutTo: number;
  shadows: boolean;
};

function material(storey: { fades: Fade[] }, color: string, options: { opacity?: number; roughness?: number; metalness?: number } = {}) {
  const { opacity = 1, roughness = 0.85, metalness = 0 } = options;
  const m = new MeshStandardMaterial({ color, roughness, metalness, transparent: opacity < 1, opacity });
  storey.fades.push({ material: m, opacity });
  return m;
}

type Box = [number, number, number, number, number, number];
type Place = (along: number, y: number, out: number, width: number, height: number, thick: number) => Box;

/** 한쪽 외벽. 창 칸을 나란히 세우고 양 끝은 벽돌로 막는다. 1층은 유리를 크게 */
function facade(length: number, place: Place, parts: { stone: Boxes; brick: Boxes; base: Boxes; frame: Boxes; glass: Boxes }, ground: boolean) {
  const bays = Math.round(length / 3.4);
  const bay = length / bays;
  const sill = ground ? 0.35 : 0.95;
  const head = 0.5;
  const pane = WALL - sill - head;
  const body = ground ? parts.base : parts.stone;
  for (let i = 0; i < bays; i++) {
    const along = -length / 2 + bay * (i + 0.5);
    if (i === 0 || i === bays - 1) {
      (ground ? parts.base : parts.brick).add(...place(along, WALL / 2, 0, bay, WALL, 0.34));
      continue;
    }
    const open = bay - 0.5;
    body.add(...place(along - bay / 2 + 0.25, WALL / 2, 0, 0.5, WALL, 0.34));
    body.add(...place(along + bay / 2 - 0.25, WALL / 2, 0, 0.5, WALL, 0.34));
    body.add(...place(along, sill / 2, 0, open, sill, 0.3));
    body.add(...place(along, WALL - head / 2, 0, open, head, 0.3));
    parts.glass.add(...place(along, sill + pane / 2, 0.02, open, pane, 0.05));
    parts.frame.add(...place(along, sill + pane / 2, 0.09, 0.07, pane, 0.08));
    parts.frame.add(...place(along, sill + 0.03, 0.09, open, 0.06, 0.1));
    parts.frame.add(...place(along, WALL - head - 0.03, 0.09, open, 0.06, 0.1));
  }
}

/** 방 윤곽에서 안쪽 벽을 뽑는다. 바깥 둘레는 외벽이 맡고, 맞닿은 벽은 한 번만 세운다 */
function innerWalls(rooms: DemoRoom[]) {
  const seen = new Set<string>();
  const list: [number, number, number, number][] = [];
  for (const room of rooms) {
    room.points.forEach(([ax, ay], i) => {
      const [bx, by] = room.points[(i + 1) % room.points.length];
      if ((ax === bx && (ax === 70 || ax === 630)) || (ay === by && (ay === 70 || ay === 390))) return;
      const key = [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)].join();
      if (seen.has(key)) return;
      seen.add(key);
      list.push([ax, ay, bx, by]);
    });
  }
  return list;
}

function buildStorey(floor: number): Storey {
  const rooms = roomsOn(floor);
  const storey: Storey = {
    floor,
    root: new Group(),
    walls: new Group(),
    tiles: [],
    fades: [],
    lift: 0,
    liftTo: 0,
    fade: 1,
    fadeTo: 1,
    cut: 1,
    cutTo: 1,
    shadows: true,
  };
  storey.root.position.y = (floor - 1) * STOREY;
  storey.root.userData.floor = floor;
  storey.root.add(storey.walls);
  storey.walls.position.y = SLAB;

  const stone = material(storey, COLOR.stone);
  const brick = material(storey, COLOR.brick);
  const base = material(storey, COLOR.base, { roughness: 0.7 });
  const frame = material(storey, COLOR.frame, { roughness: 0.5, metalness: 0.3 });
  const glass = material(storey, COLOR.glass, { opacity: 0.55, roughness: 0.12, metalness: 0.35 });
  const wall = material(storey, COLOR.wall);
  const door = material(storey, COLOR.door, { roughness: 0.6 });
  const steel = material(storey, COLOR.steel, { roughness: 0.45, metalness: 0.45 });
  const fixture = material(storey, COLOR.fixture, { roughness: 0.3 });
  const slab = material(storey, COLOR.slab);

  const plate = new Mesh(new BoxGeometry(WIDTH + 0.5, SLAB, DEPTH + 0.5), slab);
  plate.position.y = SLAB / 2;
  plate.castShadow = true;
  plate.userData.casts = true;
  plate.receiveShadow = true;
  storey.root.add(plate);

  // 외벽 네 면
  const parts = { stone: new Boxes(), brick: new Boxes(), base: new Boxes(), frame: new Boxes(), glass: new Boxes() };
  const ground = floor === 1;
  const front = (sign: number): Place => (along, y, out, width, height, thick) => [along, y, sign * (DEPTH / 2 + out), width, height, thick];
  const side = (sign: number): Place => (along, y, out, width, height, thick) => [sign * (WIDTH / 2 + out), y, along, thick, height, width];
  facade(WIDTH, front(1), parts, ground);
  facade(WIDTH, front(-1), parts, ground);
  facade(DEPTH, side(1), parts, ground);
  facade(DEPTH, side(-1), parts, ground);
  parts.stone.into(storey.walls, stone);
  parts.brick.into(storey.walls, brick);
  parts.base.into(storey.walls, base);
  parts.frame.into(storey.walls, frame);
  parts.glass.into(storey.walls, glass, false);

  // 안쪽 벽 · 문
  const inner = new Boxes();
  for (const [ax, ay, bx, by] of innerWalls(rooms)) {
    const horizontal = ay === by;
    const length = Math.abs(horizontal ? x(bx) - x(ax) : z(by) - z(ay));
    inner.add((x(ax) + x(bx)) / 2, WALL / 2, (z(ay) + z(by)) / 2, horizontal ? length + 0.16 : 0.16, WALL, horizontal ? 0.16 : length + 0.16);
  }
  inner.into(storey.walls, wall);
  const doors = new Boxes();
  for (const [px, py] of [[200, 200], [290, 200], [520, 200], [300, 250], [500, 250], [130, 250]])
    doors.add(x(px), 1.05, z(py), 0.95, 2.1, 0.22);
  doors.into(storey.walls, door, false);

  // 계단 · 승강기 · 위생기구
  const stairs = new Boxes();
  for (let i = 0; i < 10; i++) {
    const rise = 0.16 * (i + 1);
    stairs.add(x(115) - 1.05, rise / 2, z(262) + 0.3 + i * 0.32, 1.5, rise, 0.32); // 올라가는 쪽
    stairs.add(x(115) + 1.05, (rise + 1.6) / 2, z(262) + 0.3 + (9 - i) * 0.32, 1.5, rise + 1.6, 0.32); // 돌아 올라가는 쪽
  }
  stairs.into(storey.walls, slab);
  const lift = new Boxes();
  lift.add(x(195), WALL / 2, z(285), 2.4, WALL, 2.4);
  lift.into(storey.walls, steel);
  const white = new Boxes();
  for (const [px, py] of [[92, 150], [398, 150]]) white.add(x(px), 0.55, z(py) + 0.1, 0.5, 0.42, 0.7);
  for (const [px, py] of [[118, 188], [372, 188]]) white.add(x(px), 0.6, z(py), 1.6, 0.5, 0.75);
  white.into(storey.root, fixture);

  // 방 바닥 — 누르는 대상
  for (const room of rooms) {
    const shape = new Shape(room.points.map(([px, py]) => new Vector2(x(px), -z(py))));
    const geometry = new ShapeGeometry(shape);
    geometry.rotateX(-Math.PI / 2);
    const m = material(storey, COLOR.room, { roughness: 0.9 });
    const tile = new Mesh(geometry, m);
    tile.position.y = SLAB + 0.015;
    tile.receiveShadow = true;
    tile.userData.room = room;
    storey.tiles.push(tile);
    storey.root.add(tile);
  }
  return storey;
}

function buildRoof(): Storey {
  const storey: Storey = {
    floor: FLOORS[0] + 1,
    root: new Group(),
    walls: new Group(),
    tiles: [],
    fades: [],
    lift: 0,
    liftTo: 0,
    fade: 1,
    fadeTo: 1,
    cut: 1,
    cutTo: 1,
    shadows: true,
  };
  storey.root.position.y = FLOORS[0] * STOREY;
  storey.root.add(storey.walls);
  const roof = material(storey, COLOR.roof);
  const stone = material(storey, COLOR.stone);
  const steel = material(storey, COLOR.steel, { roughness: 0.45, metalness: 0.45 });
  const brick = material(storey, COLOR.brick);

  const top = new Boxes();
  top.add(0, 0.15, 0, WIDTH + 0.5, 0.3, DEPTH + 0.5);
  top.into(storey.walls, roof);
  const parapet = new Boxes();
  parapet.add(0, 0.8, DEPTH / 2 + 0.05, WIDTH + 0.5, 1, 0.4);
  parapet.add(0, 0.8, -DEPTH / 2 - 0.05, WIDTH + 0.5, 1, 0.4);
  parapet.add(WIDTH / 2 + 0.05, 0.8, 0, 0.4, 1, DEPTH + 0.5);
  parapet.add(-WIDTH / 2 - 0.05, 0.8, 0, 0.4, 1, DEPTH + 0.5);
  parapet.into(storey.walls, stone);
  const penthouse = new Boxes();
  penthouse.add(x(150), 1.8, z(320), 8, 3, 6.6);
  penthouse.into(storey.walls, brick);
  const units = new Boxes();
  for (const [px, py] of [[420, 130], [500, 130], [580, 130], [420, 320], [500, 320]]) units.add(x(px), 0.95, z(py), 2.4, 1.3, 2);
  units.into(storey.walls, steel);
  return storey;
}

function buildSite(scene: Scene) {
  const shadow = new Mesh(new PlaneGeometry(240, 240), new ShadowMaterial({ opacity: 0.2 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.02;
  shadow.receiveShadow = true;
  scene.add(shadow);

  const pad = new Mesh(new BoxGeometry(WIDTH + 14, 0.16, DEPTH + 14), new MeshStandardMaterial({ color: COLOR.paver, roughness: 0.95 }));
  pad.position.y = -0.08;
  pad.receiveShadow = true;
  scene.add(pad);

  const lawn = new MeshStandardMaterial({ color: COLOR.lawn, roughness: 1 });
  for (const [cx, cz, sx, sz] of [[0, -(DEPTH / 2 + 4.5), WIDTH + 8, 4], [0, DEPTH / 2 + 4.8, WIDTH - 6, 2.2]]) {
    const bed = new Mesh(new BoxGeometry(sx, 0.2, sz), lawn);
    bed.position.set(cx, 0.03, cz);
    bed.receiveShadow = true;
    scene.add(bed);
  }

  const trunk = new CylinderGeometry(0.12, 0.16, 1.8, 8);
  const leaf = new SphereGeometry(1.15, 14, 10);
  const trunkMaterial = new MeshStandardMaterial({ color: COLOR.trunk, roughness: 0.9 });
  const leafMaterial = new MeshStandardMaterial({ color: COLOR.leaf, roughness: 0.95 });
  const spots: [number, number][] = [[-14, 12.8], [-7, 12.8], [7, 12.8], [14, 12.8], [-17, -12.5], [-9, -12.5], [0, -12.5], [9, -12.5], [17, -12.5]];
  for (const [tx, tz] of spots) {
    const t = new Mesh(trunk, trunkMaterial);
    t.position.set(tx, 0.9, tz);
    t.castShadow = true;
    const l = new Mesh(leaf, leafMaterial);
    l.position.set(tx, 2.4, tz);
    l.castShadow = true;
    scene.add(t, l);
  }
}

export type SceneEvents = {
  onPickRoom: (room: DemoRoom) => void;
  onPickFloor: (floor: number) => void;
};

export class BuildingScene {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(26, 1, 1, 400);
  private controls: OrbitControls;
  private ray = new Raycaster();
  private storeys: Storey[];
  private floor: number | null = null;
  private roomId: string | null = null;
  private hovered: Mesh | null = null;
  private frame = 0;
  private last = 0;
  private visible = true;
  private spin = 0;
  private focusY = CENTER_Y;
  private focusTo = CENTER_Y;
  private downAt: { x: number; y: number } | null = null;
  private badges: { node: HTMLElement; room: DemoRoom; at: Vector3 }[] = [];
  private resize: ResizeObserver;
  private seen: IntersectionObserver;
  private abort = new AbortController();

  constructor(
    private host: HTMLElement,
    private events: SceneEvents,
    private still: boolean,
  ) {
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    const canvas = this.renderer.domElement;
    canvas.setAttribute("aria-hidden", "true");
    canvas.className = "block h-full w-full cursor-grab";
    host.appendChild(canvas);

    this.camera.position.copy(CAMERA);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, CENTER_Y, 0);
    this.controls.enablePan = false;
    this.controls.enableZoom = false; // 휠로 화면을 내리는 것을 막지 않는다
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minPolarAngle = 0.72;
    this.controls.maxPolarAngle = 1.34;
    canvas.style.touchAction = "pan-y"; // 폰에서 위아래로 밀면 화면이 내려가게
    this.controls.addEventListener("change", this.invalidate);

    this.scene.add(new HemisphereLight("#ffffff", "#b9b7ad", 2.1));
    const sun = new DirectionalLight("#fff4e0", 2.6);
    sun.position.set(30, 46, 26);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -42;
    sun.shadow.camera.right = 42;
    sun.shadow.camera.top = 42;
    sun.shadow.camera.bottom = -42;
    sun.shadow.camera.far = 140;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);

    this.storeys = [...FLOORS.map(buildStorey), buildRoof()];
    this.storeys.forEach((s) => this.scene.add(s.root));
    buildSite(this.scene);

    const signal = { signal: this.abort.signal };
    canvas.addEventListener("pointerdown", (e) => (this.downAt = { x: e.clientX, y: e.clientY }), signal);
    canvas.addEventListener("pointerup", this.onPointerUp, signal);
    canvas.addEventListener("pointermove", this.onPointerMove, signal);
    canvas.addEventListener("pointerleave", () => this.hover(null), signal);

    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
    // 화면 밖이면 그리지 않는다
    this.seen = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      if (this.visible) this.invalidate();
    });
    this.seen.observe(host);
    this.fit();
  }

  /** 층을 고른다. null 이면 건물 전체 */
  setFloor(floor: number | null) {
    this.floor = floor;
    for (const s of this.storeys) {
      const above = floor !== null && s.floor > floor;
      s.liftTo = above ? LIFT + (s.floor - floor) * 0.7 : 0;
      s.fadeTo = above ? FADED : 1;
      s.cutTo = s.floor === floor ? CUT : 1;
    }
    this.focusTo = floor === null ? CENTER_Y : Math.max(CENTER_Y - 2, (floor - 1) * STOREY + 4);
    if (this.still) this.settle();
    this.showBadges();
    this.paint();
    this.invalidate();
  }

  setRoom(id: string | null) {
    this.roomId = id;
    this.paint();
    this.invalidate();
  }

  /** 돌리기 버튼 — 끌지 않고도 돌려 볼 수 있게 */
  rotate(radians: number) {
    this.spin += radians;
    if (this.still) {
      this.turn(this.spin);
      this.spin = 0;
    }
    this.invalidate();
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.abort.abort();
    this.resize.disconnect();
    this.seen.disconnect();
    this.controls.removeEventListener("change", this.invalidate);
    this.controls.dispose();
    this.badges.forEach((b) => b.node.remove());
    this.scene.traverse((o) => {
      if (o instanceof Mesh || o instanceof InstancedMesh) {
        if (o.geometry !== unitBox) o.geometry.dispose();
        (o.material as MeshStandardMaterial).dispose();
        if (o instanceof InstancedMesh) o.dispose();
      }
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  private invalidate = () => {
    if (!this.frame && this.visible) this.frame = requestAnimationFrame(this.tick);
  };

  private tick = (now: number) => {
    this.frame = 0;
    const dt = Math.min((now - (this.last || now)) / 1000, 0.05);
    this.last = now;
    const moving = this.step(dt);
    const orbiting = this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.placeBadges();
    if (moving || orbiting) this.invalidate();
    else this.last = 0;
  };

  /** 층 들어올림 · 자르기 · 시점 이동을 목표로 조금씩 옮긴다. 움직이는 것이 있으면 true */
  private step(dt: number) {
    const k = 1 - Math.exp(-dt * 6);
    let moving = false;
    const near = (a: number, b: number, eps = 0.002) => Math.abs(a - b) < eps;
    for (const s of this.storeys) {
      if (near(s.lift, s.liftTo) && near(s.fade, s.fadeTo) && near(s.cut, s.cutTo)) continue;
      moving = true;
      s.lift += (s.liftTo - s.lift) * k;
      s.fade += (s.fadeTo - s.fade) * k;
      s.cut += (s.cutTo - s.cut) * k;
      if (near(s.lift, s.liftTo) && near(s.fade, s.fadeTo) && near(s.cut, s.cutTo)) {
        s.lift = s.liftTo;
        s.fade = s.fadeTo;
        s.cut = s.cutTo;
      }
      this.apply(s);
    }
    if (!near(this.focusY, this.focusTo, 0.01)) {
      const next = near(this.focusY, this.focusTo, 0.02) ? this.focusTo : this.focusY + (this.focusTo - this.focusY) * k;
      this.moveFocus(next);
      moving = true;
    }
    if (Math.abs(this.spin) > 0.001) {
      const part = Math.sign(this.spin) * Math.min(Math.abs(this.spin), dt * 2.2);
      this.turn(part);
      this.spin -= part;
      moving = true;
    }
    return moving;
  }

  private settle() {
    for (const s of this.storeys) {
      s.lift = s.liftTo;
      s.fade = s.fadeTo;
      s.cut = s.cutTo;
      this.apply(s);
    }
    this.moveFocus(this.focusTo);
  }

  private apply(s: Storey) {
    s.root.position.y = (s.floor - 1) * STOREY + s.lift;
    s.walls.scale.y = s.cut;
    const faded = s.fade < 0.999;
    // 들어 올린 층의 그림자가 고른 층을 덮으면 방 색이 묻힌다
    if (s.shadows !== !faded) {
      s.shadows = !faded;
      s.root.traverse((o) => {
        if (o instanceof Mesh && o.userData.casts) o.castShadow = !faded;
      });
    }
    for (const { material: m, opacity } of s.fades) {
      m.opacity = opacity * s.fade;
      const transparent = faded || opacity < 1;
      if (m.transparent !== transparent) {
        m.transparent = transparent;
        m.needsUpdate = true;
      }
      m.depthWrite = !faded;
    }
  }

  private moveFocus(y: number) {
    const delta = y - this.focusY;
    this.focusY = y;
    this.controls.target.y += delta;
    this.camera.position.y += delta;
  }

  private turn(radians: number) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.applyAxisAngle(new Vector3(0, 1, 0), radians);
    this.camera.position.copy(this.controls.target).add(offset);
  }

  private fit() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // 좁은 화면에서는 건물이 잘리지 않게 뒤로 물러난다
    this.camera.fov = w / h < 1.1 ? 26 * (1.1 / Math.max(w / h, 0.62)) : 26;
    this.camera.updateProjectionMatrix();
    this.invalidate();
  }

  private paint() {
    for (const s of this.storeys) {
      for (const tile of s.tiles) {
        const room = tile.userData.room as DemoRoom;
        const m = tile.material as MeshStandardMaterial;
        const picked = room.id === this.roomId && s.floor === this.floor;
        m.color.set(picked ? COLOR.picked : room.photos > 0 ? COLOR.photo : COLOR.room);
        m.emissive.set(picked ? COLOR.picked : "#000000");
        m.emissiveIntensity = picked ? 0.35 : 0;
        if (tile === this.hovered && !picked) m.color.lerp(new Color("#ffffff"), 0.3);
      }
    }
  }

  // 사진 수 표시 — 고른 층에서 사진이 있는 방만
  private showBadges() {
    this.badges.forEach((b) => b.node.remove());
    this.badges = [];
    if (this.floor === null) return;
    const y = (this.floor - 1) * STOREY + SLAB + 0.2;
    for (const room of roomsOn(this.floor).filter((r) => r.photos > 0)) {
      const node = document.createElement("span");
      node.textContent = String(room.photos);
      node.setAttribute("aria-hidden", "true");
      node.className =
        "pointer-events-none absolute left-0 top-0 flex h-6 w-6 items-center justify-center rounded-full bg-brand text-xs font-semibold text-white shadow";
      this.host.appendChild(node);
      this.badges.push({ node, room, at: new Vector3(x(room.label[0]), y, z(room.label[1] - 20)) });
    }
  }

  private placeBadges() {
    const { clientWidth: w, clientHeight: h } = this.host;
    for (const b of this.badges) {
      const p = b.at.clone().project(this.camera);
      b.node.style.transform = `translate(${((p.x + 1) / 2) * w - 12}px, ${((1 - p.y) / 2) * h - 12}px)`;
    }
  }

  private pointer(e: PointerEvent) {
    const r = this.renderer.domElement.getBoundingClientRect();
    return new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  private tileAt(e: PointerEvent) {
    const active = this.storeys.find((s) => s.floor === this.floor);
    if (!active) return null;
    this.ray.setFromCamera(this.pointer(e), this.camera);
    return (this.ray.intersectObjects(active.tiles, false)[0]?.object as Mesh | undefined) ?? null;
  }

  private floorAt(e: PointerEvent) {
    this.ray.setFromCamera(this.pointer(e), this.camera);
    const hit = this.ray.intersectObjects(this.storeys.map((s) => s.root), true)[0];
    for (let o: Object3D | null = hit?.object ?? null; o; o = o.parent) if (typeof o.userData.floor === "number") return o.userData.floor as number;
    return null;
  }

  private hover(tile: Mesh | null) {
    if (tile === this.hovered) return;
    this.hovered = tile;
    this.paint();
    this.invalidate();
  }

  private onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || e.buttons) return;
    const tile = this.tileAt(e);
    this.hover(tile);
    this.renderer.domElement.style.cursor = tile || this.floorAt(e) !== null ? "pointer" : "grab";
  };

  private onPointerUp = (e: PointerEvent) => {
    const from = this.downAt;
    this.downAt = null;
    if (!from || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 6) return; // 끌기는 돌리기다
    const tile = this.tileAt(e);
    if (tile) {
      this.events.onPickRoom(tile.userData.room as DemoRoom);
      return;
    }
    const floor = this.floorAt(e);
    if (floor !== null) this.events.onPickFloor(floor);
  };
}
