// Keyboard, mouse, touch and gamepad folded into one small state object that
// the game reads once per frame.

import { clamp } from './util.js';

const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'jump',
  ShiftLeft: 'dash', ShiftRight: 'dash', KeyK: 'dash',
  KeyE: 'act', KeyF: 'act', Enter: 'act',
  KeyQ: 'wire', KeyR: 'wire', KeyC: 'wire',
  KeyX: 'over',
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.held = Object.create(null);
    this.pressed = Object.create(null); // edge-triggered, cleared each frame
    this.lookX = 0;
    this.lookY = 0;
    this.stick = { x: 0, y: 0, id: null, ox: 0, oy: 0 };
    this.lookTouch = { id: null, x: 0, y: 0 };
    this.dragging = false;
    this.locked = false;
    this.enabled = false;
    this.usedTouch = false;
    this.onPause = () => {};
    this.onMute = () => {};
    this._bind();
  }

  _down(name) {
    if (!this.held[name]) this.pressed[name] = true;
    this.held[name] = true;
  }

  _up(name) {
    this.held[name] = false;
  }

  _bind() {
    addEventListener('keydown', (e) => {
      if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.code === 'Escape' || e.code === 'KeyP') {
        this.onPause();
        return;
      }
      if (e.code === 'KeyM') {
        this.onMute();
        return;
      }
      const name = KEYMAP[e.code];
      if (!name) return;
      if (this.enabled) e.preventDefault();
      if (!e.repeat) this._down(name);
    });
    addEventListener('keyup', (e) => {
      const name = KEYMAP[e.code];
      if (name) this._up(name);
    });
    addEventListener('blur', () => {
      for (const k in this.held) this.held[k] = false;
    });

    const c = this.canvas;
    c.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (e.button === 0 && !this.locked) {
        this.dragging = true;
        this.requestLock();
      } else if (e.button === 0) {
        this._down('dash');
      }
      if (e.button === 2) this._down('act');
      if (e.button === 1) {
        e.preventDefault(); // no autoscroll
        this._down('wire');
      }
    });
    addEventListener('mouseup', (e) => {
      this.dragging = false;
      if (e.button === 0) this._up('dash');
      if (e.button === 2) this._up('act');
      if (e.button === 1) this._up('wire');
    });
    addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.locked || this.dragging) {
        this.lookX += e.movementX || 0;
        this.lookY += e.movementY || 0;
      }
    });
    // some frames only grant pointer lock on a full click
    c.addEventListener('click', () => {
      if (this.enabled && !this.locked) this.requestLock();
    });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === c;
    });
    document.addEventListener('pointerlockerror', () => {
      this.locked = false;
    });

    // Touch: left half of the screen is a floating stick, right half drags the camera.
    const opts = { passive: false };
    c.addEventListener('touchstart', (e) => {
      this.usedTouch = true;
      if (!this.enabled) return;
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.clientX < innerWidth * 0.45 && this.stick.id === null) {
          Object.assign(this.stick, { id: t.identifier, ox: t.clientX, oy: t.clientY, x: 0, y: 0 });
          this._stickEvent?.(true, t.clientX, t.clientY, 0, 0);
        } else if (this.lookTouch.id === null) {
          Object.assign(this.lookTouch, { id: t.identifier, x: t.clientX, y: t.clientY });
        }
      }
    }, opts);
    c.addEventListener('touchmove', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === this.stick.id) {
          const max = 56;
          let dx = t.clientX - this.stick.ox;
          let dy = t.clientY - this.stick.oy;
          const len = Math.hypot(dx, dy);
          if (len > max) {
            dx *= max / len;
            dy *= max / len;
          }
          this.stick.x = dx / max;
          this.stick.y = dy / max;
          this._stickEvent?.(true, this.stick.ox, this.stick.oy, dx, dy);
        } else if (t.identifier === this.lookTouch.id) {
          this.lookX += (t.clientX - this.lookTouch.x) * 2.2;
          this.lookY += (t.clientY - this.lookTouch.y) * 2.2;
          this.lookTouch.x = t.clientX;
          this.lookTouch.y = t.clientY;
        }
      }
    }, opts);
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.stick.id) {
          Object.assign(this.stick, { id: null, x: 0, y: 0 });
          this._stickEvent?.(false, 0, 0, 0, 0);
        }
        if (t.identifier === this.lookTouch.id) this.lookTouch.id = null;
      }
    };
    c.addEventListener('touchend', end, opts);
    c.addEventListener('touchcancel', end, opts);
  }

  // Wire an on-screen button (touch) to a named action.
  bindButton(el, name) {
    const down = (e) => {
      e.preventDefault();
      this.usedTouch = true;
      this._down(name);
      el.classList.add('is-down');
    };
    const up = (e) => {
      e.preventDefault();
      this._up(name);
      el.classList.remove('is-down');
    };
    el.addEventListener('touchstart', down, { passive: false });
    el.addEventListener('touchend', up, { passive: false });
    el.addEventListener('touchcancel', up, { passive: false });
  }

  onStick(fn) {
    this._stickEvent = fn;
  }

  requestLock() {
    if (this.usedTouch) return;
    try {
      const p = this.canvas.requestPointerLock?.();
      if (p && p.catch) p.catch(() => {});
    } catch {
      /* drag-to-look still works when pointer lock is refused */
    }
  }

  releaseLock() {
    try {
      if (document.pointerLockElement) document.exitPointerLock();
    } catch { /* nothing to release */ }
  }

  // Read the gamepad. Once a frame, before anything asks what is pressed.
  poll() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let pad = null;
    for (const p of pads) if (p && p.connected && p.mapping === 'standard') { pad = p; break; }
    const prev = this._padPrev || {};
    const now = {};
    let ax = 0, ay = 0;
    if (pad) {
      const dz = (v) => (Math.abs(v) < 0.18 ? 0 : v);
      ax = dz(pad.axes[0]);
      ay = dz(pad.axes[1]);
      this.lookX += dz(pad.axes[2]) * 14;
      this.lookY += dz(pad.axes[3]) * 9;
      now.jump = pad.buttons[0]?.pressed;
      now.dash = pad.buttons[2]?.pressed || pad.buttons[7]?.pressed || pad.buttons[5]?.pressed;
      now.act = pad.buttons[1]?.pressed || pad.buttons[3]?.pressed;
      now.wire = pad.buttons[4]?.pressed || pad.buttons[6]?.pressed;
      now.over = pad.buttons[10]?.pressed || pad.buttons[11]?.pressed; // press either stick
      now.pause = pad.buttons[9]?.pressed;
      for (const k of ['jump', 'dash', 'act', 'wire', 'over']) {
        if (now[k] && !prev[k]) this._down(k);
        if (!now[k] && prev[k]) this._up(k);
      }
      if (now.pause && !prev.pause) this.onPause();
    }
    this._padPrev = now;
    this._padAxis = { x: ax, y: ay };
  }

  // Movement as a vector: x is right, y is forward. Length is at most 1.
  move() {
    let x = (this.held.right ? 1 : 0) - (this.held.left ? 1 : 0);
    let y = (this.held.up ? 1 : 0) - (this.held.down ? 1 : 0);
    x += this.stick.x + (this._padAxis?.x || 0);
    y += -this.stick.y - (this._padAxis?.y || 0);
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x: clamp(x, -1, 1), y: clamp(y, -1, 1) };
  }

  consumeLook() {
    const out = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return out;
  }

  endFrame() {
    for (const k in this.pressed) this.pressed[k] = false;
  }
}
