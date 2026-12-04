/* Ready visualizations, drawn from a short description (lib/viz.ts checks it and writes the page): Q.viz(target, spec).
   An assistant sends { "type": "fractions", "parts": 8, "shaded": 3 } instead of writing a page of code, and every one
   looks and works the same. Runs in a piece's own frame, after piece-kit.js (which gives Q.plot, Q.bars, Q.say).
   Formulas are read by a small math reader of its own: nothing an assistant writes is ever run as code. */
(function () {
  "use strict";
  var Q = window.Q;
  var INK = "#1b1b1a", INK2 = "#55554f", MUTED = "#8a8a84", LINE = "#e4e3de", LANE = "#f5f4f0", ACCENT = "#4b56a8", OK = "#2f9e6e", BAD = "#c9534f";
  var PAL = Q.colors;

  // —— Small helpers ——
  function h(tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; }
  function box(t) { var x = typeof t === "string" ? document.querySelector(t) : t; if (!x) throw new Error("Q.viz: nothing to draw in"); return x; }
  function num(v, d) {
    if (!isFinite(v)) return "—";
    var r = Math.round(v * Math.pow(10, d == null ? 3 : d)) / Math.pow(10, d == null ? 3 : d);
    return (Object.is(r, -0) ? 0 : r).toLocaleString("en", { maximumFractionDigits: d == null ? 3 : d });
  }
  function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = b; b = a % b; a = t; } return a || 1; }
  function frac(v, den) {
    var n = Math.round(v * den), g = gcd(n, den);
    if (n === 0) return "0";
    var a = n / g, b = den / g;
    return b === 1 ? String(a) : a + "/" + b;
  }
  function button(label, primary) { var b = h("button", "", label); if (primary) b.className = "primary"; b.type = "button"; return b; }
  function row() { var r = h("div"); r.className = "row"; return r; }
  function slider(name, min, max, step, value, onInput, show) {
    var wrap = h("label", "display:flex;align-items:center;gap:10px;font-size:13px;color:" + INK2 + ";flex:1 1 200px;min-width:160px");
    var cap = h("span", "white-space:nowrap", name), val = h("b", "min-width:3.2em;text-align:right;color:" + INK + ";font-variant-numeric:tabular-nums");
    var input = h("input"); input.type = "range"; input.min = min; input.max = max; input.step = step; input.value = value;
    input.setAttribute("aria-label", name);
    var say = function () { val.textContent = show ? show(+input.value) : num(+input.value); };
    input.addEventListener("input", function () { say(); onInput(+input.value); });
    say();
    wrap.appendChild(cap); wrap.appendChild(input); wrap.appendChild(val);
    return { el: wrap, input: input, set: function (v) { input.value = v; say(); } };
  }

  // —— Math, read (not run): numbers, names, + - * / ^ ( ), and a few functions ——
  var FNS = { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, sqrt: Math.sqrt, abs: Math.abs, ln: Math.log, log: function (x) { return Math.log10(x); }, exp: Math.exp, floor: Math.floor, ceil: Math.ceil, round: Math.round, min: Math.min, max: Math.max, pow: Math.pow, sign: Math.sign };
  function compile(src) {
    var s = String(src).replace(/\s+/g, ""), i = 0;
    function peek() { return s[i]; }
    function eat(c) { if (s[i] === c) { i++; return true; } return false; }
    function expr() { var a = term(); for (;;) { if (eat("+")) { var b = term(), x = a; a = function (v) { return x(v) + b(v); }; } else if (eat("-")) { var c = term(), y = a; a = function (v) { return y(v) - c(v); }; } else return a; } }
    function term() { var a = unary(); for (;;) { if (eat("*")) { var b = unary(), x = a; a = function (v) { return x(v) * b(v); }; } else if (eat("/")) { var c = unary(), y = a; a = function (v) { return y(v) / c(v); }; } else if (/[a-z(0-9.]/i.test(peek() || "") && i > 0) { var d = unary(), z = a; a = function (v) { return z(v) * d(v); }; } else return a; } }
    function unary() { if (eat("-")) { var a = unary(); return function (v) { return -a(v); }; } if (eat("+")) return unary(); return power(); }
    function power() { var a = atom(); if (eat("^")) { var b = unary(); return function (v) { return Math.pow(a(v), b(v)); }; } return a; }
    function atom() {
      var m;
      if (eat("(")) { var a = expr(); if (!eat(")")) throw new Error("a ( without its )"); return a; }
      if ((m = s.slice(i).match(/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i))) { i += m[0].length; var n = +m[0]; return function () { return n; }; }
      if ((m = s.slice(i).match(/^[a-z_][a-z0-9_]*/i))) {
        var name = m[0]; i += name.length;
        if (eat("(")) {
          var f = FNS[name.toLowerCase()]; if (!f) throw new Error("no function " + name);
          var args = [expr()]; while (eat(",")) args.push(expr());
          if (!eat(")")) throw new Error("a ( without its )");
          return function (v) { return f.apply(null, args.map(function (g) { return g(v); })); };
        }
        if (name === "pi" || name === "PI") return function () { return Math.PI; };
        if (name === "e") return function (v) { return "e" in v ? v.e : Math.E; };
        return function (v) { if (!(name in v)) throw new Error("no value for " + name); return v[name]; };
      }
      throw new Error("can't read “" + s.slice(i, i + 8) + "”");
    }
    var f = expr();
    if (i < s.length) throw new Error("can't read “" + s.slice(i, i + 8) + "”");
    return function (vars) { try { var y = f(vars || {}); return typeof y === "number" ? y : NaN; } catch (e) { return NaN; } };
  }

  // —— Number line: marks, and a point the reader drags ——
  function numberline(el, o) {
    var from = +o.from, to = +o.to, step = +o.step || 1, den = o.fractions ? Math.round(1 / step) : 0;
    var at = o.drag ? +o.drag.at : null;
    var out = h("div", "text-align:center;font-weight:650;font-size:18px;min-height:26px;margin-bottom:4px");
    if (o.drag) el.appendChild(out);
    var show = function (v) { var f = den ? frac(v, den) : ""; return den ? (f.indexOf("/") > 0 ? f + "  (" + num(v) + ")" : f) : num(v); };
    var view = canvasBox(el, 92, function (ctx, w, hh) {
      var L = 24, R = w - 24, Y = 46, X = function (v) { return L + (v - from) / (to - from) * (R - L); };
      ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(L - 10, Y); ctx.lineTo(R + 10, Y); ctx.stroke();
      ctx.font = "12px system-ui,sans-serif"; ctx.textAlign = "center";
      var n = Math.round((to - from) / step), every = Math.max(1, Math.ceil(n / Math.max(4, Math.floor((R - L) / 46))));
      for (var k = 0; k <= n; k++) {
        var v = from + k * step, whole = Math.abs(v - Math.round(v)) < 1e-9;
        ctx.strokeStyle = INK; ctx.lineWidth = whole ? 2 : 1; ctx.beginPath(); ctx.moveTo(X(v), Y - (whole ? 9 : 6)); ctx.lineTo(X(v), Y + (whole ? 9 : 6)); ctx.stroke();
        if (k % every === 0 || whole) { ctx.fillStyle = whole ? INK : MUTED; ctx.fillText(den ? frac(v, den) : num(v), X(v), Y + 26); }
      }
      (o.marks || []).forEach(function (m, i) {
        ctx.fillStyle = PAL[(i + 1) % PAL.length]; ctx.beginPath(); ctx.arc(X(+m.at), Y, 6, 0, Math.PI * 2); ctx.fill();
        if (m.label) { ctx.fillStyle = INK; ctx.font = "600 12px system-ui,sans-serif"; ctx.fillText(m.label, X(+m.at), Y - 16); ctx.font = "12px system-ui,sans-serif"; }
      });
      if (at != null) {
        ctx.fillStyle = ACCENT; ctx.beginPath(); ctx.moveTo(X(at), Y - 8); ctx.lineTo(X(at) - 9, Y - 24); ctx.lineTo(X(at) + 9, Y - 24); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.arc(X(at), Y, 7, 0, Math.PI * 2); ctx.fill();
      }
    });
    if (o.drag) {
      var snap = den ? step : step / 10;
      var move = function (e) {
        var r = view.canvas.getBoundingClientRect(), L = 24, R = r.width - 24;
        var v = from + (e.clientX - r.left - L) / (R - L) * (to - from);
        at = Math.min(to, Math.max(from, Math.round(v / snap) * snap));
        out.textContent = (o.drag.label ? o.drag.label + ": " : "") + show(at); view.redraw();
      };
      var down = false;
      view.canvas.style.cursor = "pointer";
      view.canvas.addEventListener("pointerdown", function (e) { down = true; view.canvas.setPointerCapture(e.pointerId); move(e); });
      view.canvas.addEventListener("pointermove", function (e) { if (down) move(e); });
      view.canvas.addEventListener("pointerup", function () { down = false; });
      out.textContent = (o.drag.label ? o.drag.label + ": " : "") + show(at);
      el.appendChild(h("div", "font-size:12px;color:" + MUTED + ";text-align:center", "Drag along the line"));
    }
  }

  /** A canvas as wide as its box (piece-kit's, again here so each can be used alone). */
  function canvasBox(target, height, draw) {
    var b = box(target), c = document.createElement("canvas"), ctx = c.getContext("2d");
    c.style.cssText = "display:block;width:100%;height:" + height + "px;touch-action:none";
    b.appendChild(c);
    var again = function () { var r = window.devicePixelRatio || 1, w = Math.max(160, b.clientWidth); c.width = Math.round(w * r); c.height = Math.round(height * r); ctx.setTransform(r, 0, 0, r, 0, 0); ctx.clearRect(0, 0, w, height); draw(ctx, w, height); };
    if (window.ResizeObserver) new ResizeObserver(again).observe(b);
    again();
    return { canvas: c, redraw: again };
  }

  // —— Fractions: a bar or a circle cut into equal parts, some shaded; sliders for both ——
  function fractions(el, o) {
    var rows = [{ parts: +o.parts || 4, shaded: +o.shaded || 0 }].concat((o.also || []).map(function (x) { return { parts: +x.parts || 2, shaded: +x.shaded || 0 }; }));
    var circle = o.shape === "circle";
    var stage = h("div", "display:flex;flex-direction:" + (circle ? "row" : "column") + ";flex-wrap:wrap;gap:14px;justify-content:center");
    el.appendChild(stage);
    var draws = rows.map(function (r, i) {
      var one = h("div", circle ? "flex:0 1 220px;text-align:center" : "");
      var lab = h("div", "font-weight:650;font-size:17px;margin-bottom:4px;text-align:" + (circle ? "center" : "left"));
      one.appendChild(lab); stage.appendChild(one);
      var color = PAL[i % PAL.length];
      var view = canvasBox(one, circle ? 180 : 54, function (ctx, w, hh) {
        var n = Math.max(1, r.parts), k = Math.min(r.shaded, n);
        if (circle) {
          var R = Math.min(w, hh) / 2 - 6, cx = w / 2, cy = hh / 2;
          for (var j = 0; j < n; j++) {
            var a0 = -Math.PI / 2 + j / n * 2 * Math.PI, a1 = a0 + 2 * Math.PI / n;
            ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, a0, a1); ctx.closePath();
            ctx.fillStyle = j < k ? color : "#fff"; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke();
          }
        } else {
          var x0 = 2, W = w - 4, cw = W / n;
          for (var q = 0; q < n; q++) { ctx.fillStyle = q < k ? color : "#fff"; ctx.fillRect(x0 + q * cw, 4, cw, hh - 8); ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.strokeRect(x0 + q * cw, 4, cw, hh - 8); }
        }
      });
      var say = function () { var v = Math.min(r.shaded, r.parts) / r.parts; lab.textContent = Math.min(r.shaded, r.parts) + "/" + r.parts + "   ·   " + num(v) + "   ·   " + num(v * 100, 1) + "%"; };
      say();
      return { redraw: function () { view.redraw(); say(); } };
    });
    if (o.sliders !== false) {
      var r0 = rows[0], ctl = row(); ctl.style.marginTop = "12px";
      var sh;
      var pa = slider("Equal parts", 1, 24, 1, r0.parts, function (v) { r0.parts = v; if (r0.shaded > v) { r0.shaded = v; } sh.input.max = v; sh.set(r0.shaded); draws[0].redraw(); });
      sh = slider("Shaded", 0, r0.parts, 1, r0.shaded, function (v) { r0.shaded = v; draws[0].redraw(); });
      ctl.appendChild(pa.el); ctl.appendChild(sh.el); el.appendChild(ctl);
    }
  }

  // —— A graph of formulas, with a slider for each letter in them ——
  function graph(el, o) {
    var vars = {}, names = Object.keys(o.sliders || {});
    names.forEach(function (n) { var s = o.sliders[n]; vars[n] = s[3] != null ? +s[3] : +s[0]; });
    var fns = (o.fns || []).map(function (f, i) { var g = compile(f.f); return { f: function (x) { var v = Object.assign({}, vars); v.x = x; return g(v); }, label: f.label || ("y = " + f.f), color: PAL[i % PAL.length] }; });
    var holder = h("div"); el.appendChild(holder);
    var p = Q.plot(holder, { x: o.x || [-5, 5], y: o.y || [-5, 5], height: 300, fns: fns, points: (o.points || []).map(function (q) { return { x: +q.x, y: +q.y, label: q.label }; }), xLabel: o.xLabel, yLabel: o.yLabel });
    if (names.length) {
      var ctl = row(); ctl.style.marginTop = "10px";
      names.forEach(function (n) { var s = o.sliders[n]; ctl.appendChild(slider(n, +s[0], +s[1], +s[2] || 0.1, vars[n], function (v) { vars[n] = v; p.redraw(); }).el); });
      el.appendChild(ctl);
    }
  }

  // —— Charts: bars (grouped), lines, a pie ——
  function chart(el, o) {
    var labels = o.labels || [], series = o.series || [], unit = o.unit || "";
    if (series.length > 1 || o.kind === "pie") {
      var key = row(); key.style.cssText += ";gap:14px;margin-bottom:6px;font-size:12px;color:" + INK2;
      (o.kind === "pie" ? labels : series.map(function (s) { return s.name; })).forEach(function (n, i) { var k = h("span", "display:inline-flex;align-items:center;gap:6px"); k.appendChild(h("i", "display:inline-block;width:10px;height:10px;border-radius:3px;background:" + PAL[i % PAL.length])); k.appendChild(document.createTextNode(n)); key.appendChild(k); });
      el.appendChild(key);
    }
    var tip = h("div", "min-height:20px;font-size:13px;color:" + INK2 + ";text-align:center");
    var hot = [];
    var view = canvasBox(el, o.kind === "pie" ? 240 : 280, function (ctx, w, hh) {
      hot = [];
      ctx.font = "12px system-ui,sans-serif";
      if (o.kind === "pie") {
        var vals = (series[0] || { values: [] }).values.map(Number), tot = vals.reduce(function (a, b) { return a + (b > 0 ? b : 0); }, 0) || 1;
        var R = Math.min(w, hh) / 2 - 10, cx = w / 2, cy = hh / 2, a = -Math.PI / 2;
        vals.forEach(function (v, i) {
          var b = a + Math.max(0, v) / tot * Math.PI * 2;
          ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, a, b); ctx.closePath(); ctx.fillStyle = PAL[i % PAL.length]; ctx.fill(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke();
          var mid = (a + b) / 2, share = Math.max(0, v) / tot;
          if (share > 0.06) { ctx.fillStyle = "#fff"; ctx.font = "600 12px system-ui,sans-serif"; ctx.textAlign = "center"; ctx.fillText(num(share * 100, 0) + "%", cx + Math.cos(mid) * R * 0.62, cy + Math.sin(mid) * R * 0.62 + 4); }
          hot.push({ pie: true, cx: cx, cy: cy, R: R, a: a, b: b, text: labels[i] + ": " + num(v) + unit + " (" + num(share * 100, 1) + "%)" });
          a = b;
        });
        return;
      }
      var all = []; series.forEach(function (s) { s.values.forEach(function (v) { all.push(+v); }); });
      var top = Math.max.apply(null, all.concat([0])), bot = Math.min.apply(null, all.concat([0]));
      if (top === bot) top = bot + 1;
      var m = { l: 46, r: 12, t: 10, b: o.xLabel ? 44 : 30 }, W = w - m.l - m.r, H = hh - m.t - m.b;
      var Y = function (v) { return m.t + (top - v) / (top - bot) * H; };
      var stepv = nice(top - bot);
      ctx.textAlign = "right";
      for (var g = Math.ceil(bot / stepv) * stepv; g <= top + 1e-9; g += stepv) { ctx.strokeStyle = LINE; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(m.l, Y(g)); ctx.lineTo(w - m.r, Y(g)); ctx.stroke(); ctx.fillStyle = MUTED; ctx.fillText(num(g) + unit, m.l - 6, Y(g) + 4); }
      ctx.strokeStyle = "#9a9a94"; ctx.beginPath(); ctx.moveTo(m.l, Y(0)); ctx.lineTo(w - m.r, Y(0)); ctx.stroke();
      var cw = W / Math.max(1, labels.length);
      ctx.textAlign = "center"; ctx.fillStyle = MUTED;
      var skip = Math.max(1, Math.ceil(labels.length / Math.max(1, Math.floor(W / 56))));
      labels.forEach(function (l, i) { if (i % skip === 0) ctx.fillText(String(l).length > 12 ? String(l).slice(0, 11) + "…" : l, m.l + cw * (i + 0.5), hh - m.b + 16); });
      if (o.xLabel) ctx.fillText(o.xLabel, m.l + W / 2, hh - 6);
      if (o.yLabel) { ctx.save(); ctx.translate(11, m.t + H / 2); ctx.rotate(-Math.PI / 2); ctx.fillText(o.yLabel, 0, 0); ctx.restore(); }
      if (o.kind === "line") {
        series.forEach(function (s, k) {
          ctx.strokeStyle = PAL[k % PAL.length]; ctx.lineWidth = 2.4; ctx.beginPath();
          s.values.forEach(function (v, i) { var x = m.l + cw * (i + 0.5); if (i) ctx.lineTo(x, Y(+v)); else ctx.moveTo(x, Y(+v)); });
          ctx.stroke();
          s.values.forEach(function (v, i) { var x = m.l + cw * (i + 0.5); ctx.fillStyle = PAL[k % PAL.length]; ctx.beginPath(); ctx.arc(x, Y(+v), 3.5, 0, Math.PI * 2); ctx.fill(); hot.push({ x0: x - cw / 2, x1: x + cw / 2, y0: Y(+v) - 12, y1: Y(+v) + 12, text: (s.name ? s.name + ", " : "") + labels[i] + ": " + num(+v) + unit }); });
        });
      } else {
        var bw = Math.min(46, cw * 0.78 / Math.max(1, series.length));
        series.forEach(function (s, k) {
          s.values.forEach(function (v, i) {
            var x = m.l + cw * (i + 0.5) - bw * series.length / 2 + bw * k, y = Y(Math.max(0, +v)), y2 = Y(Math.min(0, +v));
            ctx.fillStyle = PAL[k % PAL.length]; ctx.fillRect(x + 1, y, bw - 2, Math.max(1, y2 - y));
            hot.push({ x0: x, x1: x + bw, y0: Math.min(y, y2) - 4, y1: Math.max(y, y2) + 4, text: (s.name && series.length > 1 ? s.name + ", " : "") + labels[i] + ": " + num(+v) + unit });
          });
        });
      }
    });
    el.appendChild(tip);
    view.canvas.addEventListener("pointermove", function (e) {
      var r = view.canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, found = "";
      hot.forEach(function (z) {
        if (z.pie) { var dx = x - z.cx, dy = y - z.cy, d = Math.sqrt(dx * dx + dy * dy), a = Math.atan2(dy, dx); while (a < z.a) a += Math.PI * 2; if (d <= z.R && a <= z.b) found = z.text; }
        else if (x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1) found = z.text;
      });
      tip.textContent = found;
    });
    view.canvas.addEventListener("pointerleave", function () { tip.textContent = ""; });
  }
  function nice(span) { var raw = span / 5, p = Math.pow(10, Math.floor(Math.log10(raw || 1))), f = raw / p; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p; }

  // —— Venn: two or three sets, with what's in each ——
  function venn(el, o) {
    var sets = (o.sets || []).slice(0, 3), n = sets.length, items = o.items || [];
    var W = 560, H = n === 3 ? 400 : 300, NS = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.style.cssText = "width:100%;height:auto;display:block";
    var circles = n === 3 ? [[210, 150, 120], [350, 150, 120], [280, 265, 120]] : [[205, 150, 125], [355, 150, 125]];
    circles.forEach(function (c, i) {
      var e = document.createElementNS(NS, "circle"); e.setAttribute("cx", c[0]); e.setAttribute("cy", c[1]); e.setAttribute("r", c[2]);
      e.setAttribute("fill", PAL[i % PAL.length]); e.setAttribute("fill-opacity", "0.13"); e.setAttribute("stroke", PAL[i % PAL.length]); e.setAttribute("stroke-width", "2");
      svg.appendChild(e);
      var t = document.createElementNS(NS, "text"); t.textContent = sets[i];
      var tx = n === 3 ? [c[0] - 70, c[0] + 70, c[0]][i] : [c[0] - 60, c[0] + 60][i], ty = n === 3 ? [c[1] - 100, c[1] - 100, c[1] + 108][i] : 24;
      t.setAttribute("x", tx); t.setAttribute("y", ty); t.setAttribute("text-anchor", "middle"); t.setAttribute("font-size", "15"); t.setAttribute("font-weight", "650"); t.setAttribute("fill", PAL[i % PAL.length]);
      svg.appendChild(t);
    });
    // Where each region's words go: by which sets they're in.
    var spots = n === 3
      ? { "0": [165, 120], "1": [395, 120], "2": [280, 315], "0,1": [280, 105], "0,2": [215, 225], "1,2": [345, 225], "0,1,2": [280, 185], "": [40, 380] }
      : { "0": [145, 150], "1": [415, 150], "0,1": [280, 150], "": [40, 285] };
    var groups = {};
    items.forEach(function (it) { var k = (it["in"] || []).map(function (s) { return sets.indexOf(s); }).filter(function (i) { return i >= 0; }).sort().join(","); (groups[k] = groups[k] || []).push(it.text); });
    Object.keys(groups).forEach(function (k) {
      var at = spots[k] || spots[""], list = groups[k].slice(0, 8);
      list.forEach(function (w, j) {
        var t = document.createElementNS(NS, "text"); t.textContent = String(w).length > 18 ? String(w).slice(0, 17) + "…" : w;
        t.setAttribute("x", at[0]); t.setAttribute("y", at[1] + (j - (list.length - 1) / 2) * 17); t.setAttribute("text-anchor", k === "" ? "start" : "middle"); t.setAttribute("font-size", "13"); t.setAttribute("fill", INK);
        svg.appendChild(t);
      });
    });
    el.appendChild(svg);
  }

  // —— A timeline, or the steps of a process: one at a time, forwards and back ——
  function steps(el, o, dated) {
    var list = dated ? (o.events || []) : (o.steps || []), at = 0;
    var track = h("div", "display:flex;align-items:flex-start;gap:0;overflow-x:auto;padding:6px 2px 10px");
    var card = h("div", "border:1px solid " + LINE + ";border-radius:14px;padding:14px 16px;background:#fff;min-height:96px");
    var nav = row(); nav.style.cssText += ";justify-content:space-between;margin-top:10px";
    var back = button("← Back"), next = button("Next →", true), where = h("span", "font-size:12px;color:" + MUTED);
    nav.appendChild(back); nav.appendChild(where); nav.appendChild(next);
    var dots = list.map(function (s, i) {
      var d = h("button", "flex:1 0 64px;min-height:0;border:0;background:none;padding:0 4px;display:flex;flex-direction:column;align-items:center;gap:5px;cursor:pointer;box-shadow:none");
      d.type = "button";
      var line = h("div", "display:flex;align-items:center;width:100%");
      line.appendChild(h("i", "flex:1;height:2px;background:" + (i ? LINE : "transparent")));
      var dot = h("i", "width:14px;height:14px;border-radius:50%;border:2px solid " + ACCENT + ";background:#fff;flex:none");
      line.appendChild(dot); line.appendChild(h("i", "flex:1;height:2px;background:" + (i < list.length - 1 ? LINE : "transparent")));
      d.appendChild(line);
      d.appendChild(h("span", "font-size:11.5px;color:" + INK2 + ";text-align:center;line-height:1.25;max-width:110px", dated ? s.when : String(i + 1)));
      d.addEventListener("click", function () { go(i); });
      track.appendChild(d);
      return dot;
    });
    function go(i) {
      at = Math.max(0, Math.min(list.length - 1, i));
      var s = list[at];
      card.innerHTML = "";
      if (dated) card.appendChild(h("div", "font-size:12px;font-weight:600;color:" + ACCENT + ";margin-bottom:2px", s.when));
      card.appendChild(h("div", "font-size:16px;font-weight:650;margin-bottom:6px", (dated ? "" : (at + 1) + ". ") + s.title));
      if (s.text) card.appendChild(h("div", "font-size:14px;color:" + INK2 + ";line-height:1.55", s.text));
      dots.forEach(function (d, j) { d.style.background = j <= at ? ACCENT : "#fff"; d.style.transform = j === at ? "scale(1.25)" : "none"; });
      back.disabled = at === 0; next.disabled = at === list.length - 1;
      where.textContent = (at + 1) + " of " + list.length;
    }
    back.addEventListener("click", function () { go(at - 1); });
    next.addEventListener("click", function () { go(at + 1); });
    document.addEventListener("keydown", function (e) { if (e.key === "ArrowRight") go(at + 1); if (e.key === "ArrowLeft") go(at - 1); });
    el.appendChild(track); el.appendChild(card); el.appendChild(nav);
    go(0);
  }

  // —— Sort into groups: tap a word, then the group it goes in; then check ——
  function sort(el, o) {
    var groups = o.groups || [], items = (o.items || []).map(function (x, i) { return { text: x.text, group: x.group, at: null, i: i }; });
    var picked = null;
    // (A fixed shuffle, so it looks the same each time it's opened.)
    var order = items.slice().sort(function (a, b) { return ((a.i * 7919) % 13) - ((b.i * 7919) % 13) || a.i - b.i; });
    var tray = h("div", "display:flex;flex-wrap:wrap;gap:8px;min-height:40px;padding:10px;border:1px dashed " + LINE + ";border-radius:12px;margin-bottom:10px");
    var bins = h("div", "display:grid;gap:10px;grid-template-columns:repeat(" + Math.min(groups.length, 3) + ",minmax(0,1fr))");
    var tip = h("div", "font-size:12.5px;color:" + MUTED + ";margin-bottom:8px", "Tap a word, then the group it belongs in.");
    var binEls = groups.map(function (g) {
      var b = h("div", "border:1px solid " + LINE + ";border-radius:12px;padding:8px;min-height:90px;background:" + LANE + ";cursor:pointer");
      b.appendChild(h("div", "font-weight:650;font-size:13px;margin-bottom:6px", g));
      var inside = h("div", "display:flex;flex-wrap:wrap;gap:6px"); b.appendChild(inside);
      b.addEventListener("click", function (e) { if (picked && e.target === b || picked && e.target.parentNode === b) { picked.at = g; picked = null; draw(); } });
      bins.appendChild(b);
      return inside;
    });
    var chips = {};
    function chip(it) {
      var c = chips[it.i] || (chips[it.i] = h("button", "min-height:30px;padding:0 11px;font-size:13px;border-radius:999px"));
      c.type = "button"; c.textContent = it.text;
      c.style.borderColor = picked === it ? ACCENT : LINE; c.style.background = picked === it ? "#eef0fb" : "#fff"; c.style.color = INK;
      c.onclick = function (e) { e.stopPropagation(); picked = picked === it ? null : it; draw(); };
      return c;
    }
    var result = h("div", "font-size:14px;font-weight:600;min-height:22px");
    var check = button("Check", true), again = button("Start again");
    function draw() {
      tray.innerHTML = ""; binEls.forEach(function (b) { b.innerHTML = ""; });
      order.forEach(function (it) { (it.at == null ? tray : binEls[groups.indexOf(it.at)]).appendChild(chip(it)); });
      if (!tray.children.length) tray.appendChild(h("span", "font-size:12.5px;color:" + MUTED, "All sorted."));
      result.textContent = "";
    }
    check.onclick = function () {
      var right = 0, placed = 0;
      items.forEach(function (it) { if (it.at == null) return; placed++; var ok = it.at === it.group; if (ok) right++; var c = chips[it.i]; c.style.borderColor = ok ? OK : BAD; c.style.background = ok ? "#e8f5ee" : "#fbeceb"; });
      result.textContent = placed < items.length ? right + " of " + placed + " right so far (" + (items.length - placed) + " still to sort)." : right === items.length ? "All " + right + " right." : right + " of " + items.length + " right. The red ones belong somewhere else.";
      result.style.color = right === items.length ? OK : INK;
    };
    again.onclick = function () { items.forEach(function (it) { it.at = null; }); picked = null; draw(); };
    var ctl = row(); ctl.style.marginTop = "10px"; ctl.appendChild(check); ctl.appendChild(again); ctl.appendChild(result);
    el.appendChild(tip); el.appendChild(tray); el.appendChild(bins); el.appendChild(ctl);
    draw();
  }

  // —— Match pairs: tap one on the left, then its partner on the right ——
  function match(el, o) {
    var pairs = o.pairs || [], chosen = {}, left = null;
    var rights = pairs.map(function (p, i) { return { text: p.right, i: i }; }).sort(function (a, b) { return ((a.i * 7919) % 11) - ((b.i * 7919) % 11) || a.i - b.i; });
    var grid = h("div", "display:grid;grid-template-columns:1fr 1fr;gap:8px 18px");
    var tip = h("div", "font-size:12.5px;color:" + MUTED + ";margin-bottom:8px", "Tap one on the left, then the one it goes with.");
    var L = pairs.map(function (p, i) { var b = h("button", "text-align:left;min-height:38px;height:auto;padding:6px 12px;white-space:normal"); b.type = "button"; b.textContent = p.left; b.onclick = function () { left = left === i ? null : i; draw(); }; return b; });
    var R = rights.map(function (r) { var b = h("button", "text-align:left;min-height:38px;height:auto;padding:6px 12px;white-space:normal"); b.type = "button"; b.textContent = r.text; b.onclick = function () { if (left == null) return; Object.keys(chosen).forEach(function (k) { if (chosen[k] === r.i) delete chosen[k]; }); chosen[left] = r.i; left = null; draw(); }; return b; });
    for (var k = 0; k < pairs.length; k++) { grid.appendChild(L[k]); grid.appendChild(R[k]); }
    var result = h("div", "font-size:14px;font-weight:600;min-height:22px"), checked = false;
    function draw(show) {
      checked = !!show;
      L.forEach(function (b, i) { var c = chosen[i]; var hue = c != null ? PAL[i % PAL.length] : null; b.style.borderColor = left === i ? ACCENT : hue || LINE; b.style.boxShadow = hue ? "inset 4px 0 0 " + hue : "none"; if (checked && c != null) b.style.background = c === i ? "#e8f5ee" : "#fbeceb"; else b.style.background = "#fff"; });
      R.forEach(function (b, j) { var r = rights[j], owner = Object.keys(chosen).filter(function (k) { return chosen[k] === r.i; })[0]; var hue = owner != null ? PAL[owner % PAL.length] : null; b.style.borderColor = hue || LINE; b.style.boxShadow = hue ? "inset 4px 0 0 " + hue : "none"; b.style.background = "#fff"; });
      if (!checked) result.textContent = "";
    }
    var check = button("Check", true), again = button("Start again");
    check.onclick = function () { var right = pairs.filter(function (p, i) { return chosen[i] === i; }).length, made = Object.keys(chosen).length; draw(true); result.textContent = made < pairs.length ? right + " of " + made + " right so far" : right === pairs.length ? "All " + right + " matched." : right + " of " + pairs.length + " right."; result.style.color = right === pairs.length ? OK : INK; };
    again.onclick = function () { chosen = {}; left = null; draw(); };
    var ctl = row(); ctl.style.marginTop = "12px"; ctl.appendChild(check); ctl.appendChild(again); ctl.appendChild(result);
    el.appendChild(tip); el.appendChild(grid); el.appendChild(ctl);
    draw();
  }

  // —— A calculator from formulas: fields to fill in, answers that follow ——
  function calc(el, o) {
    var vals = {}, ins = o.inputs || [], outs = (o.outputs || []).map(function (x) { return { label: x.label, f: compile(x.f), unit: x.unit || "", digits: x.digits == null ? 2 : +x.digits }; });
    var form = h("div", "display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));margin-bottom:12px");
    ins.forEach(function (x) {
      vals[x.name] = +x.value || 0;
      var lab = h("label", "display:flex;flex-direction:column;gap:4px");
      lab.appendChild(h("span", "", x.label + (x.unit ? " (" + x.unit + ")" : "")));
      var input = h("input", "width:100%"); input.type = "number"; input.value = x.value; if (x.step != null) input.step = x.step; else input.step = "any";
      if (x.min != null) input.min = x.min; if (x.max != null) input.max = x.max;
      input.addEventListener("input", function () { vals[x.name] = input.value === "" ? NaN : +input.value; show(); });
      lab.appendChild(input); form.appendChild(lab);
    });
    var res = h("div", "display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(160px,1fr))");
    var cells = outs.map(function (x) { var c = h("div", "border:1px solid " + LINE + ";border-radius:12px;padding:10px 12px;background:" + LANE); c.appendChild(h("div", "font-size:12px;color:" + INK2, x.label)); var v = h("div", "font-size:24px;font-weight:650;letter-spacing:-.02em"); c.appendChild(v); res.appendChild(c); return v; });
    function show() { outs.forEach(function (x, i) { var v = x.f(vals); cells[i].textContent = isFinite(v) ? num(v, x.digits) + (x.unit ? " " + x.unit : "") : "—"; }); }
    el.appendChild(form); el.appendChild(res);
    show();
  }

  // —— Chance: toss, roll or spin, once or many times, and see how the results settle ——
  function chance(el, o) {
    var kind = o.kind || "coin", faces;
    if (kind === "coin") faces = [{ label: "Heads", w: 1 }, { label: "Tails", w: 1 }];
    else if (kind === "dice") { faces = []; for (var i = 1; i <= (+o.sides || 6); i++) faces.push({ label: String(i), w: 1 }); }
    else faces = (o.sectors || []).map(function (s) { return { label: s.label, w: +s.weight || 1 }; });
    var total = faces.reduce(function (a, f) { return a + f.w; }, 0), counts = faces.map(function () { return 0; }), n = 0;
    var last = h("div", "font-size:26px;font-weight:650;text-align:center;min-height:34px", "—");
    var spin = null;
    if (kind === "spinner") {
      var ang = 0;
      spin = canvasBox(el, 170, function (ctx, w, hh) {
        var R = 76, cx = w / 2, cy = hh / 2, a = -Math.PI / 2;
        faces.forEach(function (f, i) { var b = a + f.w / total * Math.PI * 2; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, a, b); ctx.closePath(); ctx.fillStyle = PAL[i % PAL.length]; ctx.fill(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke(); var mid = (a + b) / 2; ctx.fillStyle = "#fff"; ctx.font = "600 12px system-ui,sans-serif"; ctx.textAlign = "center"; ctx.fillText(f.label.slice(0, 10), cx + Math.cos(mid) * R * 0.6, cy + Math.sin(mid) * R * 0.6 + 4); a = b; });
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang); ctx.fillStyle = INK; ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(0, -R - 6); ctx.lineTo(5, 0); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      });
      spin.turnTo = function (k) { var a0 = 0; for (var j = 0; j < k; j++) a0 += faces[j].w; var mid = (a0 + faces[k].w * (0.2 + Math.random() * 0.6)) / total * Math.PI * 2; ang = mid; spin.redraw(); };
    }
    el.appendChild(last);
    var holder = h("div"); el.appendChild(holder);
    var b = Q.bars(holder, { labels: faces.map(function (f) { return f.label; }), values: counts.slice(), height: 170 });
    var info = h("div", "font-size:12.5px;color:" + INK2 + ";text-align:center;margin-top:4px");
    el.appendChild(info);
    function pick() { var r = Math.random() * total; for (var j = 0; j < faces.length; j++) { r -= faces[j].w; if (r < 0) return j; } return faces.length - 1; }
    function go(times) {
      var k = 0;
      for (var t = 0; t < times; t++) { k = pick(); counts[k]++; n++; }
      last.textContent = times === 1 ? faces[k].label : times + " more";
      if (spin) spin.turnTo(k);
      b.set({ values: counts.slice() });
      info.textContent = n + " so far · " + faces.map(function (f, j) { return f.label + " " + num(counts[j] / n * 100, 0) + "% (expected " + num(f.w / total * 100, 0) + "%)"; }).join(" · ");
    }
    var ctl = row(); ctl.style.cssText += ";justify-content:center;margin-top:10px";
    var verb = kind === "coin" ? "Toss" : kind === "dice" ? "Roll" : "Spin";
    [1, 10, 100].forEach(function (t, i) { var bt = button(verb + (t > 1 ? " " + t + " times" : ""), i === 0); bt.onclick = function () { go(t); }; ctl.appendChild(bt); });
    var reset = button("Start again"); reset.onclick = function () { counts = faces.map(function () { return 0; }); n = 0; last.textContent = "—"; info.textContent = ""; b.set({ values: counts.slice() }); };
    ctl.appendChild(reset);
    el.appendChild(ctl);
  }

  // —— A chooser (in a conversation with a teacher only): pick, then hand the choice back ——
  function chooser(el, o) {
    var picks = (o.groups || []).map(function () { return []; });
    if (o.question) el.appendChild(h("div", "font-weight:650;font-size:15px;margin-bottom:10px", o.question));
    (o.groups || []).forEach(function (g, gi) {
      var part = h("div", "margin-bottom:12px");
      if (g.label) part.appendChild(h("div", "font-size:12.5px;color:" + INK2 + ";margin-bottom:6px", g.label));
      var r = row(); r.style.gap = "8px";
      var btns = g.options.map(function (opt) {
        var bt = button(opt); bt.setAttribute("aria-pressed", "false");
        bt.onclick = function () {
          var on = picks[gi].indexOf(opt) >= 0;
          if (g.multi) picks[gi] = on ? picks[gi].filter(function (x) { return x !== opt; }) : picks[gi].concat([opt]);
          else picks[gi] = on ? [] : [opt];
          btns.forEach(function (x) { var sel = picks[gi].indexOf(x.textContent) >= 0; x.style.borderColor = sel ? ACCENT : LINE; x.style.background = sel ? "#eef0fb" : "#fff"; x.setAttribute("aria-pressed", sel ? "true" : "false"); });
        };
        r.appendChild(bt); return bt;
      });
      part.appendChild(r); el.appendChild(part);
    });
    var send = button(o.send || "Use these", true);
    send.onclick = function () {
      var words = (o.groups || []).map(function (g, i) { return picks[i].length ? (g.label ? g.label + ": " : "") + picks[i].join(", ") : ""; }).filter(Boolean).join("; ");
      if (words) Q.say(words);
    };
    el.appendChild(send);
  }

  var KINDS = {
    numberline: numberline, fractions: fractions, graph: graph, chart: chart, venn: venn,
    timeline: function (e, o) { steps(e, o, true); }, steps: function (e, o) { steps(e, o, false); },
    sort: sort, match: match, calc: calc, chance: chance, chooser: chooser,
  };
  Q.viz = function (target, spec) {
    var el = box(target), f = KINDS[spec && spec.type];
    if (!f) throw new Error("Q.viz: no visualization called " + (spec && spec.type));
    if (spec.caption) { el.appendChild(h("div", "font-size:13.5px;color:" + INK2 + ";margin-bottom:10px", spec.caption)); }
    f(el, spec);
  };
  Q.compile = compile;
})();
