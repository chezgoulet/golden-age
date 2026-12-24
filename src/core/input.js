// Central input: keyboard, mouse (with pointer-lock look), and gamepad.
// Bindings are remappable and persisted by settings.
export const DEFAULT_BINDINGS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft'],
  crouch: ['ControlLeft', 'KeyC'],
  interact: ['KeyE'],
  toggleView: ['KeyV'],
  drawWeapon: ['KeyQ'],
  fireWeapon: ['KeyF'],
  reloadWeapon: ['KeyR'],
  fire: ['Space'],
  raiseSails: ['KeyR'],
  lowerSails: ['KeyF'],
  braceLeft: ['KeyQ'],
  braceRight: ['KeyZ'],
  map: ['KeyM'],
  log: ['KeyL'],
  radial: ['KeyG'],
  attackTown: ['KeyX'],
  shotRound: ['Digit1'],
  shotChain: ['Digit2'],
  shotGrape: ['Digit3'],
  pause: ['Escape'],
  timeSkip: ['KeyT'],
  attackHigh: ['KeyI'],
  attackMid: ['KeyJ'],
  attackLow: ['KeyK'],
  attackLeft: ['KeyU'],
  attackRight: ['KeyO'],
  parry: ['KeyH'],
  feint: ['KeyN'],
  pistol: ['KeyP'],
  kick: ['KeyB'],
  dodge: ['KeyV'],
  takeDown: ['KeyE'],
  dig: ['KeyE'],
  photo: ['KeyF2'],
  danceUp: ['KeyW'],
  danceDown: ['KeyS'],
  danceLeft: ['KeyA'],
  danceRight: ['KeyD'],
};

const GAMEPAD_MAP = {
  0: 'interact', 1: 'parry', 2: 'fire', 3: 'attackMid', 4: 'raiseSails', 5: 'lowerSails',
  6: 'map', 7: 'pause', 8: 'pause', 9: 'radial', 10: 'sprint', 11: 'crouch', 12: 'attackHigh', 13: 'attackLow',
  14: 'dodge', 15: 'pistol',
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.bindings = structuredClone(DEFAULT_BINDINGS);
    this.down = new Set();
    this.pressedSet = new Set();
    this.releasedSet = new Set();
    this.mouse = { dx: 0, dy: 0, wheel: 0, buttons: new Set(), pressed: new Set() };
    this.look = { x: 0, y: 0 };
    this.enabled = true;
    this.pointerLocked = false;
    this.sensitivity = 0.0022;
    this.axis = { x: 0, y: 0 };
    this.gamepadConnected = false;
    this._gpPrev = new Set();
    this._install();
  }
  _install() {
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.down.add(e.code);
      for (const [action, codes] of Object.entries(this.bindings)) if (codes.includes(e.code)) this.pressedSet.add(action);
    });
    window.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
      for (const [action, codes] of Object.entries(this.bindings)) if (codes.includes(e.code)) this.releasedSet.add(action);
    });
    window.addEventListener('blur', () => { this.down.clear(); this.mouse.buttons.clear(); });

    const isGameCanvas = (e) => e.target === this.canvas;
    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (isGameCanvas(e) && !this.pointerLocked && e.button === 0) this.requestLock();
      this.mouse.buttons.add(e.button); this.mouse.pressed.add(e.button);
    });
    window.addEventListener('mouseup', (e) => { this.mouse.buttons.delete(e.button); });
    window.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.pointerLocked) {
        this.mouse.dx += e.movementX || 0;
        this.mouse.dy += e.movementY || 0;
        this.look.x -= (e.movementX || 0) * this.sensitivity;
        this.look.y -= (e.movementY || 0) * this.sensitivity;
        this.look.y = Math.max(-1.2, Math.min(1.2, this.look.y));
      } else if (this.mouse.buttons.has(0) && isGameCanvas(e)) {
        this.look.x -= (e.movementX || 0) * this.sensitivity * 0.6;
        this.look.y = Math.max(-1.2, Math.min(1.2, this.look.y - (e.movementY || 0) * this.sensitivity * 0.6));
      }
    });
    this.canvas.addEventListener('wheel', (e) => { this.mouse.wheel += Math.sign(e.deltaY); }, { passive: true });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
      this.emit('lockchange', this.pointerLocked);
    });
    window.addEventListener('gamepadconnected', () => { this.gamepadConnected = true; });
    window.addEventListener('gamepaddisconnected', () => { this.gamepadConnected = false; });
  }
  requestLock() {
    try { this.canvas.requestPointerLock?.(); } catch { /* ignore */ }
  }
  releaseLock() { if (document.pointerLockElement) document.exitPointerLock(); }
  emit() {}
  isDown(action) {
    if (!this.enabled) return false;
    const codes = this.bindings[action];
    return codes ? codes.some((c) => this.down.has(c)) : false;
  }
  pressed(action) {
    if (!this.enabled) return false;
    if (this.pressedSet.has(action)) return true;
    const codes = this.bindings[action];
    return codes ? codes.some((c) => this.down.has(c) && this._firstFrame?.has(c)) : false;
  }
  consume(action) {
    if (this.pressedSet.has(action)) { this.pressedSet.delete(action); return true; }
    return false;
  }
  mousePressed(btn = 0) { return this.enabled && this.mouse.pressed.has(btn); }
  consumeMouse(btn = 0) {
    if (this.mouse.pressed.has(btn)) { this.mouse.pressed.delete(btn); return true; }
    return false;
  }
  lookDelta() {
    const dx = this.mouse.dx, dy = this.mouse.dy;
    this.mouse.dx = 0; this.mouse.dy = 0;
    return { dx, dy };
  }
  update() {
    // Gamepad
    const pads = navigator.getGamepads?.() || [];
    const gp = pads.find((p) => p && p.connected);
    this.axis.x = 0; this.axis.y = 0;
    if (gp) {
      const dz = (v) => (Math.abs(v) < 0.16 ? 0 : v);
      this.axis.x = dz(gp.axes[0] || 0);
      this.axis.y = dz(gp.axes[1] || 0);
      const lx = dz(gp.axes[2] || 0), ly = dz(gp.axes[3] || 0);
      if (lx || ly) { this.look.x -= lx * 0.045; this.look.y = Math.max(-1.2, Math.min(1.2, this.look.y - ly * 0.04)); }
      for (const [idx, action] of Object.entries(GAMEPAD_MAP)) {
        const b = gp.buttons[idx];
        const isDown = b && (b.pressed || b.value > 0.5);
        if (isDown && !this._gpPrev.has(idx)) { this.pressedSet.add(action); this.down.add(`GP${idx}`); }
        if (!isDown && this._gpPrev.has(idx)) this.releasedSet.add(action);
        if (isDown) this._gpPrev.add(idx); else this._gpPrev.delete(idx);
      }
    }
  }
  endFrame() {
    this.pressedSet.clear();
    this.mouse.pressed.clear();
    this.mouse.wheel = 0;
    this.releasedSet.clear();
  }
  setBinding(action, code) {
    for (const [a, codes] of Object.entries(this.bindings)) {
      const i = codes.indexOf(code);
      if (i >= 0 && a !== action) codes.splice(i, 1);
    }
    this.bindings[action] = [code];
  }
  serialize() { return { bindings: this.bindings, sensitivity: this.sensitivity }; }
  load(data = {}) {
    if (data.bindings) this.bindings = { ...structuredClone(DEFAULT_BINDINGS), ...data.bindings };
    if (data.sensitivity) this.sensitivity = data.sensitivity;
  }
}
