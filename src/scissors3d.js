import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const MODEL_LEN = 3.45; // tang-to-tip length of the Blender model, in model units
const CUT_OFFSET = 0.42; // where the blades meet (cut point), ahead of the pivot
const TMP = new THREE.Vector3();

/**
 * Real-time chrome scissors drawn in a fixed canvas above the page.
 * The canvas is only as big as it needs to be: full-screen while cutting (or while hair falls),
 * a small box hugging the scissors while they rest at the screen edge, and display:none when
 * hidden — weak GPUs never composite a big transparent layer they don't need.
 */
export class Scissors3D {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: settings.glDpr >= 1.5, powerPreference: 'high-performance', stencil: false });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    this.camera.position.set(0, 0, 14);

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
    this.lastSig = '';
    this.lost = false;
    this.mode = 'none';
    canvas.style.display = 'none';
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; canvas.style.display = 'none'; });
    this.resize();
  }

  setSettings(settings) {
    this.settings = settings;
    this.resize();
    this.lastSig = '';
  }

  /**
   * Staged, non-blocking init: every heavy step yields to idle time so it never lands on a scroll
   * frame, and shaders are compiled up front so the scissors' first appearance costs nothing.
   */
  async load(url) {
    const idle = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 500 }) : setTimeout(r, 30)));
    await idle();
    this.scene.environment = this.#makeEnvironment();
    await idle();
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
        const base = { color: gold ? 0xffc46b : 0xf2f3f6, metalness: 1, roughness: gold ? 0.2 : 0.11, envMapIntensity: gold ? 1.2 : 1.35 };
        // clearcoat (physical) only where the GPU can afford the heavier shader
        m.material = this.settings.physical
          ? new THREE.MeshPhysicalMaterial({ ...base, clearcoat: gold ? 0 : 0.6, clearcoatRoughness: 0.08 })
          : new THREE.MeshStandardMaterial(base);
      });
      this.rollGroup.add(o);
    }
    await idle();
    this.root.visible = true;
    if (this.renderer.extensions.has('KHR_parallel_shader_compile')) {
      await this.renderer.compileAsync(this.scene, this.camera); // links in parallel, off the frame
    } else {
      this.renderer.compile(this.scene, this.camera); // still inside an idle slot
    }
    await idle();
    // warm-up draw (uploads buffers/textures) while the canvas is still hidden
    this.renderer.setSize(8, 8, false);
    this.renderer.render(this.scene, this.camera);
    this.root.visible = false;
    this.mode = 'none';
    this.ready = true;
  }

  resize(w = window.innerWidth, h = window.innerHeight) {
    this.vw = w;
    this.vh = h;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.settings.glDpr));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const visH = 2 * this.camera.position.z * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    this.wpp = visH / h; // world units per CSS pixel on the z=0 plane
    const m = this.mode;
    this.mode = 'none';
    if (m === 'full') this.#setMode('full');
    this.lastSig = '';
  }

  #setMode(mode, box) {
    const c = this.canvas;
    if (mode === 'hidden') {
      if (this.mode !== 'hidden') c.style.display = 'none';
      this.mode = 'hidden';
      return false;
    }
    if (this.mode === 'hidden' || this.mode === 'none') c.style.display = 'block';
    if (mode === 'full') {
      if (this.mode !== 'full') {
        this.renderer.setSize(this.vw, this.vh, false);
        c.style.width = `${this.vw}px`;
        c.style.height = `${this.vh}px`;
        c.style.transform = 'none';
        this.camera.clearViewOffset();
        this.mode = 'full';
        return true;
      }
      return false;
    }
    // box: render only the sub-frustum around the scissors
    let changed = false;
    if (this.mode !== 'box' || this.boxS !== box.s) {
      this.renderer.setSize(box.s, box.s, false);
      c.style.width = c.style.height = `${box.s}px`;
      this.boxS = box.s;
      this.mode = 'box';
      changed = true;
    }
    if (changed || box.x !== this.boxX || box.y !== this.boxY) {
      this.camera.setViewOffset(this.vw, this.vh, box.x, box.y, box.s, box.s);
      c.style.transform = `translate3d(${box.x}px,${box.y}px,0)`;
      this.boxX = box.x;
      this.boxY = box.y;
      changed = true;
    }
    return changed;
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
      this.rollGroup.rotation.y = this.settings.bob ? Math.sin(performance.now() * 0.0007) * 0.12 : 0;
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

    const ex = target.light ? 1.08 : 1.0;
    const r = this.renderer;
    r.toneMappingExposure += (ex - r.toneMappingExposure) * Math.min(1, dt * 4);
    if (Math.abs(ex - r.toneMappingExposure) < 0.002) r.toneMappingExposure = ex;
    this.hair.update(dt, this.wpp, this.vh);
    if (this.lost) return;

    // canvas footprint
    const pz = this.pose;
    let layoutChanged = false;
    if (!this.root.visible && this.hair.alive === 0) {
      layoutChanged = this.#setMode('hidden');
      this.lastSig = 'hidden';
      return;
    }
    if (this.hair.alive > 0) {
      layoutChanged = this.#setMode('full'); // clippings can fly anywhere
    } else {
      // a box hugging the scissors (centred on the pivot, not the cut point); size quantised so the
      // drawing buffer is only reallocated when the scissors change size class
      const len = Math.max(pz.lengthPx, target.lengthPx || 0);
      const sz = Math.ceil((len * 1.45) / 48) * 48;
      const offPx = ((pz.offset ?? CUT_OFFSET) * pz.lengthPx) / MODEL_LEN;
      const cx = pz.x - Math.cos(pz.heading) * offPx;
      const cy = pz.y + Math.sin(pz.heading) * offPx;
      layoutChanged = this.#setMode('box', { s: sz, x: Math.round(cx - sz / 2), y: Math.round(cy - sz / 2) });
    }

    // render on demand: skip the GPU entirely when nothing on screen changed
    const sig = this.root.visible && pz
      ? `${pz.x.toFixed(1)}|${pz.y.toFixed(1)}|${pz.heading.toFixed(3)}|${pz.roll.toFixed(3)}|${pz.theta.toFixed(3)}|${pz.lengthPx.toFixed(1)}|${this.rollGroup.rotation.y.toFixed(3)}|${r.toneMappingExposure.toFixed(3)}`
      : 'hidden';
    const changed = layoutChanged || sig !== this.lastSig || this.hair.alive > 0 || this.hair.wasAlive;
    this.hair.wasAlive = this.hair.alive > 0;
    if (!changed) return;
    this.lastSig = sig;
    r.render(this.scene, this.camera);
  }

  /** world position of the current cut point */
  cutPointWorld(out = new THREE.Vector3()) {
    if (!this.pose) return out.set(0, 0, 0);
    return this.screenToWorld(this.pose.x, this.pose.y, out);
  }

  burst(count = 12, dir = 1) {
    if (!this.pose || !this.root.visible || count <= 0) return;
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
    // product-studio key: a broad steel-grey fill with two narrow hot strips in front of it. The flat
    // blades read as grey metal; as they tilt with each snip, perspective drags a crisp streak along them.
    panel(14, 9, 0xd5d9e2, 0.55, [0, 5.4, 9.2]);
    panel(14, 1.0, 0xffffff, 3.8, [0, 5.6, 5.8]); // ~44°: crossed on each closing snip -> glint
    panel(14, 0.7, 0xffffff, 2.8, [0, 1.5, 8.2]);
    panel(14, 4, 0xfff6ea, 0.4, [0, -1.6, 9.5]);
    panel(6, 11, 0xff1418, 3.4, [-8.5, 0.5, 5]);
    panel(6, 11, 0x2350ff, 3.6, [8.5, 0.5, 5]);
    panel(16, 4, 0xffffff, 2.8, [0, 9.5, 2]); // top softbox
    panel(14, 4, 0xfff1dc, 1.3, [0, -8.5, 5]); // warm floor bounce
    panel(3, 10, 0xff1418, 2.0, [-9, 0, -4]);
    panel(3, 10, 0x2350ff, 2.4, [9, 0, -4]);
    panel(10, 6, 0xffffff, 1.2, [0, 0, -10]);
    const rt = pmrem.fromScene(env, 0.035, 0.1, 100, { size: 128 });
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
