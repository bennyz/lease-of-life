// Everything drawn in the DOM: the instrument panels, the scrolling terminal
// (mirrored onto the monitor in the sky), prompts and the menu screens.

import * as THREE from '../vendor/three/three.module.min.js';
import { FONT_MONO } from './kit.js';
import { fmtClock, clamp } from './util.js';
import { BOARDS } from './boards.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

const TERM_COLORS = { c8: '#9399b2', cy: '#f9e2af', cg: '#a6e3a1', cr: '#f38ba8', cb: '#89b4fa', cc: '#94e2d5', cm: '#cba6f7', cw: '#cdd6f4' };
const STAGES = ['lease', 'power', 'flash', 'boot', 'test', 'release'];
const _v = new THREE.Vector3();

// A shell transcript. Commands are typed out; output appears line by line.
export class Terminal {
  constructor(el, maxLines = 9) {
    this.el = el;
    this.max = maxLines;
    this.lines = [];
    this.pending = [];
    this.typing = null;
    this.gap = 0;
    this.dirty = true;
    this.monitor = null;
    this.monitorT = 0;
    this.board = '';
    this.inShell = false;
    this.title = 'jumpstarter';
  }

  clear() {
    this.lines = [];
    this.pending = [];
    this.typing = null;
    this.dirty = true;
  }

  _ps() {
    return this.inShell
      ? [['c8', 'jumpstarter '], ['cy', '\u26A1' + this.board + ' '], ['cw', '\u27A4 ']]
      : [['c8', 'jumpstarter '], ['cw', '$ ']];
  }

  // A command typed at the prompt.
  cmd(text) {
    this.pending.push({ spans: [...this._ps(), ['cw', text]], type: text.length });
  }

  // Narration, typed as a shell comment the way the real demo recording does it.
  note(text) {
    this.pending.push({ spans: [...this._ps(), ['c8', '# ' + text]], type: text.length + 2 });
  }

  out(text, cls = 'cw', id = null) {
    this.raw([[cls, text]], id);
  }

  info(text) {
    this.raw([['cb', 'INFO     '], ['cw', text]]);
  }

  warn(text) {
    this.raw([['cy', 'WARNING  '], ['cw', text]]);
  }

  // Structured line. With an id, a later call replaces the same line in place.
  raw(spans, id = null) {
    if (id) {
      const live = this.lines.find((l) => l.id === id) || this.pending.find((l) => l.id === id);
      if (live) {
        live.spans = spans;
        this.dirty = true;
        return;
      }
    }
    this.pending.push({ spans, type: 0, id });
  }

  update(dt) {
    if (this.pending.length > 7) {
      // far behind: catch up at once rather than narrating stale news
      for (const l of this.pending) this._push(l);
      this.pending = [];
      this.typing = null;
    }
    if (this.typing) {
      this.typing.shown += dt * 64;
      this.dirty = true;
      if (this.typing.shown >= this.typing.type) {
        this.typing.shown = Infinity;
        this.typing = null;
        this.gap = 0.12;
      }
    } else if (this.pending.length) {
      this.gap -= dt;
      if (this.gap <= 0) {
        const l = this.pending.shift();
        this._push(l);
        if (l.type > 0) {
          l.shown = 0;
          this.typing = l;
        } else {
          this.gap = 0.07;
        }
      }
    }
    if (this.dirty) {
      this._render();
      this.dirty = false;
      this.monitorDirty = true;
    }
    this.monitorT -= dt;
    if (this.monitor && this.monitorDirty && this.monitorT <= 0) {
      this._drawMonitor();
      this.monitorDirty = false;
      this.monitorT = 0.12;
    }
  }

  _push(l) {
    l.shown = Infinity;
    this.lines.push(l);
    if (this.lines.length > 40) this.lines.shift();
    this.dirty = true;
  }

  _visible(l) {
    // Spans with typing applied to the last span only.
    if (l.shown === Infinity) return l.spans;
    const last = l.spans[l.spans.length - 1];
    return [...l.spans.slice(0, -1), [last[0], last[1].slice(0, Math.floor(l.shown))]];
  }

  _render() {
    const rows = this.lines.slice(-this.max);
    let html = '';
    rows.forEach((l, i) => {
      const typing = l === this.typing;
      html += `<span class="ln${typing || (i === rows.length - 1 && !this.typing && l.type > 0) ? ' cursor' : ''}">`;
      for (const [cls, text] of this._visible(l)) html += `<span class="${cls}">${esc(text)}</span>`;
      html += '</span>';
    });
    this.el.innerHTML = html;
  }

