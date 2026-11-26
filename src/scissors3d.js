import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const MODEL_LEN = 3.45; // tang-to-tip length of the Blender model, in model units
const CUT_OFFSET = 0.42; // where the blades meet (cut point), ahead of the pivot
const TMP = new THREE.Vector3();

/** Real-time chrome scissors that live in a fixed full-screen canvas above the page. */
export class Scissors3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    this.camera.position.set(0, 0, 14);
    this.scene.environment = this.#makeEnvironment();

    this.root = new THREE.Group();
    this.heading = new THREE.Group();
    this.rollGroup = new THREE.Group();
    this.root.add(this.heading);
    this.heading.add(this.rollGroup);
    this.scene.add(this.root);
    this.root.visible = false;

    this.hair = new HairBits(this.scene);
    this.pose = null; // smoothed pose
    this.ready = false;
    this.wasVisible = false;
    this.resize();
  }

  async load(url) {
    const gltf = await new GLTFLoader().loadAsync(url);
    const byName = (n) => gltf.scene.getObjectByName(n);
    this.pieceA = byName('PieceA');
    this.pieceB = byName('PieceB');
    const screw = byName('Screw');
    for (const o of [this.pieceA, this.pieceB, screw]) {
      o.parent.remove(o);
      o.position.set(0, 0, 0);
      o.traverse((m) => {
        if (!m.isMesh) return;
        const gold = o === screw;
        m.material = new THREE.MeshPhysicalMaterial({
          color: gold ? 0xffc46b : 0xf2f3f6,
          metalness: 1,
          roughness: gold ? 0.2 : 0.11,
          clearcoat: gold ? 0 : 0.6,
          clearcoatRoughness: 0.08,
          envMapIntensity: gold ? 1.2 : 1.35,
        });
      });
      this.rollGroup.add(o);
    }
    this.ready = true;
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.vw = w;
    this.vh = h;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, w < 800 ? 2 : 1.75));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const visH = 2 * this.camera.position.z * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    this.wpp = visH / h; // world units per CSS pixel on the z=0 plane
  }

  screenToWorld(x, y, out = new THREE.Vector3()) {
    return out.set((x - this.vw / 2) * this.wpp, -(y - this.vh / 2) * this.wpp, 0);
  }

  /** Pixel length -> model scale */
  scaleFor(px) {
    return (px * this.wpp) / MODEL_LEN;
  }

  /**
   * target: { visible, x, y (px, the cut point), heading (rad), roll, theta (half-open, rad), lengthPx, pivotAtPoint }
   */
  update(target, dt) {
    if (!this.ready) return;
    if (target.visible && !this.pose) this.pose = { ...target };
    if (this.pose && target.visible) {
      const k = 1 - Math.exp(-dt * (target.snap ?? 10));
      const p = this.pose;
      if (!this.wasVisible && target.visible) Object.assign(p, target); // teleport on (re)appear
      p.x += (target.x - p.x) * k;
      p.y += (target.y - p.y) * k;
      p.heading += shortAngle(p.heading, target.heading) * k;
      p.roll += (target.roll - p.roll) * k;
      p.theta += (target.theta - p.theta) * Math.min(1, k * 1.8);
      p.lengthPx += (target.lengthPx - p.lengthPx) * k;
      p.offset = target.offset;

      const s = this.scaleFor(p.lengthPx);
      this.root.scale.setScalar(s);
      this.heading.rotation.z = p.heading;
      this.rollGroup.rotation.x = p.roll;
      this.rollGroup.rotation.y = Math.sin(performance.now() * 0.0007) * 0.12;
      this.pieceA.rotation.z = p.theta;
      this.pieceB.rotation.z = -p.theta;
      this.screenToWorld(p.x, p.y, this.root.position);
      // shift so the cut point (not the pivot) sits on the target
      const off = (p.offset ?? CUT_OFFSET) * s;
      this.root.position.x -= Math.cos(p.heading) * off;
      this.root.position.y -= Math.sin(p.heading) * off;
    }
    this.root.visible = !!target.visible;
    this.wasVisible = this.root.visible;

    const ex = target.light ? 1.25 : 1.0;
    this.renderer.toneMappingExposure += (ex - this.renderer.toneMappingExposure) * Math.min(1, dt * 4);
    this.hair.update(dt, this.wpp, this.vh);
    if (this.root.visible || this.hair.alive > 0 || this.needsClear) {
      this.renderer.render(this.scene, this.camera);
      this.needsClear = this.root.visible || this.hair.alive > 0;
    }
  }

  /** world position of the current cut point */
  cutPointWorld(out = new THREE.Vector3()) {
    if (!this.pose) return out.set(0, 0, 0);
    return this.screenToWorld(this.pose.x, this.pose.y, out);
  }

  burst(count = 12, dir = 1) {
    if (!this.pose || !this.root.visible) return;
    this.cutPointWorld(TMP);
    this.hair.spawn(TMP, count, this.scaleFor(this.pose.lengthPx), dir);
  }

  #makeEnvironment() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = new THREE.Scene();
    env.add(new THREE.Mesh(new THREE.BoxGeometry(30, 30, 30), new THREE.MeshBasicMaterial({ color: 0x1a1a1e, side: THREE.BackSide })));
    const panel = (w, h, hex, k, pos) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), side: THREE.DoubleSide }),
      );
      m.position.set(...pos);
      m.lookAt(0, 0, 0);
      env.add(m);
    };
    // Big soft key in front + barber-pole red / blue wings: the mirror-flat blades sweep across them.
    panel(11, 8, 0xffffff, 2.3, [0, 2.2, 9]);
    panel(6, 11, 0xff1418, 3.4, [-8.5, 0.5, 5]);
    panel(6, 11, 0x2350ff, 3.6, [8.5, 0.5, 5]);
    panel(16, 4, 0xffffff, 2.8, [0, 9.5, 2]); // top softbox
    panel(14, 4, 0xfff1dc, 1.3, [0, -8.5, 5]); // warm floor bounce
    panel(3, 10, 0xff1418, 2.0, [-9, 0, -4]);
    panel(3, 10, 0x2350ff, 2.4, [9, 0, -4]);
    panel(10, 6, 0xffffff, 1.2, [0, 0, -10]);
    const rt = pmrem.fromScene(env, 0.035);
    pmrem.dispose();
    return rt.texture;
  }
}

