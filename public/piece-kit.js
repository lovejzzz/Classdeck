/* What a live piece in a message has to draw with (components/LivePiece.tsx puts this in the piece's own frame, which
   can't reach the site or the internet): Q.scene3d, Q.plot and Q.bars. It also tells the page how tall the piece is,
   and when something in it didn't run. Plain JavaScript, no dependencies. */
(function () {
  "use strict";
  var say = function (m) { try { parent.postMessage(Object.assign({ questhandPiece: true }, m), "*"); } catch (e) { /* nowhere to say it */ } };
  // How tall it is, whenever that changes; and anything that didn't run.
  var lastH = 0;
  var measure = function () {
    var h = Math.ceil(Math.max(document.body ? document.body.scrollHeight : 0, document.documentElement.offsetHeight));
    if (h && Math.abs(h - lastH) > 1) { lastH = h; say({ height: h }); }
  };
  addEventListener("load", function () {
    measure();
    if (window.ResizeObserver) new ResizeObserver(measure).observe(document.body);
    setInterval(measure, 800);
  });
  // (Escape pressed in here is told to the page around it: the larger view closes on it.)
  addEventListener("keydown", function (e) { if (e.key === "Escape") say({ esc: true }); });
  addEventListener("error", function (e) { say({ error: String(e.message || "It didn't run").slice(0, 300) }); });
  addEventListener("unhandledrejection", function (e) { say({ error: String((e.reason && e.reason.message) || e.reason || "It didn't run").slice(0, 300) }); });

  var el = function (t) { var x = typeof t === "string" ? document.querySelector(t) : t; if (!x) throw new Error("Q: nothing to draw in (" + t + ")"); return x; };
  var INK = "#1b1b1a", MUTED = "#8a8a84", LINE = "#e4e3de", ACCENT = "#4b56a8";
  // (In an order that colour-blind readers can still tell apart, the first few above all: blue, orange, green, pink.)
  var PALETTE = ["#4b56a8", "#e08a1e", "#2f9e6e", "#d6336c", "#1f8fb3", "#7a4fd0", "#b5472f"];

  /** A canvas that fills its box's width, sharp on any screen; `draw(ctx, w, h)` runs whenever it must be drawn again. */
  function canvasIn(target, height, draw) {
    var box = el(target), c = document.createElement("canvas"), ctx = c.getContext("2d"), w = 0;
    c.style.cssText = "display:block;width:100%;height:" + height + "px;touch-action:none";
    box.appendChild(c);
    var again = function () {
      var r = window.devicePixelRatio || 1;
      w = Math.max(120, box.clientWidth);
      c.width = Math.round(w * r); c.height = Math.round(height * r);
      ctx.setTransform(r, 0, 0, r, 0, 0);
      ctx.clearRect(0, 0, w, height);
      draw(ctx, w, height);
    };
    if (window.ResizeObserver) new ResizeObserver(again).observe(box);
    again();
    return { canvas: c, ctx: ctx, redraw: again, width: function () { return w; } };
  }

  /** A colour as [r, g, b] (any way CSS writes one). */
  var probe = document.createElement("canvas").getContext("2d");
  function rgb(color) {
    probe.fillStyle = "#000"; probe.fillStyle = color || ACCENT;
    var s = probe.fillStyle;
    if (s[0] === "#") return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
    var m = s.match(/[\d.]+/g) || [75, 86, 168];
    return [+m[0], +m[1], +m[2]];
  }

  // —— 3D: solids drawn on a canvas, turned by dragging ——
  var rad = function (d) { return (d || 0) * Math.PI / 180; };
  function turned(p, r) {
    var x = p[0], y = p[1], z = p[2], c, s, t;
    if (r[0]) { c = Math.cos(r[0]); s = Math.sin(r[0]); t = y * c - z * s; z = y * s + z * c; y = t; }
    if (r[1]) { c = Math.cos(r[1]); s = Math.sin(r[1]); t = x * c + z * s; z = -x * s + z * c; x = t; }
    if (r[2]) { c = Math.cos(r[2]); s = Math.sin(r[2]); t = x * c - y * s; y = x * s + y * c; x = t; }
    return [x, y, z];
  }
  var ring = function (n, r, y) { var out = []; for (var i = 0; i < n; i++) { var a = i / n * Math.PI * 2; out.push([Math.cos(a) * r, y, Math.sin(a) * r]); } return out; };
  /** A shape's faces, each a list of points around it (seen from outside, they go round anticlockwise). */
  function facesOf(s) {
    var size = Array.isArray(s.size) ? s.size : [s.size || 1, s.size || 1, s.size || 1];
    var faces = [], i, j, n;
    switch (s.type) {
      case "sphere": {
        var r = s.r || (typeof s.size === "number" ? s.size / 2 : 0.5), U = 18, V = 10, P = [];
        for (j = 0; j <= V; j++) { var b = j / V * Math.PI, row = []; for (i = 0; i < U; i++) { var a = i / U * Math.PI * 2; row.push([Math.sin(b) * Math.cos(a) * r, Math.cos(b) * r, Math.sin(b) * Math.sin(a) * r]); } P.push(row); }
        for (j = 0; j < V; j++) for (i = 0; i < U; i++) { var k = (i + 1) % U; faces.push(j === 0 ? [P[0][i], P[1][k], P[1][i]] : j === V - 1 ? [P[j][i], P[j][k], P[V][i]] : [P[j][i], P[j][k], P[j + 1][k], P[j + 1][i]]); }
        break;
      }
      case "cylinder": case "cone": case "pyramid": {
        n = s.type === "pyramid" ? (s.sides || 4) : 24;
        var rr = s.r || size[0] / 2, h = s.h || size[1], top = s.type === "cylinder" ? ring(n, rr, h / 2) : null, base = ring(n, rr, -h / 2);
        for (i = 0; i < n; i++) { j = (i + 1) % n; faces.push(top ? [top[i], top[j], base[j], base[i]] : [[0, h / 2, 0], base[j], base[i]]); }
        faces.push(base.slice());
        if (top) faces.push(top.slice().reverse());
        break;
      }
      case "plane": {
        var w = size[0] / 2, d = (size[2] || size[1] || size[0]) / 2;
        faces.push([[-w, 0, -d], [-w, 0, d], [w, 0, d], [w, 0, -d]]);
        break;
      }
      case "mesh": {
        var vs = s.vertices || [];
        (s.faces || []).forEach(function (f) { faces.push(f.map(function (ix) { return vs[ix] || [0, 0, 0]; })); });
        break;
      }
      default: {
        var x = size[0] / 2, y = size[1] / 2, z = size[2] / 2;
        var v = [[-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z], [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]];
        [[0, 3, 2, 1], [4, 5, 6, 7], [0, 4, 7, 3], [1, 2, 6, 5], [3, 7, 6, 2], [0, 1, 5, 4]].forEach(function (f) { faces.push(f.map(function (ix) { return v[ix]; })); });
      }
    }
    var rot = [rad(s.rotate && s.rotate[0]), rad(s.rotate && s.rotate[1]), rad(s.rotate && s.rotate[2])], at = s.at || [0, 0, 0];
    return faces.map(function (f) { return f.map(function (p) { var q = turned(p, rot); return [q[0] + at[0], q[1] + at[1], q[2] + at[2]]; }); });
  }

  /**
   * Q.scene3d(target, { shapes: [...], height: 320, spin: true, turn: 30, tilt: 20, axes: false })
   * A shape: { type: "box" | "sphere" | "cylinder" | "cone" | "pyramid" | "plane" | "mesh" | "line" | "point" | "label",
   *            at: [x, y, z], size: [w, h, d] (or a number), r, h, color, opacity, rotate: [x, y, z] in degrees,
   *            vertices + faces (mesh), from + to + width (line), text (label, or a name on any shape) }.  y is up.
   * Drag to turn it. Returns { shapes, redraw(), set({ turn, tilt, spin, shapes }) }: change a shape and call redraw().
   */
  function scene3d(target, opts) {
    opts = opts || {};
    var state = { shapes: opts.shapes || [], turn: rad(opts.turn == null ? 30 : opts.turn), tilt: rad(opts.tilt == null ? 20 : opts.tilt), spin: opts.spin !== false, zoom: opts.zoom || 1 };
    var height = opts.height || 320, dragging = false, last = null, touched = false;
    var view = canvasIn(target, height, draw);
    view.canvas.style.cursor = "grab";
    function reach() {
      var far = 0.5;
      state.shapes.forEach(function (s) {
        var pts = s.type === "line" ? [s.from || [0, 0, 0], s.to || [0, 0, 0]] : s.type === "label" || s.type === "point" ? [s.at || [0, 0, 0]] : [].concat.apply([], facesOf(s));
        pts.forEach(function (p) { far = Math.max(far, Math.hypot(p[0], p[1], p[2])); });
      });
      return far;
    }
    function draw(ctx, w, h) {
      var far = reach(), dist = far * 4.2, scale = Math.min(w, h) * 0.44 / far * state.zoom;
      var seen = function (p) { var q = turned(p, [0, state.turn, 0]); q = turned(q, [state.tilt, 0, 0]); var k = dist / (dist - q[2]); return { x: w / 2 + q[0] * scale * k, y: h / 2 - q[1] * scale * k, z: q[2], v: q }; };
      var items = [];
      var all = state.shapes.slice();
      if (opts.axes) { var L = far * 1.05; all.push({ type: "line", from: [-L, 0, 0], to: [L, 0, 0], color: "#c9534f", text: "x" }, { type: "line", from: [0, -L, 0], to: [0, L, 0], color: "#3d9a5f", text: "y" }, { type: "line", from: [0, 0, -L], to: [0, 0, L], color: "#3f6fc4", text: "z" }); }
      all.forEach(function (s, si) {
        var col = rgb(s.color || PALETTE[si % PALETTE.length]), alpha = s.opacity == null ? 1 : s.opacity;
        if (s.type === "line") { var a = seen(s.from || [0, 0, 0]), b = seen(s.to || [0, 0, 0]); items.push({ z: (a.z + b.z) / 2, line: [a, b], col: col, alpha: alpha, width: s.width || 2, text: s.text }); return; }
        if (s.type === "label" || s.type === "point") { var p = seen(s.at || [0, 0, 0]); items.push({ z: p.z + 0.01, label: p, text: s.text, col: s.color ? col : rgb(INK), dot: s.type === "point", r: s.r || 4 }); return; }
        var open = s.type === "plane" || alpha < 1;
        facesOf(s).forEach(function (f) {
          var pts = f.map(seen), a = pts[0].v, b = pts[1].v, c = pts[2].v;
          var n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
          var len = Math.hypot(n[0], n[1], n[2]) || 1; n = [n[0] / len, n[1] / len, n[2] / len];
          // (Which way it faces, from where the eye is: a face turned away isn't drawn, unless you can see through.)
          var mid = [0, 0, 0]; pts.forEach(function (q) { mid[0] += q.v[0] / pts.length; mid[1] += q.v[1] / pts.length; mid[2] += q.v[2] / pts.length; });
          var facing = n[0] * (0 - mid[0]) + n[1] * (0 - mid[1]) + n[2] * (dist - mid[2]);
          if (facing <= 0 && !open) return;
          var lit = Math.abs(n[0] * 0.35 + n[1] * 0.7 + n[2] * 0.62), shade = 0.5 + 0.5 * Math.min(1, lit + (facing > 0 ? 0 : -0.25));
          items.push({ z: mid[2], poly: pts, col: col, alpha: alpha, shade: shade });
        });
        if (s.text && s.type !== "label") { var c0 = seen(s.at || [0, 0, 0]); items.push({ z: 1e6, label: { x: c0.x, y: c0.y }, text: s.text, col: rgb(INK), boxed: true }); }
      });
      items.sort(function (a, b) { return a.z - b.z; });
      items.forEach(function (it) {
        ctx.globalAlpha = it.alpha == null ? 1 : it.alpha;
        if (it.poly) {
          var fill = "rgb(" + it.col.map(function (v) { return Math.round(Math.min(255, v * it.shade + 255 * Math.max(0, it.shade - 0.92) * 2)); }).join(",") + ")";
          ctx.beginPath(); it.poly.forEach(function (p, i2) { if (i2) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }); ctx.closePath();
          ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = fill; ctx.lineWidth = 0.8; ctx.stroke();
        } else if (it.line) {
          ctx.beginPath(); ctx.moveTo(it.line[0].x, it.line[0].y); ctx.lineTo(it.line[1].x, it.line[1].y);
          ctx.strokeStyle = "rgb(" + it.col.join(",") + ")"; ctx.lineWidth = it.width; ctx.lineCap = "round"; ctx.stroke();
          if (it.text) { ctx.fillStyle = ctx.strokeStyle; ctx.font = "600 12px system-ui, sans-serif"; ctx.fillText(it.text, it.line[1].x + 5, it.line[1].y - 4); }
        } else if (it.label) {
          ctx.font = "600 12px system-ui, sans-serif";
          if (it.dot) { ctx.beginPath(); ctx.arc(it.label.x, it.label.y, it.r, 0, Math.PI * 2); ctx.fillStyle = "rgb(" + it.col.join(",") + ")"; ctx.fill(); }
          if (it.text) {
            var tw = ctx.measureText(it.text).width, tx = it.label.x + (it.dot ? 8 : -tw / 2), ty = it.label.y + (it.dot ? 4 : 4);
            if (it.boxed) { ctx.fillStyle = "rgba(255,255,255,0.82)"; ctx.fillRect(tx - 4, ty - 12, tw + 8, 17); }
            ctx.fillStyle = it.boxed ? INK : "rgb(" + it.col.join(",") + ")"; ctx.fillText(it.text, tx, ty);
          }
        }
      });
      ctx.globalAlpha = 1;
    }
    var c = view.canvas;
    c.addEventListener("pointerdown", function (e) { dragging = true; touched = true; last = [e.clientX, e.clientY]; c.setPointerCapture(e.pointerId); c.style.cursor = "grabbing"; });
    c.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      state.turn += (e.clientX - last[0]) * 0.01; state.tilt = Math.max(-1.5, Math.min(1.5, state.tilt + (e.clientY - last[1]) * 0.01));
      last = [e.clientX, e.clientY]; view.redraw();
    });
    var up = function () { dragging = false; c.style.cursor = "grab"; };
    c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up);
    var still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    (function tick() { if (state.spin && !touched && !still) { state.turn += 0.006; view.redraw(); } requestAnimationFrame(tick); })();
    return {
      shapes: state.shapes, redraw: view.redraw,
      set: function (o) { if (o.shapes) { state.shapes = o.shapes; this.shapes = o.shapes; } if (o.turn != null) state.turn = rad(o.turn); if (o.tilt != null) state.tilt = rad(o.tilt); if (o.spin != null) { state.spin = !!o.spin; touched = false; } if (o.zoom) state.zoom = o.zoom; view.redraw(); },
    };
  }

  // —— A graph: axes, functions, points and lines ——
  var nice = function (span) { var p = Math.pow(10, Math.floor(Math.log10(span / 6))), f = span / 6 / p; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p; };
  var num = function (v) { return String(Math.round(v * 1e6) / 1e6); };
  /**
   * Q.plot(target, { x: [-5, 5], y: [-5, 5], height: 300, fns: [{ f: x => x * x, color, label }],
   *                  points: [{ x, y, label, color }], lines: [{ from: [x, y], to: [x, y], color, dash: true }],
   *                  xLabel, yLabel, grid: true })
   * Returns { set(part) }: give it new fns, points or lines (from a slider, say) and it draws again.
   */
  function plot(target, opts) {
    var o = Object.assign({ x: [-5, 5], y: [-5, 5], height: 300, fns: [], points: [], lines: [], grid: true }, opts || {});
    var view = canvasIn(target, o.height, function (ctx, w, h) {
      var m = { l: 38, r: 12, t: 12, b: o.xLabel ? 36 : 26 }, x0 = o.x[0], x1 = o.x[1], y0 = o.y[0], y1 = o.y[1];
      var X = function (x) { return m.l + (x - x0) / (x1 - x0) * (w - m.l - m.r); }, Y = function (y) { return h - m.b - (y - y0) / (y1 - y0) * (h - m.t - m.b); };
      ctx.font = "11px system-ui, sans-serif"; ctx.lineWidth = 1;
      var sx = nice(x1 - x0), sy = nice(y1 - y0), v;
      for (v = Math.ceil(x0 / sx) * sx; v <= x1 + 1e-9; v += sx) { if (o.grid) { ctx.strokeStyle = LINE; ctx.beginPath(); ctx.moveTo(X(v), m.t); ctx.lineTo(X(v), h - m.b); ctx.stroke(); } ctx.fillStyle = MUTED; ctx.textAlign = "center"; ctx.fillText(num(v), X(v), h - m.b + 14); }
      for (v = Math.ceil(y0 / sy) * sy; v <= y1 + 1e-9; v += sy) { if (o.grid) { ctx.strokeStyle = LINE; ctx.beginPath(); ctx.moveTo(m.l, Y(v)); ctx.lineTo(w - m.r, Y(v)); ctx.stroke(); } ctx.fillStyle = MUTED; ctx.textAlign = "right"; ctx.fillText(num(v), m.l - 6, Y(v) + 4); }
      ctx.strokeStyle = "#9a9a94"; ctx.lineWidth = 1.2;
      if (y0 <= 0 && y1 >= 0) { ctx.beginPath(); ctx.moveTo(m.l, Y(0)); ctx.lineTo(w - m.r, Y(0)); ctx.stroke(); }
      if (x0 <= 0 && x1 >= 0) { ctx.beginPath(); ctx.moveTo(X(0), m.t); ctx.lineTo(X(0), h - m.b); ctx.stroke(); }
      ctx.fillStyle = MUTED; ctx.textAlign = "center";
      if (o.xLabel) ctx.fillText(o.xLabel, (m.l + w - m.r) / 2, h - 6);
      if (o.yLabel) { ctx.save(); ctx.translate(11, (m.t + h - m.b) / 2); ctx.rotate(-Math.PI / 2); ctx.fillText(o.yLabel, 0, 0); ctx.restore(); }
      ctx.save(); ctx.beginPath(); ctx.rect(m.l, m.t, w - m.l - m.r, h - m.t - m.b); ctx.clip();
      (o.lines || []).forEach(function (l, i) { ctx.strokeStyle = l.color || PALETTE[(i + 2) % PALETTE.length]; ctx.lineWidth = l.width || 2; ctx.setLineDash(l.dash ? [5, 4] : []); ctx.beginPath(); ctx.moveTo(X(l.from[0]), Y(l.from[1])); ctx.lineTo(X(l.to[0]), Y(l.to[1])); ctx.stroke(); });
      ctx.setLineDash([]);
      (o.fns || []).forEach(function (fn, i) {
        var f = typeof fn === "function" ? fn : fn.f, pen = false, px;
        ctx.strokeStyle = (fn && fn.color) || PALETTE[i % PALETTE.length]; ctx.lineWidth = (fn && fn.width) || 2.2; ctx.beginPath();
        for (px = m.l; px <= w - m.r; px += 1) {
          var x = x0 + (px - m.l) / (w - m.l - m.r) * (x1 - x0), y = f(x);
          if (typeof y !== "number" || !isFinite(y) || Math.abs(Y(y)) > 1e5) { pen = false; continue; }
          if (pen) ctx.lineTo(px, Y(y)); else ctx.moveTo(px, Y(y)); pen = true;
        }
        ctx.stroke();
      });
      ctx.restore();
      ctx.textAlign = "left"; ctx.font = "600 12px system-ui, sans-serif";
      (o.points || []).forEach(function (p, i) { ctx.fillStyle = p.color || PALETTE[(i + 1) % PALETTE.length]; ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), p.r || 5, 0, Math.PI * 2); ctx.fill(); if (p.label) { ctx.fillStyle = INK; ctx.fillText(p.label, X(p.x) + 8, Y(p.y) - 7); } });
      var named = (o.fns || []).filter(function (fn) { return fn && fn.label; });
      named.forEach(function (fn, i) { ctx.fillStyle = fn.color || PALETTE[(o.fns.indexOf(fn)) % PALETTE.length]; ctx.fillRect(m.l + 8, m.t + 6 + i * 16, 10, 3); ctx.fillStyle = INK; ctx.font = "12px system-ui, sans-serif"; ctx.fillText(fn.label, m.l + 23, m.t + 11 + i * 16); });
    });
    return { set: function (part) { Object.assign(o, part); view.redraw(); }, redraw: view.redraw };
  }

  /**
   * Q.bars(target, { labels: ["A", "B"], values: [3, 5], colors, max, unit: "%", height: 220 })
   * Returns { set({ values, labels }) }: the bars slide to their new heights.
   */
  function bars(target, opts) {
    var o = Object.assign({ labels: [], values: [], height: 220, unit: "" }, opts || {}), box = el(target), wrap = document.createElement("div");
    wrap.style.cssText = "display:flex;align-items:flex-end;gap:10px;height:" + o.height + "px;padding:18px 4px 0";
    box.appendChild(wrap);
    var cols = [];
    function build() {
      wrap.innerHTML = ""; cols = [];
      o.labels.forEach(function (name, i) {
        var col = document.createElement("div"), val = document.createElement("div"), bar = document.createElement("div"), lab = document.createElement("div");
        col.style.cssText = "flex:1;min-width:0;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:4px";
        val.style.cssText = "font:600 12px system-ui,sans-serif;color:" + INK;
        bar.style.cssText = "width:100%;max-width:64px;border-radius:6px 6px 2px 2px;transition:height .35s cubic-bezier(.2,.8,.2,1);background:" + ((o.colors && o.colors[i]) || o.color || PALETTE[i % PALETTE.length]);
        lab.style.cssText = "font:12px system-ui,sans-serif;color:" + MUTED + ";text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%";
        lab.textContent = name; col.appendChild(val); col.appendChild(bar); col.appendChild(lab); wrap.appendChild(col); cols.push({ val: val, bar: bar });
      });
      size();
    }
    function size() {
      var top = o.max || Math.max.apply(null, o.values.map(function (v) { return Math.abs(+v || 0); }).concat([1e-9]));
      cols.forEach(function (c, i) { var v = +o.values[i] || 0; c.bar.style.height = Math.max(2, Math.abs(v) / top * (o.height - 62)) + "px"; c.val.textContent = num(v) + o.unit; });
    }
    build();
    return { set: function (part) { var again = part.labels && part.labels.length !== cols.length; Object.assign(o, part); if (again || part.colors || part.color) build(); else { if (part.labels) build(); else size(); } } };
  }

  /** Q.say("Make it 5 questions, harder"): hands words to the conversation, as what the reader would say next (they send it). */
  var said = 0;
  var sayWords = function (words) { if (Date.now() - said < 800) return; said = Date.now(); say({ say: String(words == null ? "" : words).slice(0, 600) }); };

  window.Q = { scene3d: scene3d, plot: plot, bars: bars, say: sayWords, colors: PALETTE, accent: ACCENT };
})();