  _drawMonitor() {
    const { canvas, texture } = this.monitor;
    const g = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    g.fillStyle = '#11111b';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#181825';
    g.fillRect(14, 14, W - 28, H - 28);
    g.fillStyle = '#1e1e2e';
    g.fillRect(14, 14, W - 28, 44);
    ['#f38ba8', '#f9e2af', '#a6e3a1'].forEach((c, i) => {
      g.fillStyle = c;
      g.beginPath();
      g.arc(44 + i * 26, 36, 8, 0, Math.PI * 2);
      g.fill();
    });
    g.font = `500 20px ${FONT_MONO}`;
    g.textBaseline = 'middle';
    g.fillStyle = '#9399b2';
    g.textAlign = 'center';
    g.fillText(this.title, W / 2, 37);
    g.textAlign = 'left';
    g.font = `500 25px ${FONT_MONO}`;
    if ('fontStretch' in g) g.fontStretch = 'condensed';
    const rows = this.lines.slice(-10);
    rows.forEach((l, i) => {
      let x = 40;
      const y = 96 + i * 37;
      for (const [cls, text] of this._visible(l)) {
        g.fillStyle = TERM_COLORS[cls] || TERM_COLORS.cw;
        g.fillText(text, x, y);
        x += g.measureText(text).width;
      }
      if (i === rows.length - 1) {
        g.fillStyle = '#f0ebdc';
        g.fillRect(x + 4, y - 14, 14, 28);
      }
    });
    texture.needsUpdate = true;
  }
}

export class UI {
  constructor() {
    this.hud = $('hud');
    this.term = new Terminal($('term'), matchMedia('(max-width: 860px)').matches ? 5 : 9);
    this.floats = [];
    this.toastT = 0;
    this.pointerEl = $('pointer');
    this.promptOn = false;
    this.lastClock = '';
    this.lastBits = -1;
  }

  showHud(on) {
    this.hud.hidden = !on;
  }

  screen(name) {
    for (const id of ['title', 'pause', 'results']) $(id).hidden = id !== name;
  }

  fade(on) {
    $('fade').classList.toggle('is-on', on);
  }

  setLease(name, board) {
    $('leaseName').textContent = name;
    $('leaseBoard').textContent = board;
  }

  clock(left, total, running) {
    const text = running || left < total ? fmtClock(left) : fmtClock(total);
    if (text !== this.lastClock) {
      $('leaseClock').textContent = text;
      this.lastClock = text;
    }
    $('leaseBar').style.transform = `scaleX(${clamp(left / total, 0, 1)})`;
    const el = $('lease');
    el.classList.toggle('is-low', running && left <= 30);
    el.classList.toggle('is-idle', !running);
  }

  hitLease() {
    const el = $('lease');
    el.classList.remove('is-hit');
    void el.offsetWidth;
    el.classList.add('is-hit');
    $('leaseGain').classList.remove('is-on');
    this._gainT = 0;
  }

  // Seconds won back: they add up beside the clock for a moment, then fade.
  gainLease(sec, full) {
    this._gain = (this._gainT > 0 ? this._gain : 0) + sec;
    this._gainT = 1.5;
    const el = $('leaseGain');
    el.textContent = full ? 'FULL' : `+${this._gain < 9.95 ? this._gain.toFixed(1) : Math.round(this._gain)}s`;
    el.classList.add('is-on');
  }

  combo(n, mult, frac, score) {
    if (score !== this._score) {
      this._score = score;
      $('scoreN').textContent = score.toLocaleString('en-US');
    }
    const on = n > 0;
    const el = $('combo');
    if (on !== this._comboOn) {
      this._comboOn = on;
      el.classList.toggle('is-on', on);
    }
    if (!on) return;
    if (mult !== this._mult) {
      this._mult = mult;
      $('comboMult').textContent = 'x' + mult;
      el.dataset.heat = mult >= 6 ? '3' : mult >= 4 ? '2' : mult >= 2 ? '1' : '0';
    }
    n = Math.floor(n);
    if (n !== this._comboN) {
      this._comboN = n;
      $('comboN').textContent = n;
    }
    $('comboBar').style.transform = `scaleX(${clamp(frac, 0, 1).toFixed(3)})`;
  }

  comboUp() {
    const el = $('comboMult');
    el.classList.remove('is-bump');
    void el.offsetWidth;
    el.classList.add('is-bump');
  }

  stage(stage, html) {
    const at = STAGES.indexOf(stage);
    document.querySelectorAll('#pipeline li').forEach((li, i) => {
      li.classList.toggle('is-done', i < at || stage === 'done');
      li.classList.toggle('is-now', i === at);
    });
    $('objective').innerHTML = html;
  }

