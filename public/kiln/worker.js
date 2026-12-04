// Builds Kiln models off the page's own thread (components/KilnModel.tsx): the kernel is loaded once and keeps what
// it has already built, so moving a slider only rebuilds what depends on it.
const v = self.location.search;
const ready = Promise.all([import('./manifold.js' + v), import('./kiln.js' + v)]).then(async ([m, k]) => k.createKiln(await m.default()));
const docs = new Map();
const TRIS = 900000;

self.onmessage = async ({ data }) => {
  const { id, src, sets } = data;
  try {
    const K = await ready;
    let doc = docs.get(src);
    if (!doc) { doc = K.parse(src); if (docs.size > 24) docs.clear(); docs.set(src, doc); }
    const ops = Object.entries(sets ?? {}).filter(([n, x]) => Number.isFinite(x) && doc.params.some((p) => p.name === n)).map(([n, x]) => ({ op: 'replace', path: `/params/${n}/value`, value: x }));
    if (ops.length) doc = K.applyPatch(doc, ops);
    const r = K.evaluate(doc);
    if (r.error) { self.postMessage({ id, error: String(r.error.msg ?? r.error), parts: [] }); return; }
    if (r.parts.reduce((n, p) => n + (p.tris || 0), 0) > TRIS) { self.postMessage({ id, error: 'heavy', parts: [] }); return; }
    const parts = r.parts.map((p) => {
      const m = K.mesh(p, r.view?.cut);
      // a glowing part is often several lamps: the renderer gets each piece's place and size
      let glows = [];
      if (p.mat.emit > 0) {
        const pcs = p.solid.m.decompose();
        glows = pcs.slice(0, 12).map((q) => { const b = q.boundingBox(); return { c: [0, 1, 2].map((i) => (b.min[i] + b.max[i]) / 2), s: [0, 1, 2].map((i) => b.max[i] - b.min[i]) }; });
        pcs.forEach((q) => q.delete());
        const cut = r.view?.cut; if (cut != null) glows = glows.filter((g) => g.c[2] - g.s[2] / 2 < cut);
      }
      return { name: p.name, mat: p.mat, glows, positions: m.positions, indices: m.indices };
    });
    self.postMessage({ id, view: r.view, queries: r.queries ?? [], params: doc.params.map((p) => ({ name: p.name, value: p.value, min: p.min, max: p.max, step: p.step })), parts },
      parts.flatMap((p) => [p.positions.buffer, p.indices.buffer]));
  } catch (e) {
    self.postMessage({ id, error: String(e?.message ?? e), parts: [] });
  }
};