function shortAngle(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Instanced little hair clippings that fall under gravity. */
class HairBits {
  constructor(scene, max = 520) {
    const geo = new THREE.CylinderGeometry(0.5, 0.5, 1, 5, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0x3a281c, roughness: 0.42, metalness: 0.1, envMapIntensity: 0.9 });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.max = max;
    this.items = [];
    this.alive = 0;
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.s = new THREE.Vector3();
  }

  spawn(at, count, scale, dir) {
    for (let i = 0; i < count; i++) {
      if (this.items.length >= this.max) this.items.shift();
      const sp = (0.5 + Math.random() * 1.6) * scale * 3.2;
      const a = Math.random() * Math.PI * 2;
      this.items.push({
        p: at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.25 * scale, (Math.random() - 0.5) * 0.12 * scale, (Math.random() - 0.5) * 0.3 * scale)),
        v: new THREE.Vector3(Math.cos(a) * sp * 0.6 + dir * scale * 0.9, Math.abs(Math.sin(a)) * sp * 0.55, (Math.random() - 0.5) * sp),
        r: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        w: new THREE.Vector3((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16),
        len: (0.06 + Math.random() * 0.18) * scale,
        th: (0.0075 + Math.random() * 0.006) * scale,
        life: 0,
      });
    }
  }

  update(dt, wpp, vh) {
    const g = 2600 * wpp; // px/s² converted to world units
    const floor = -(vh / 2 + 60) * wpp;
    let n = 0;
    const keep = [];
    for (const it of this.items) {
      it.life += dt;
      it.v.y -= g * dt;
      it.v.multiplyScalar(Math.pow(0.35, dt)); // air drag: hair floats
      it.v.x += Math.sin(it.life * 5 + it.r.x) * 40 * wpp * dt; // flutter
      it.p.addScaledVector(it.v, dt);
      it.r.addScaledVector(it.w, dt);
      if (it.p.y < floor || it.life > 6) continue;
      keep.push(it);
      this.e.set(it.r.x, it.r.y, it.r.z);
      this.q.setFromEuler(this.e);
      this.s.set(it.th, it.len, it.th);
      this.m.compose(it.p, this.q, this.s);
      this.mesh.setMatrixAt(n++, this.m);
    }
    this.items = keep;
    this.mesh.count = n;
    this.alive = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