  bits(n, total) {
    if (n === this.lastBits) return;
    this.lastBits = n;
    $('bitsCount').textContent = n;
    $('bitsTotal').textContent = '/' + total;
    const el = $('bits');
    el.classList.remove('is-bump');
    void el.offsetWidth;
    el.classList.add('is-bump');
  }

  // The overclock meter: filling, ready to go, or running down.
  overclock(state, charge) {
    this.hud.style.setProperty('--charge', clamp(charge, 0, 1).toFixed(3));
    this.hud.dataset.over = state;
  }

  // The jumper wires you carry: 'in' the pocket, 'out' on the map, on the way 'back'.
  wires(slots, ready) {
    const key = slots.join() + ready;
    if (key === this._wires) return;
    this._wires = key;
    for (const id of ['wires', 'tWire']) {
      const el = $(id);
      el.classList.toggle('is-ready', ready);
      const dots = el.querySelectorAll('i');
      slots.forEach((s, i) => {
        dots[i].className = s;
      });
    }
  }

  prompt(text, progress = 0, key = 'E') {
    const el = $('prompt');
    if (!text) {
      if (this.promptOn) el.hidden = true;
      this.promptOn = false;
      return;
    }
    if (!this.promptOn || this._promptText !== text) {
      $('promptText').textContent = text;
      $('promptKey').textContent = key;
      $('promptKey').hidden = !key;
      this._promptText = text;
      el.hidden = false;
    }
    this.promptOn = true;
    $('promptMeter').style.transform = `scaleX(${clamp(progress, 0, 1)})`;
  }

  toast(title, sub = '', cls = '') {
    const el = $('toast');
    el.querySelector('b').textContent = title;
    const s = el.querySelector('span');
    s.textContent = sub;
    s.style.display = sub ? '' : 'none';
    el.className = '';
    void el.offsetWidth;
    el.className = 'is-on ' + cls;
  }

  testbar(name, frac = 1) {
    const el = $('testbar');
    if (!name) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    if (this._testName !== name) {
      $('testName').textContent = name;
      this._testName = name;
    }
    const m = $('testMeter');
    m.style.transform = `scaleX(${clamp(frac, 0, 1)})`;
    m.style.background = frac < 0.3 ? 'var(--fail)' : 'var(--bolt)';
  }

  // The boss: its name, how many layers it has left, and how long the pad still holds it.
  boss(name, layers = 0, hold = null) {
    const el = $('bossbar');
    if (!name) {
      if (!el.hidden) this.hud.classList.remove('is-boss');
      el.hidden = true;
      return;
    }
    el.hidden = false;
    this.hud.classList.add('is-boss');
    const key = `${name} ${layers} ${hold === null}`;
    if (key !== this._boss) {
      this._boss = key;
      $('bossName').textContent = name;
      el.classList.toggle('is-held', hold !== null);
      el.querySelectorAll('.layers i').forEach((d, i) => d.classList.toggle('is-off', i >= layers));
    }
    $('bossMeter').style.transform = `scaleX(${hold === null ? 0 : clamp(hold, 0, 1).toFixed(3)})`;
  }

  float(pos, text, cls = '') {
    const el = document.createElement('span');
    el.textContent = text;
    el.className = cls;
    $('floats').appendChild(el);
    this.floats.push({ el, pos: pos.clone(), t: 0 });
    if (this.floats.length > 14) this.floats.shift().el.remove();
  }

