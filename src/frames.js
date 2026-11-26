/**
 * Scroll-video frame store.
 * - Downloads every frame once as a compressed Blob (a few MB total).
 * - Keeps only a window of frames around the playhead decoded (off the main thread via
 *   createImageBitmap). With a GPU sink, each decoded frame is uploaded once and the CPU copy is
 *   closed immediately; otherwise ImageBitmaps are kept for 2D-canvas drawing.
 * - Frames outside the window are released, so memory stays bounded however long the video.
 */
export class FrameStore {
  constructor({ count, src, step = 1, window = 8, concurrency = 2, sink = null }) {
    this.count = count;
    this.src = src;
    this.setStep(step);
    this.window = window;
    this.concurrency = concurrency;
    this.sink = sink; // { upload(i, bitmap), drop(i) }
    this.blobs = new Map();
    this.ready = new Map(); // i -> ImageBitmap (2D) | true (uploaded to sink)
    this.pending = new Set();
    this.active = 0;
    this.center = 0;
    this.dir = 1;
    this.canBitmap = typeof createImageBitmap === 'function';
    this.onFrameReady = null;
  }

  setStep(step) {
    this.step = step;
    const idx = [];
    for (let i = 0; i < this.count; i += step) idx.push(i);
    if (idx[idx.length - 1] !== this.count - 1) idx.push(this.count - 1);
    this.indices = idx;
  }

  /**
   * Phase 1: fetch only the critical subset (opening frames + a coarse skeleton) with full bandwidth.
   * Resolves when those are in. Call streamRest() afterwards for everything else.
   */
  load(onProgress) {
    const order = [];
    const seen = new Set();
    const add = (i) => { if (!seen.has(i)) { seen.add(i); order.push(i); } };
    const ix = this.indices;
    const spread = (k) => { for (let j = 0; j < ix.length; j += k) add(ix[j]); };
    for (let j = 0; j < Math.min(3, ix.length); j++) add(ix[j]);
    spread(Math.max(1, Math.round(30 / this.step)));
    const critical = order.length;
    spread(Math.max(1, Math.round(10 / this.step)));
    spread(Math.max(1, Math.round(4 / this.step)));
    spread(2);
    spread(1);
    this.restOrder = order.slice(critical);
    let done = 0;
    return this.#fetchAll(order.slice(0, critical), 6, () => onProgress?.(++done / critical));
  }

  /** Phase 2: stream the remaining frames in the background (lower concurrency, low priority). */
  streamRest() {
    if (!this.restOrder || this.streaming) return Promise.resolve();
    this.streaming = true;
    return this.#fetchAll(this.restOrder, 3, null, 'low');
  }

  #fetchAll(list, workers, onEach, priority = 'high') {
    let next = 0;
    const worker = async () => {
      while (next < list.length) {
        const i = list[next++];
        if (this.blobs.has(i)) continue;
        try {
          const res = await fetch(this.src(i), { priority });
          if (res.ok) {
            this.blobs.set(i, await res.blob());
            this.#schedule();
          }
        } catch (e) { /* skip missing frame */ }
        onEach?.();
      }
    };
    return Promise.all(Array.from({ length: Math.min(workers, list.length) }, worker));
  }

  /** Tell the store where the playhead is (continuous frame position). */
  seek(f) {
    const c = Math.round(f);
    if (c !== this.center) this.dir = c > this.center ? 1 : -1;
    this.center = c;
    this.#evict();
    this.#schedule();
  }

  #inWindow(i) {
    const ahead = this.dir > 0 ? this.window * 1.6 : this.window * 0.6;
    const behind = this.dir > 0 ? this.window * 0.6 : this.window * 1.6;
    return i >= this.center - behind * this.step && i <= this.center + ahead * this.step;
  }

  #release(i) {
    const r = this.ready.get(i);
    if (r === true) this.sink?.drop(i);
    else r?.close?.();
    this.ready.delete(i);
  }

  #evict() {
    for (const i of [...this.ready.keys()]) if (!this.#inWindow(i)) this.#release(i);
  }

  #schedule() {
    if (this.active >= this.concurrency) return;
    const want = [];
    for (const i of this.indices) {
      if (this.#inWindow(i) && this.blobs.has(i) && !this.ready.has(i) && !this.pending.has(i)) want.push(i);
    }
    want.sort((a, b) => Math.abs(a - this.center) - Math.abs(b - this.center));
    while (this.active < this.concurrency && want.length) this.#decode(want.shift());
  }

  async #decode(i) {
    this.pending.add(i);
    this.active++;
    try {
      const blob = this.blobs.get(i);
      let bmp;
      if (this.canBitmap) {
        bmp = await createImageBitmap(blob, this.sink ? { premultiplyAlpha: 'premultiply' } : undefined);
      } else {
        const img = new Image();
        img.src = URL.createObjectURL(blob);
        await img.decode();
        bmp = img;
      }
      if (this.#inWindow(i)) {
        if (this.sink) {
          this.sink.upload(i, bmp);
          bmp.close?.(); // the GPU has it now
          this.ready.set(i, true);
        } else {
          this.ready.set(i, bmp);
        }
        this.onFrameReady?.(i);
      } else {
        bmp.close?.();
      }
    } catch (e) { /* undecodable frame */ }
    this.pending.delete(i);
    this.active--;
    this.#schedule();
  }

  get(i) {
    return this.ready.get(i);
  }

  /** [a, b, t]: indices of the two decoded frames to blend at position f (b = -1 if only one), or null. */
  pair(f) {
    const ix = this.indices;
    let lo = 0;
    let hi = ix.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (ix[mid] <= f) lo = mid; else hi = mid;
    }
    const a = ix[lo];
    const b = ix[Math.min(lo + 1, ix.length - 1)];
    const t = b === a ? 0 : Math.min(1, Math.max(0, (f - a) / (b - a)));
    const hasA = this.ready.has(a);
    const hasB = this.ready.has(b);
    if (hasA && hasB) return [a, b, t];
    if (hasA || hasB) return [hasA ? a : b, -1, 0];
    let best = -1;
    let bd = Infinity;
    for (const i of this.ready.keys()) {
      const d = Math.abs(i - f);
      if (d < bd) { bd = d; best = i; }
    }
    return best >= 0 ? [best, -1, 0] : null;
  }

  dispose() {
    for (const i of [...this.ready.keys()]) this.#release(i);
  }
}
