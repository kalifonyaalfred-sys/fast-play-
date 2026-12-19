// Audio engine: play / pause / next / previous / repeat / shuffle / volume + 5-band equalizer

export const EQ_BANDS = [60, 230, 910, 3600, 14000];
export const EQ_PRESETS = {
  Flat:        [0, 0, 0, 0, 0],
  'Bass boost':[7, 5, 1, 0, 0],
  'Treble':    [0, 0, 1, 5, 7],
  Vocal:       [-2, 0, 4, 3, 0],
  Rock:        [5, 3, -1, 3, 5],
  Pop:         [-1, 3, 5, 3, -1],
  Dance:       [6, 4, 0, 2, 4]
};

const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

export class Player extends EventTarget {
  constructor() {
    super();
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.queue = [];          // items: { key, title, artist, ... }
    this.order = [];          // play order (indexes into queue)
    this.pos = -1;            // position inside order
    this.repeat = lsGet('fp_repeat', 'off');   // off | all | one
    this.shuffle = lsGet('fp_shuffle', false);
    this.volume = lsGet('fp_vol', 0.8);
    this.eqOn = lsGet('fp_eq_on', true);
    this.gains = lsGet('fp_eq', [0, 0, 0, 0, 0]);
    this.loader = async () => null;
    this.ctx = null;
    this._url = null;
    this._token = 0;

    const a = this.audio;
    a.addEventListener('timeupdate', () => this.emit('time'));
    a.addEventListener('loadedmetadata', () => this.emit('time'));
    a.addEventListener('play', () => this.emit('state'));
    a.addEventListener('pause', () => this.emit('state'));
    a.addEventListener('ended', () => this.onEnded());
    a.addEventListener('error', () => this.emit('error'));
  }

  emit(name, detail) { this.dispatchEvent(new CustomEvent(name, { detail })); }

  get current() { return this.queue[this.order[this.pos]] || null; }
  get playing() { return !this.audio.paused && !this.audio.ended; }

  /* ── audio graph (created on first play, needs a user gesture) ── */
  graph() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { this.audio.volume = this.volume; return; }
    this.ctx = new AC();
    const src = this.ctx.createMediaElementSource(this.audio);
    this.filters = EQ_BANDS.map((f, i) => {
      const b = this.ctx.createBiquadFilter();
      b.type = i === 0 ? 'lowshelf' : i === EQ_BANDS.length - 1 ? 'highshelf' : 'peaking';
      b.frequency.value = f; b.Q.value = 1;
      return b;
    });
    this.master = this.ctx.createGain();
    let node = src;
    for (const f of this.filters) { node.connect(f); node = f; }
    node.connect(this.master);
    this.master.connect(this.ctx.destination);
    this.audio.volume = 1;
    this.applyEq();
    this.master.gain.value = this.volume;
  }

  applyEq() {
    if (!this.filters) return;
    this.filters.forEach((f, i) => { f.gain.value = this.eqOn ? this.gains[i] : 0; });
  }

  setEq(gains, on = this.eqOn) {
    this.gains = gains.slice(); this.eqOn = on;
    lsSet('fp_eq', this.gains); lsSet('fp_eq_on', on);
    this.applyEq();
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    lsSet('fp_vol', this.volume);
    if (this.master) this.master.gain.value = this.volume; else this.audio.volume = this.volume;
    this.emit('volume');
  }

  /* ── queue ── */
  buildOrder(startIdx) {
    const idx = this.queue.map((_, i) => i);
    if (this.shuffle) {
      for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
      if (startIdx != null) { const at = idx.indexOf(startIdx); [idx[0], idx[at]] = [idx[at], idx[0]]; }
    }
    this.order = idx;
    this.pos = startIdx == null ? 0 : (this.shuffle ? 0 : startIdx);
  }

  async setQueue(items, startIdx = 0) {
    this.queue = items.slice();
    this.buildOrder(startIdx);
    await this.load(true);
  }

  toggleShuffle() {
    this.shuffle = !this.shuffle; lsSet('fp_shuffle', this.shuffle);
    if (this.queue.length) {
      const curIdx = this.order[this.pos];
      this.buildOrder(curIdx);
    }
    this.emit('mode');
  }

  cycleRepeat() {
    this.repeat = this.repeat === 'off' ? 'all' : this.repeat === 'all' ? 'one' : 'off';
    lsSet('fp_repeat', this.repeat);
    this.emit('mode');
  }

  async load(autoplay) {
    const item = this.current;
    if (!item) return;
    const token = ++this._token;
    this.graph();
    if (this.ctx?.state === 'suspended') { try { await this.ctx.resume(); } catch {} }
    this.emit('track');
    let blob = null;
    try { blob = await this.loader(item); } catch {}
    if (token !== this._token) return;
    if (!blob) { this.emit('error', 'missing'); return; }
    if (this._url) URL.revokeObjectURL(this._url);
    this._url = URL.createObjectURL(blob);
    this.audio.src = this._url;
    if (autoplay) { try { await this.audio.play(); } catch (e) { console.warn(e); } }
    this.emit('state');
  }

  async play() {
    if (!this.current) return;
    this.graph();
    if (this.ctx?.state === 'suspended') { try { await this.ctx.resume(); } catch {} }
    if (!this.audio.src) return this.load(true);
    try { await this.audio.play(); } catch (e) { console.warn(e); }
  }
  pause() { this.audio.pause(); }
  toggle() { return this.playing ? this.pause() : this.play(); }

  async next(auto = false) {
    if (!this.queue.length) return;
    if (this.pos + 1 < this.order.length) this.pos++;
    else if (this.repeat === 'all' || !auto) { this.pos = 0; if (this.shuffle) this.buildOrder(); }
    else { this.pause(); this.audio.currentTime = 0; this.emit('state'); return; }
    await this.load(true);
  }

  async prev() {
    if (!this.queue.length) return;
    if (this.audio.currentTime > 3) { this.audio.currentTime = 0; return; }
    this.pos = this.pos > 0 ? this.pos - 1 : this.order.length - 1;
    await this.load(true);
  }

  onEnded() {
    if (this.repeat === 'one') { this.audio.currentTime = 0; this.audio.play().catch(() => {}); return; }
    this.next(true);
  }

  seek(t) { if (isFinite(this.audio.duration)) this.audio.currentTime = Math.max(0, Math.min(this.audio.duration, t)); }

  stop() {
    this._token++;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    if (this._url) { URL.revokeObjectURL(this._url); this._url = null; }
    this.queue = []; this.order = []; this.pos = -1;
    this.emit('track'); this.emit('state');
  }

  /** Drop a song from the queue (e.g. it was moved to trash). */
  remove(key) {
    const cur = this.current;
    if (cur?.key === key) { this.stop(); return; }
    const idx = this.queue.findIndex(q => q.key === key);
    if (idx < 0) return;
    this.queue.splice(idx, 1);
    const curIdx = cur ? this.queue.indexOf(cur) : 0;
    this.buildOrder(curIdx);
    if (this.shuffle) { this.pos = this.order.indexOf(curIdx); }
  }
}