  // Marker for the current objective: on the target when visible, an arrow at
  // the screen edge when it is not.
  pointer(target, camera, w, h, dist) {
    const el = this.pointerEl;
    if (!target) {
      el.hidden = true;
      return;
    }
    _v.copy(target).project(camera);
    const behind = _v.z > 1;
    let x = _v.x, y = _v.y;
    if (behind) {
      x = -x;
      y = -y;
    }
    const edge = behind || Math.abs(x) > 0.9 || Math.abs(y) > 0.84;
    if (edge) {
      const l = Math.max(Math.abs(x) / 0.9, Math.abs(y) / 0.8, 1e-3);
      if (behind && l < 1) {
        const k = 1 / Math.max(Math.hypot(x, y), 1e-3);
        x *= k;
        y *= k;
      } else {
        x /= l;
        y /= l;
      }
      x = clamp(x, -0.9, 0.9);
      y = clamp(y, -0.8, 0.8);
    }
    let sx = (x * 0.5 + 0.5) * w, sy = (-y * 0.5 + 0.5) * h;
    // keep clear of the panels: slide out through whichever side is nearest
    this._avoidT = (this._avoidT || 0) - 1;
    if (this._avoidT <= 0) {
      this._avoidT = 30;
      this._avoid = ['term', 'mission', 'lease', 'side', 'wires', 'over'].map((id) => $(id).getBoundingClientRect()).filter((r) => r.width > 0);
    }
    for (const r of this._avoid) {
      const m = 22;
      const x0 = r.left - m, x1 = r.right + m, y0 = r.top - m, y1 = r.bottom + m;
      if (sx <= x0 || sx >= x1 || sy <= y0 || sy >= y1) continue;
      const opts = [];
      if (x0 > 30) opts.push([sx - x0, x0, sy]);
      if (x1 < w - 30) opts.push([x1 - sx, x1, sy]);
      if (y0 > 30) opts.push([sy - y0, sx, y0]);
      if (y1 < h - 30) opts.push([y1 - sy, sx, y1]);
      if (!opts.length) continue;
      opts.sort((a, b) => a[0] - b[0]);
      sx = opts[0][1];
      sy = opts[0][2];
    }
    el.hidden = false;
    el.classList.toggle('is-edge', edge);
    if (edge) el.style.setProperty('--rot', `${Math.atan2(x, y)}rad`);
    el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -50%)`;
    el.lastElementChild.textContent = dist > 6 ? `${Math.round(dist)} mm` : '';
  }

  update(dt, camera, w, h) {
    this.term.update(dt);
    if (this._gainT > 0) {
      this._gainT -= dt;
      if (this._gainT <= 0) $('leaseGain').classList.remove('is-on');
    }
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.t += dt;
      if (f.t > 1.3) {
        f.el.remove();
        this.floats.splice(i, 1);
        continue;
      }
      _v.copy(f.pos).project(camera);
      if (_v.z > 1) {
        f.el.style.opacity = 0;
        continue;
      }
      const sx = (_v.x * 0.5 + 0.5) * w, sy = (-_v.y * 0.5 + 0.5) * h - f.t * 46;
      f.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -50%) scale(${(1 + Math.max(0, 0.25 - f.t) * 2).toFixed(2)})`;
      f.el.style.opacity = clamp(1.6 - f.t * 1.4, 0, 1);
    }
  }

  // ---- title screen ----

  buildBoards(store, selected, onSelect) {
    const host = $('boards');
    host.innerHTML = '';
    BOARDS.forEach((b, i) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'row';
      row.setAttribute('role', 'radio');
      row.setAttribute('aria-checked', i === selected ? 'true' : 'false');
      const best = store.best?.[b.id];
      row.innerHTML = `<span class="name">${esc(b.id)}</span><span>${esc(b.place)}</span><span class="best">${best ? esc(best.grade) : ''}</span>`;
      row.addEventListener('click', () => onSelect(i));
      host.appendChild(row);
    });
    $('blurb').textContent = BOARDS[selected].blurb;
  }

  startButton(ready, lease) {
    const b = $('start');
    b.disabled = !ready;
    $('startLabel').textContent = ready ? 'Take the lease' : 'Loading the lab';
    $('startCmd').textContent = ready ? `jmp shell --lease ${lease}` : '';
  }

  // ---- results ----

  results(r) {
    const el = $('results');
    el.classList.toggle('is-fail', !r.ok);
    $('resBrand').textContent = `${r.lease} on ${r.board}`;
    $('grade').textContent = r.grade || '';
    $('resTitle').textContent = r.title;
    $('resSub').textContent = r.sub;
    $('resLog').innerHTML = r.log.map(([cls, t]) => `<span class="${cls}">${esc(t)}</span>`).join('\n');
    $('resStats').innerHTML = r.stats.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(String(v))}</dd></div>`).join('');
    const again = $('again'), renew = $('renew');
    again.firstElementChild.textContent = r.ok ? 'Lease it again' : 'Start over';
    again.className = r.ok ? 'go' : 'ghost';
    renew.hidden = !r.renew;
    if (r.renew) $('renewLabel').textContent = `Renew the lease: +${r.renew}s`;
    const next = $('next');
    next.hidden = !r.next;
    if (r.next) next.textContent = `Next map: ${r.next}`;
    this.screen('results');
  }

  fatal(message, detail = '') {
    const el = $('fatal');
    el.textContent = '';
    const p = document.createElement('p');
    p.textContent = message;
    el.append(p);
    if (detail) {
      const c = document.createElement('code');
      c.textContent = detail;
      el.append(c);
    }
    el.hidden = false;
  }
}
