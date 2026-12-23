
(function () {
  "use strict";

  const NMIN = 30;
  const NHIDE = 10;
  const ALL = "todas las barreras";
  const TIPO_CORTO = {
    "todas las barreras": "todas", "coste": "coste", "infraestructura y servicio": "infraestructura y servicio",
    "social y normativa": "social y normativa", "psicológica (seguridad, miedo)": "psicológica (seguridad, miedo)",
    "capacidad": "capacidad", "tecnológica e información": "tecnológica e información", "motivación y actitud": "motivación y actitud"
  };
  const DIMCORTA = { genero: "género", limitacion: "limitación", renta: "renta", municipio: "municipio", migracion: "origen migrante",
    idioma: "dificultad de idioma", cuidados: "cuidados", edad: "edad", carnet: "carnet" };
  const HINT_TIPO = {
    "todas las barreras": "Media de todas las afirmaciones de barrera del bloque.",
    "coste": "Precio, tarifas, gastos asociados.",
    "infraestructura y servicio": "Frecuencia, cobertura, estado de vías, aparcamiento, disponibilidad.",
    "social y normativa": "Normas, expectativas de otras personas, regulación.",
    "psicológica (seguridad, miedo)": "Inseguridad, miedo, incomodidad percibida.",
    "capacidad": "Capacidad física, edad, salud, equipaje o personas a cargo.",
    "tecnológica e información": "Apps, billetes, información, idioma.",
    "motivación y actitud": "Hábitos, preferencias, falta de interés."
  };

  const nfd = (d) => new Intl.NumberFormat("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });
  const f1 = nfd(1), f2 = nfd(2);
  const fN = (n) => Math.round(n).toLocaleString("de-DE");
  const sgn = (v, f) => (v > 0 ? "+" : v < 0 ? "−" : "") + f.format(Math.abs(v));

  const S = { modo: null, medida: "pct", dim: "genero", A: null, B: null, diff: false, ref: null, d1: "genero", d2: "limitacion" };
  let D = {};

  function cargar() {
    const X = window.DATOS;
    return Promise.resolve([d3.csvParse(X.personas), d3.csvParse(X.cubo), d3.csvParse(X.items), d3.csvParse(X.comentarios), X.hipotesis, X.meta]).then(([per, cubo, items, com, hip, meta]) => {
      D.meta = meta; D.hip = hip; D.com = com.map((r) => ({ modo: r.modo, tema: r.tema, n: +r.n, total: +r.comentarios, sust: +r.sustantivos }));
      D.per = new Map(per.map((r) => [r.id, r]));
      D.items = items.map((r) => ({ dim: r.dim, modo: r.modo, item: r.item, texto: r.texto, tipo: r.tipo, grupo: r.grupo, n: +r.n, pct: +r.pct }));

      D.v = {};
      for (const r of cubo) {
        const m = (D.v[r.modo] ||= {});
        const t = (m[r.tipo] ||= { id: [], pct: [], media: [] });
        t.id.push(r.id); t.pct.push(+r.pct); t.media.push(+r.media);
      }
    });
  }

  function stats(modo, tipo, medida, pred) {
    const t = D.v[modo] && D.v[modo][tipo];
    if (!t) return { n: 0, mean: NaN, sd: NaN, lo: NaN, hi: NaN };
    const arr = t[medida]; let n = 0, s = 0, s2 = 0;
    for (let i = 0; i < arr.length; i++) {
      if (!pred(D.per.get(t.id[i]))) continue;
      const x = arr[i]; n++; s += x; s2 += x * x;
    }
    if (n === 0) return { n: 0, mean: NaN, sd: NaN, lo: NaN, hi: NaN };
    const mean = s / n, sd = n > 1 ? Math.sqrt(Math.max(0, (s2 - n * mean * mean) / (n - 1))) : NaN;
    const se = n > 1 ? sd / Math.sqrt(n) : NaN;
    return { n, mean, sd, se, lo: mean - 1.96 * se, hi: mean + 1.96 * se };
  }
  const grp = (dim, g) => (p) => p[dim] === g;
  const unidad = () => (S.medida === "pct" ? "pp" : "puntos");
  const fmtV = (v) => (S.medida === "pct" ? f1.format(v) + " %" : f2.format(v));
  const fmtD = (v) => sgn(v, S.medida === "pct" ? f1 : f2) + " " + unidad();
  const tipos = () => [ALL, ...D.meta.tipos];
  const dimLabel = (d) => D.meta.dims[d].etiqueta;
  const grpLabel = (dim, g) => (g === "sí" || g === "no" ? DIMCORTA[dim] + ": " + g : g);

  const $ = (id) => document.getElementById(id);
  const tip = $("tip");
  function showTip(ev, target, lines) {
    tip.replaceChildren();
    lines.forEach((l, i) => {
      const s = document.createElement("span"); s.className = i === 0 ? "v" : "s"; s.textContent = l; tip.appendChild(s);
    });
    tip.hidden = false;
    const r = target.getBoundingClientRect();
    let x = ev && ev.clientX != null && ev.type !== "focus" ? ev.clientX + 14 : r.right + 8;
    let y = ev && ev.clientY != null && ev.type !== "focus" ? ev.clientY + 14 : r.top;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    if (x + w > innerWidth - 8) x = Math.max(8, (ev && ev.type !== "focus" ? ev.clientX : r.left) - w - 14);
    if (y + h > innerHeight - 8) y = Math.max(8, innerHeight - h - 8);
    tip.style.left = x + "px"; tip.style.top = y + "px";
  }
  const hideTip = () => { tip.hidden = true; };
  function attachTip(sel, fn) {
    sel.attr("tabindex", 0)
      .on("mousemove", function (ev, d) { showTip(ev, this, fn(d)); })
      .on("mouseleave", hideTip)
      .on("focus", function (ev, d) { showTip(ev, this, fn(d)); })
      .on("blur", hideTip);
  }

  function gridNav(container) {
    container.addEventListener("keydown", (e) => {
      const el = e.target; if (!el.dataset || el.dataset.r === undefined) return;
      const d = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key];
      if (!d) return;
      e.preventDefault();
      let r = +el.dataset.r, c = +el.dataset.c;
      for (let k = 0; k < 40; k++) {
        r += d[0]; c += d[1];
        const nx = container.querySelector(`[data-r="${r}"][data-c="${c}"]`);
        if (nx) { nx.focus(); return; }
        if (r < -1 || c < -1 || r > 60 || c > 60) return;
      }
    });
  }
  function mkSvg(container, w, h, label) {
    const root = d3.select(container); root.selectAll("*").remove();
    const svg = root.append("svg").attr("viewBox", `0 0 ${w} ${h}`).attr("width", w).attr("role", "img").attr("aria-label", label);
    return svg;
  }
  function tabla(el, cab, filas) {
    const root = d3.select(el); root.selectAll("*").remove();
    const sc = root.append("div").attr("class", "scroll");
    const t = sc.append("table");
    t.append("thead").append("tr").selectAll("th").data(cab).join("th").attr("scope", "col").text((d) => d);
    t.append("tbody").selectAll("tr").data(filas).join("tr").selectAll("td").data((d) => d).join("td").text((d) => d);
  }
  function wrap(txt, max, lines) {
    const out = []; let cur = "";
    for (const w of String(txt).split(/\s+/)) {
      if ((cur + " " + w).trim().length > max) { if (cur) out.push(cur); cur = w; } else cur = (cur + " " + w).trim();
    }
    if (cur) out.push(cur);
    if (out.length > lines) { const k = out.slice(0, lines); k[lines - 1] = k[lines - 1].replace(/\s*\S*$/, "") + "…"; return k; }
    return out;
  }
  function addHatch() {
    if (document.getElementById("hatch-defs")) return;
    const ns = "http://www.w3.org/2000/svg", s = document.createElementNS(ns, "svg");
    s.setAttribute("id", "hatch-defs"); s.setAttribute("width", 0); s.setAttribute("height", 0); s.setAttribute("aria-hidden", "true");
    s.style.position = "absolute";
    s.innerHTML = '<defs><pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" stroke="var(--hatch)" stroke-width="2.2"/></pattern></defs>';
    document.body.appendChild(s);
  }
  const buckets = 7;
  function bucket(v, lo, hi) { if (!(hi > lo)) return 3; return Math.max(0, Math.min(buckets - 1, Math.floor(((v - lo) / (hi - lo)) * buckets))); }
  function divStyle(v, m) {
    const t = Math.min(1, Math.abs(v) / (m || 1)), pole = v >= 0 ? "--div-neg" : "--div-pos";
    return { fill: `color-mix(in srgb, var(${pole}) ${Math.round(t * 100)}%, var(--div-mid))`, cls: "dv" + (t > 0.55 ? 1 : 0) };
  }

  function fillSelect(sel, opts, value) {
    sel.replaceChildren();
    opts.forEach((o) => { const op = document.createElement("option"); op.value = o.v; op.textContent = o.t; sel.appendChild(op); });
    if (value != null) sel.value = value;
  }
  function gruposValidos(dim) { return D.meta.dims[dim].grupos; }
  function syncGrupos() {
    const gs = gruposValidos(S.dim);
    if (!gs.includes(S.A)) S.A = gs[0];
    if (!gs.includes(S.B) || S.B === S.A) S.B = gs.find((g) => g !== S.A);
    if (!gs.includes(S.ref)) S.ref = gs[gs.length > 2 ? 1 : 0];
    const op = gs.map((g) => ({ v: g, t: grpLabel(S.dim, g) }));
    fillSelect($("selA"), op, S.A); fillSelect($("selB"), op, S.B); fillSelect($("selRef"), op, S.ref);
  }

  function heatmap() {
    const gs = gruposValidos(S.dim), W = 960, left = 250, top = 66, rowH = 46, right = 12;
    const cols = S.diff ? gs.filter((g) => g !== S.ref) : gs;
    const rows = tipos();
    const cw = Math.min(130, (W - left - right) / cols.length);
    const H = top + rows.length * rowH + 8;
    const svg = mkSvg("#heat", left + cw * cols.length + right, H, `Mapa de calor de barreras percibidas en ${S.modo} por ${dimLabel(S.dim)}`);
    const dat = rows.map((t) => {
      const ref = S.diff ? stats(S.modo, t, S.medida, grp(S.dim, S.ref)) : null;
      return cols.map((g) => ({ t, g, st: stats(S.modo, t, S.medida, grp(S.dim, g)), ref }));
    });

    const nGrp = {}; gs.forEach((g) => (nGrp[g] = stats(S.modo, ALL, S.medida, grp(S.dim, g)).n));
    const hd = svg.append("g");
    cols.forEach((g, j) => {
      const x = left + j * cw + cw / 2, l = wrap(grpLabel(S.dim, g), Math.max(9, Math.floor(cw / 7.5)), 2);
      const t = hd.append("text").attr("x", x).attr("text-anchor", "middle").attr("y", 18).attr("font-size", 12.5).attr("font-weight", 600);
      l.forEach((s, i) => t.append("tspan").attr("x", x).attr("dy", i ? 14 : 0).text(s));
      hd.append("text").attr("x", x).attr("y", top - 10).attr("text-anchor", "middle").attr("class", "t2").attr("font-size", 11.5)
        .text("n = " + fN(nGrp[g]) + (nGrp[g] < NMIN ? " ⚠" : ""));
    });
    const maxAbs = S.diff ? d3.max(dat.flat().filter((c) => c.st.n >= NMIN && c.ref.n >= NMIN), (c) => Math.abs(c.st.mean - c.ref.mean)) || 1 : 1;
    dat.forEach((row, i) => {
      const y = top + i * rowH;
      const t = rows[i];
      svg.append("text").attr("x", left - 12).attr("y", y + rowH / 2 + 4.5).attr("text-anchor", "end").attr("font-size", 13)
        .attr("font-weight", t === ALL ? 700 : 400).text(TIPO_CORTO[t] || t).append("title").text(HINT_TIPO[t] || "");
      const ok = row.filter((c) => c.st.n >= NMIN).map((c) => c.st.mean);
      let lo = d3.min(ok), hi = d3.max(ok);
      if (ok.length && hi - lo < (S.medida === "pct" ? 5 : 0.15)) { const mid = (lo + hi) / 2, h = (S.medida === "pct" ? 5 : 0.15) / 2; lo = mid - h; hi = mid + h; }
      row.forEach((c, j) => {
        const x = left + j * cw;
        const g = svg.append("g");
        let fill, cls, val;
        if (!c.st.n) { if (j === 0) svg.append("text").attr("x", left + 8).attr("y", y + rowH / 2 + 4.5).attr("class", "t2").attr("font-size", 12).text("sin afirmaciones de este tipo en este medio"); return; }
        if (S.diff) {
          const dv = c.st.mean - c.ref.mean; val = dv;
          const sty = divStyle(dv, maxAbs); fill = sty.fill; cls = sty.cls;
        } else { val = c.st.mean; const b = bucket(val, lo, hi); fill = `var(--seq-${b})`; cls = "tx" + b; }
        const small = c.st.n < NMIN || (S.diff && c.ref.n < NMIN);
        const cell = g.append("rect").attr("class", "cell").attr("x", x + 1).attr("y", y + 1).attr("width", cw - 2).attr("height", rowH - 2).attr("rx", 4)
          .attr("fill", fill).attr("data-r", i).attr("data-c", j)
          .attr("aria-label", `${t}, ${grpLabel(S.dim, c.g)}: ${S.diff ? fmtD(val) : fmtV(val)}, ${fN(c.st.n)} personas${small ? ", grupo pequeño" : ""}`)
          .datum(c);
        if (small) g.append("rect").attr("x", x + 1).attr("y", y + 1).attr("width", cw - 2).attr("height", rowH - 2).attr("rx", 4).attr("fill", "url(#hatch)").attr("pointer-events", "none");
        g.append("text").attr("class", cls).attr("x", x + cw / 2).attr("y", y + rowH / 2 + 5).attr("text-anchor", "middle").attr("font-size", 13.5).attr("font-weight", 600)
          .attr("pointer-events", "none").text(S.diff ? sgn(val, S.medida === "pct" ? f1 : f2) : (S.medida === "pct" ? f1.format(val) : f2.format(val)));
      });
    });
    attachTip(svg.selectAll("rect.cell"), (c) => {
      const L = [`${grpLabel(S.dim, c.g)} · ${TIPO_CORTO[c.t] || c.t}`];
      L.push(`${S.medida === "pct" ? "% con acuerdo" : "Media"}: ${fmtV(c.st.mean)} (IC95 % ${S.medida === "pct" ? f1.format(c.st.lo) + " a " + f1.format(c.st.hi) : f2.format(c.st.lo) + " a " + f2.format(c.st.hi)})`);
      if (S.diff) L.push(`Frente a ${grpLabel(S.dim, S.ref)}: ${fmtD(c.st.mean - c.ref.mean)}`);
      L.push(`Personas: ${fN(c.st.n)}` + (c.st.n < NMIN ? " · grupo pequeño, no interpretar" : ""));
      return L;
    });
    gridNav($("heat"));

    const lg = $("heatLegend"); lg.replaceChildren();
    const add = (html) => { const s = document.createElement("span"); s.className = "key"; s.innerHTML = html; lg.appendChild(s); };
    if (S.diff) {
      add(`<span class="sw" style="background:var(--div-pos)"></span>menos barreras que ${grpLabel(S.dim, S.ref)}`);
      add(`<span class="sw" style="background:var(--div-mid)"></span>igual`);
      add(`<span class="sw" style="background:var(--div-neg)"></span>más barreras que ${grpLabel(S.dim, S.ref)}`);
      add(`<span>Cifra en ${unidad()}. Color en proporción a la mayor diferencia de la vista (${f1.format(maxAbs)} ${unidad()}).</span>`);
    } else {
      add(`<span>menos</span><span class="ramp" style="background:linear-gradient(90deg,var(--seq-0),var(--seq-1),var(--seq-2),var(--seq-3),var(--seq-4),var(--seq-5),var(--seq-6))"></span><span>más</span>`);
      add(`<span>El color se ajusta dentro de cada fila; la cifra es el valor real (${S.medida === "pct" ? "% con acuerdo" : "media de 1 a 5"}).</span>`);
    }
    add(`<span class="key"><svg width="16" height="16" aria-hidden="true"><rect width="16" height="16" rx="3" fill="var(--seq-2)"/><rect width="16" height="16" rx="3" fill="url(#hatch)"/></svg>menos de ${NMIN} personas</span>`);
    $("cap-heat").innerHTML = "";
    $("cap-heat").append(document.createTextNode(`Barreras percibidas para ${S.modo}, por ${dimLabel(S.dim).toLowerCase()}`));
    const sm = document.createElement("small"); sm.textContent = S.diff ? `Diferencia respecto a ${grpLabel(S.dim, S.ref)} en ${unidad()}` : (S.medida === "pct" ? "Porcentaje medio de afirmaciones con acuerdo (4 o 5)" : "Puntuación media de 1 a 5"); $("cap-heat").appendChild(sm);
    const trows = dat.map((row, i) => [TIPO_CORTO[rows[i]] || rows[i], ...row.map((c) => (c.st.n ? (S.diff ? fmtD(c.st.mean - c.ref.mean) : fmtV(c.st.mean)) + ` (n=${fN(c.st.n)})` : "—"))]);
    tabla($("heatTable"), ["Tipo de factor", ...cols.map((g) => grpLabel(S.dim, g))], trows);
  }

  function brecha() {
    const rows = tipos(), W = 960, left = 250, right = 230, top = 62, rowH = 42, pl = left + 10, pr = W - right;
    const H = top + rows.length * rowH + 30;
    const svg = mkSvg("#gap", W, H, `Comparación de ${grpLabel(S.dim, S.A)} y ${grpLabel(S.dim, S.B)} por tipo de factor en ${S.modo}`);
    const dat = rows.map((t) => ({ t, a: stats(S.modo, t, S.medida, grp(S.dim, S.A)), b: stats(S.modo, t, S.medida, grp(S.dim, S.B)) }));
    dat.forEach((d) => {
      d.diff = d.a.mean - d.b.mean; d.se = Math.sqrt((d.a.se || 0) ** 2 + (d.b.se || 0) ** 2);
      d.lo = d.diff - 1.96 * d.se; d.hi = d.diff + 1.96 * d.se; d.clear = d.lo > 0 || d.hi < 0;
    });
    const vals = dat.flatMap((d) => [d.a.lo, d.a.hi, d.b.lo, d.b.hi]).filter(isFinite);
    let x0 = d3.min(vals), x1 = d3.max(vals); const pad = (x1 - x0) * 0.06; x0 -= pad; x1 += pad;
    if (S.medida === "pct") { x0 = Math.max(0, x0); }
    const x = d3.scaleLinear([x0, x1], [pl, pr]).nice();

    const lg = svg.append("g").attr("transform", "translate(0,16)");
    const ka = (gx, col, lab, hollow) => {
      lg.append("circle").attr("cx", gx).attr("cy", 0).attr("r", 6).attr("fill", hollow ? "var(--surface)" : col).attr("stroke", col).attr("stroke-width", 2);
      lg.append("text").attr("x", gx + 12).attr("y", 4).attr("font-size", 13).text(lab);
    };
    ka(left, "var(--s1)", "A · " + grpLabel(S.dim, S.A)); ka(left + 250, "var(--s2)", "B · " + grpLabel(S.dim, S.B));
    lg.append("text").attr("x", pr + 20).attr("y", 4).attr("class", "t2").attr("font-size", 12).text("Diferencia A − B (IC95 %)");
    svg.append("text").attr("x", left).attr("y", 40).attr("class", "t2").attr("font-size", 11.5).text("Punto hueco: menos de " + NMIN + " personas · línea: IC95 % de cada media");

    const gr = svg.append("g").attr("class", "grid");
    x.ticks(6).forEach((t) => {
      gr.append("line").attr("x1", x(t)).attr("x2", x(t)).attr("y1", top - 6).attr("y2", top + rows.length * rowH);
      svg.append("text").attr("x", x(t)).attr("y", top + rows.length * rowH + 18).attr("text-anchor", "middle").attr("class", "t2").attr("font-size", 11.5).text(S.medida === "pct" ? f1.format(t).replace(",0", "") + " %" : f2.format(t));
    });
    dat.forEach((d, i) => {
      const y = top + i * rowH + rowH / 2;
      const g = svg.append("g").datum(d).attr("class", "grow");
      g.append("rect").attr("x", 0).attr("y", y - rowH / 2).attr("width", W).attr("height", rowH).attr("fill", "transparent");
      g.append("text").attr("x", left - 12).attr("y", y + 4.5).attr("text-anchor", "end").attr("font-size", 13).attr("font-weight", d.t === ALL ? 700 : 400).text(TIPO_CORTO[d.t] || d.t);
      if (d.a.n && d.b.n) g.append("line").attr("x1", x(d.a.mean)).attr("x2", x(d.b.mean)).attr("y1", y).attr("y2", y).attr("stroke", "var(--axis)").attr("stroke-width", 3);
      [[d.a, "var(--s1)"], [d.b, "var(--s2)"]].forEach(([s, col], k) => {
        if (!s.n) return;
        const yy = y + (k ? 5 : -5);
        if (isFinite(s.lo)) g.append("line").attr("x1", x(s.lo)).attr("x2", x(s.hi)).attr("y1", yy).attr("y2", yy).attr("stroke", col).attr("stroke-width", 2).attr("opacity", 0.65);
        g.append("circle").attr("cx", x(s.mean)).attr("cy", yy).attr("r", 6).attr("fill", s.n < NMIN ? "var(--surface)" : col).attr("stroke", col).attr("stroke-width", 2);
      });
      const txt = isFinite(d.diff) ? `${sgn(d.diff, S.medida === "pct" ? f1 : f2)} ${unidad()}` : "—";
      g.append("text").attr("x", pr + 20).attr("y", y - 1).attr("font-size", 14).attr("font-weight", 700).text(txt);
      g.append("text").attr("x", pr + 20).attr("y", y + 14).attr("class", "t2").attr("font-size", 11.5)
        .text(isFinite(d.diff) ? `[${sgn(d.lo, S.medida === "pct" ? f1 : f2)} ; ${sgn(d.hi, S.medida === "pct" ? f1 : f2)}] ${d.clear ? "· clara" : "· no concluyente"}` : "");
      g.attr("aria-label", `${TIPO_CORTO[d.t] || d.t}: A ${fmtV(d.a.mean)}, B ${fmtV(d.b.mean)}, diferencia ${txt}`);
    });
    attachTip(svg.selectAll("g.grow"), (d) => [
      TIPO_CORTO[d.t] || d.t,
      `A · ${grpLabel(S.dim, S.A)}: ${fmtV(d.a.mean)} (n = ${fN(d.a.n)})`,
      `B · ${grpLabel(S.dim, S.B)}: ${fmtV(d.b.mean)} (n = ${fN(d.b.n)})`,
      `Diferencia A − B: ${isFinite(d.diff) ? fmtD(d.diff) : "—"}${d.clear ? " · el IC95 % no incluye el cero" : " · el IC95 % incluye el cero"}`
    ]);
    $("cap-gap").textContent = "";
    $("cap-gap").append(document.createTextNode(`${grpLabel(S.dim, S.A)} frente a ${grpLabel(S.dim, S.B)} · ${S.modo}`));
    const sm = document.createElement("small"); sm.textContent = `Dimensión: ${dimLabel(S.dim)} (se elige en la sección 1). ${S.medida === "pct" ? "% con acuerdo" : "Media de 1 a 5"}.`; $("cap-gap").appendChild(sm);
    tabla($("gapTable"), ["Tipo de factor", `A · ${grpLabel(S.dim, S.A)}`, `B · ${grpLabel(S.dim, S.B)}`, "Diferencia A − B", "IC95 %"],
      dat.map((d) => [TIPO_CORTO[d.t] || d.t, `${fmtV(d.a.mean)} (n=${fN(d.a.n)})`, `${fmtV(d.b.mean)} (n=${fN(d.b.n)})`, isFinite(d.diff) ? fmtD(d.diff) : "—", isFinite(d.diff) ? `${f1.format(d.lo)} a ${f1.format(d.hi)}` : "—"]));
  }

  function cruces() {
    const d1 = S.d1, d2 = S.d2, g1 = gruposValidos(d1), g2 = gruposValidos(d2);
    const cols = tipos(), W = 960, left = 270, top = 76, rowH = 34, right = 10;
    const filas = [];
    g1.forEach((a) => g2.forEach((b) => {
      const n = stats(S.modo, ALL, S.medida, (p) => p[d1] === a && p[d2] === b).n;
      filas.push({ a, b, n });
    }));
    const vis = filas.filter((f) => f.n >= NHIDE), ocultas = filas.length - vis.length;
    const cw = (960 - left - right) / cols.length, H = top + vis.length * rowH + 10;
    const svg = mkSvg("#cross", 960, H, `Cruce de ${dimLabel(d1)} y ${dimLabel(d2)} en ${S.modo}`);
    const SH = { "todas las barreras": ["todas las", "barreras"], "coste": ["coste"], "infraestructura y servicio": ["infraestructura", "y servicio"], "social y normativa": ["social y", "normativa"], "psicológica (seguridad, miedo)": ["psicológica"], "capacidad": ["capacidad"], "tecnológica e información": ["tecnología e", "información"], "motivación y actitud": ["motivación", "y actitud"] };
    cols.forEach((t, j) => {
      const tx = left + j * cw + cw / 2, tt = svg.append("text").attr("x", tx).attr("y", top - 30).attr("text-anchor", "middle").attr("font-size", 12).attr("font-weight", t === ALL ? 700 : 600);
      SH[t].forEach((s, i) => tt.append("tspan").attr("x", tx).attr("dy", i ? 13 : 0).text(s));
    });
    svg.append("text").attr("x", left - 12).attr("y", top - 8).attr("text-anchor", "end").attr("class", "t2").attr("font-size", 11.5).text("perfil · n");
    const mat = vis.map((f) => cols.map((t) => stats(S.modo, t, S.medida, (p) => p[d1] === f.a && p[d2] === f.b)));
    const rng = cols.map((_, j) => { const v = mat.map((r) => r[j]).filter((s) => s.n >= NMIN).map((s) => s.mean); let lo = d3.min(v), hi = d3.max(v); const mr = S.medida === "pct" ? 5 : 0.15; if (v.length && hi - lo < mr) { const m = (lo + hi) / 2; lo = m - mr / 2; hi = m + mr / 2; } return [lo, hi]; });
    vis.forEach((f, i) => {
      const y = top + i * rowH, lab = `${grpLabel(d1, f.a)} · ${grpLabel(d2, f.b)}`;
      svg.append("text").attr("x", left - 12).attr("y", y + rowH / 2 + 4.5).attr("text-anchor", "end").attr("font-size", 12.5).text(lab + "  ·  " + fN(f.n)).attr("class", f.n < NMIN ? "t2" : null);
      cols.forEach((t, j) => {
        const s = mat[i][j], xx = left + j * cw; if (!s.n) return;
        const b = bucket(s.mean, rng[j][0], rng[j][1]), small = s.n < NMIN;
        const c = svg.append("rect").attr("class", "cell").attr("x", xx + 1).attr("y", y + 1).attr("width", cw - 2).attr("height", rowH - 2).attr("rx", 4)
          .attr("fill", small ? "var(--grid)" : `var(--seq-${b})`).attr("data-r", i).attr("data-c", j)
          .attr("aria-label", `${lab}, ${TIPO_CORTO[t]}: ${fmtV(s.mean)}, ${fN(s.n)} personas${small ? ", grupo pequeño" : ""}`).datum({ lab, t, s });
        if (small) svg.append("rect").attr("x", xx + 1).attr("y", y + 1).attr("width", cw - 2).attr("height", rowH - 2).attr("rx", 4).attr("fill", "url(#hatch)").attr("pointer-events", "none");
        else svg.append("text").attr("class", "tx" + b).attr("x", xx + cw / 2).attr("y", y + rowH / 2 + 4.5).attr("text-anchor", "middle").attr("font-size", 12.5).attr("font-weight", 600).attr("pointer-events", "none").text(S.medida === "pct" ? f1.format(s.mean) : f2.format(s.mean));
      });
    });
    attachTip(svg.selectAll("rect.cell"), (c) => [`${c.lab}`, `${TIPO_CORTO[c.t]}: ${fmtV(c.s.mean)} (IC95 % ${f1.format(c.s.lo)} a ${f1.format(c.s.hi)})`, `Personas: ${fN(c.s.n)}` + (c.s.n < NMIN ? " · grupo pequeño, no interpretar" : "")]);
    gridNav($("cross"));
    $("cap-cross").textContent = ""; $("cap-cross").append(document.createTextNode(`${dimLabel(d1)} × ${dimLabel(d2).toLowerCase()} · ${S.modo}`));
    const sm = document.createElement("small");
    sm.textContent = `El color se ajusta dentro de cada columna (compara perfiles en un mismo factor). Gris rayado: menos de ${NMIN} personas.` + (ocultas ? ` Se omiten ${ocultas} combinaciones con menos de ${NHIDE} personas.` : "");
    $("cap-cross").appendChild(sm);
    tabla($("crossTable"), ["Perfil", "n", ...cols.map((t) => TIPO_CORTO[t])], vis.map((f, i) => [`${grpLabel(d1, f.a)} · ${grpLabel(d2, f.b)}`, fN(f.n), ...mat[i].map((s) => (s.n ? fmtV(s.mean) : "—"))]));
  }

  function afirmaciones() {
    const rows = D.items.filter((r) => r.dim === S.dim && r.modo === S.modo && (r.grupo === S.A || r.grupo === S.B));
    const by = d3.group(rows, (r) => r.item), out = [];
    by.forEach((v) => {
      const a = v.find((r) => r.grupo === S.A), b = v.find((r) => r.grupo === S.B);
      if (a && b && a.n >= NMIN && b.n >= NMIN) out.push({ texto: a.texto, tipo: a.tipo, a, b, diff: a.pct - b.pct });
    });
    out.sort((p, q) => Math.abs(q.diff) - Math.abs(p.diff));
    const top = out.slice(0, 12), W = 960, left = 470, right = 40, hh = 62, rowH = 42, H = hh + top.length * rowH + 14;
    const svg = mkSvg("#items", W, H, "Afirmaciones que más separan a los dos grupos");
    if (!top.length) { svg.append("text").attr("x", 10).attr("y", 30).text("No hay afirmaciones con suficientes personas en ambos grupos para esta selección."); tabla($("itemsTable"), ["Afirmación"], []); return; }
    const m = Math.ceil((d3.max(top, (d) => Math.abs(d.diff)) + 1) / 5) * 5, xs = d3.scaleLinear([-m, m], [left, W - right]);
    svg.append("text").attr("x", xs(0) - 8).attr("y", 18).attr("text-anchor", "end").attr("font-size", 12.5).attr("font-weight", 600).text("← más acuerdo en B · " + grpLabel(S.dim, S.B));
    svg.append("text").attr("x", xs(0) + 8).attr("y", 18).attr("font-size", 12.5).attr("font-weight", 600).text("más acuerdo en A · " + grpLabel(S.dim, S.A) + " →");
    svg.append("text").attr("x", xs(0)).attr("y", 36).attr("text-anchor", "middle").attr("class", "t2").attr("font-size", 11.5).text("diferencia en puntos porcentuales de personas de acuerdo");
    const gr = svg.append("g").attr("class", "grid");
    xs.ticks(6).forEach((t) => { gr.append("line").attr("x1", xs(t)).attr("x2", xs(t)).attr("y1", hh - 8).attr("y2", hh + top.length * rowH); svg.append("text").attr("x", xs(t)).attr("y", hh + top.length * rowH + 12).attr("text-anchor", "middle").attr("class", "t2").attr("font-size", 11).text((t > 0 ? "+" : t < 0 ? "−" : "") + Math.abs(t)); });
    svg.append("line").attr("class", "axisline").attr("x1", xs(0)).attr("x2", xs(0)).attr("y1", hh - 8).attr("y2", hh + top.length * rowH);
    top.forEach((d, i) => {
      const y = hh + i * rowH, g = svg.append("g").datum(d).attr("class", "irow");
      g.append("rect").attr("x", 0).attr("y", y).attr("width", W).attr("height", rowH).attr("fill", "transparent");
      const ls = wrap(d.texto, 62, 2);
      const t = g.append("text").attr("x", left - 14).attr("y", y + (ls.length > 1 ? 16 : 22)).attr("text-anchor", "end").attr("font-size", 12.5);
      ls.forEach((s, k) => t.append("tspan").attr("x", left - 14).attr("dy", k ? 14 : 0).text(s));
      const x0 = xs(0), x1 = xs(d.diff), bx = Math.min(x0, x1), bw = Math.max(2, Math.abs(x1 - x0));
      g.append("rect").attr("x", bx).attr("y", y + 9).attr("width", bw).attr("height", 20).attr("rx", 3).attr("fill", d.diff >= 0 ? "var(--s1)" : "var(--s2)");
      g.append("text").attr("x", d.diff >= 0 ? x1 + 6 : x1 - 6).attr("y", y + 24).attr("text-anchor", d.diff >= 0 ? "start" : "end").attr("font-size", 12.5).attr("font-weight", 600).text(sgn(d.diff, f1));
      g.attr("aria-label", `${d.texto}: ${S.A} ${f1.format(d.a.pct)} %, ${S.B} ${f1.format(d.b.pct)} %`);
    });
    attachTip(svg.selectAll("g.irow"), (d) => [d.texto, `Tipo: ${d.tipo}`, `A · ${grpLabel(S.dim, S.A)}: ${f1.format(d.a.pct)} % de acuerdo (n = ${fN(d.a.n)})`, `B · ${grpLabel(S.dim, S.B)}: ${f1.format(d.b.pct)} % de acuerdo (n = ${fN(d.b.n)})`, `Diferencia: ${sgn(d.diff, f1)} pp`]);
    $("cap-items").textContent = ""; $("cap-items").append(document.createTextNode(`Afirmaciones con mayor diferencia · ${S.modo}`));
    const sm = document.createElement("small"); sm.textContent = `Las ${top.length} de ${out.length} con mayor distancia. Las afirmaciones favorables aparecen como «En desacuerdo con…». Siempre más acuerdo = más barrera.`; $("cap-items").appendChild(sm);
    tabla($("itemsTable"), ["Afirmación", "Tipo", `A · ${grpLabel(S.dim, S.A)}`, `B · ${grpLabel(S.dim, S.B)}`, "Diferencia (pp)"], top.map((d) => [d.texto, d.tipo, `${f1.format(d.a.pct)} % (n=${fN(d.a.n)})`, `${f1.format(d.b.pct)} % (n=${fN(d.b.n)})`, sgn(d.diff, f1)]));
  }

  function comentarios() {
    const rows = D.com.filter((r) => r.modo === S.modo).sort((a, b) => (a.tema === "sin tema asignado") - (b.tema === "sin tema asignado") || b.n - a.n);
    const W = 960, left = 270, rowH = 32, H = rows.length * rowH + 16, right = 60;
    const svg = mkSvg("#com", W, H, `Temas de los comentarios libres sobre ${S.modo}`);
    if (!rows.length) return;
    const xs = d3.scaleLinear([0, d3.max(rows, (r) => r.n) * 1.1], [left, W - right]);
    rows.forEach((r, i) => {
      const y = i * rowH + 4, g = svg.append("g").datum(r).attr("class", "crow").attr("aria-label", `${r.tema}: ${r.n} comentarios`);
      g.append("rect").attr("x", 0).attr("y", y).attr("width", W).attr("height", rowH).attr("fill", "transparent");
      g.append("text").attr("x", left - 12).attr("y", y + 19).attr("text-anchor", "end").attr("font-size", 13).text(r.tema);
      g.append("rect").attr("x", left).attr("y", y + 5).attr("width", Math.max(2, xs(r.n) - left)).attr("height", 20).attr("rx", 3).attr("fill", r.tema === "sin tema asignado" ? "var(--axis)" : "var(--s1)");
      g.append("text").attr("x", xs(r.n) + 6).attr("y", y + 20).attr("font-size", 12.5).attr("font-weight", 600).text(r.n);
    });
    attachTip(svg.selectAll("g.crow"), (r) => [r.tema, `${r.n} comentarios`, `De ${fN(r.sust)} con contenido (${fN(r.total)} en total)`]);
    const r0 = rows[0];
    $("cap-com").textContent = ""; $("cap-com").append(document.createTextNode(`Comentarios libres sobre ${S.modo}, por tema`));
    const sm = document.createElement("small"); sm.textContent = `${fN(r0.sust)} comentarios con contenido, de ${fN(r0.total)} escritos. Un comentario puede tener varios temas.`; $("cap-com").appendChild(sm);
    tabla($("comTable"), ["Tema", "Comentarios"], rows.map((r) => [r.tema, r.n]));
  }

  const HVIEW = {
    H1: { modo: "transporte público local", dim: "genero", A: "mujer", B: "hombre" },
    H2: { modo: "bicicleta", dim: "limitacion", A: "sí", B: "no" },
    H3: { modo: "coche", dim: "limitacion", A: "sí", B: "no", d1: "genero", d2: "limitacion" },
    H4: { modo: "coche", dim: "renta", A: "< 850 €", B: "> 6.000 €" },
    H5: { modo: "transporte público local", dim: "municipio", A: "pueblo", B: "gran ciudad" },
    H6: { modo: "transporte público local", dim: "idioma", A: "sí", B: "no" }
  };
  function puntosHip(id, h) {
    const d = h.datos, P = [];
    const mode = (m) => (m === "transporte público local" ? "transporte público" : m);
    if (id === "H1") { Object.entries(d).forEach(([m, o]) => Object.entries(o).forEach(([k, v]) => v && P.push({ l: `${mode(m)} · ${k === "psicologica" ? "psicológica" : k}`, ...v, n: Math.min(v.na, v.nb) }))); }
    else if (id === "H2") Object.entries(d).forEach(([m, v]) => P.push({ l: mode(m), ...v, n: Math.min(v.na, v.nb) }));
    else if (id === "H3") Object.entries(d).forEach(([m, v]) => P.push({ l: mode(m), ...v, n: d3.min(v.n) }));
    else if (id === "H4") Object.entries(d).forEach(([m, o]) => { P.push({ l: mode(m) + " · general", ...o.base, n: Math.min(o.base.na, o.base.nb) }); P.push({ l: mode(m) + " · con limitación", ...o.con_limitacion, n: d3.min(o.con_limitacion.n) }); });
    else if (id === "H5") [["base", "todas las personas"], ["con_carnet", "con carnet"], ["sin_carnet", "sin carnet"]].forEach(([k, l]) => P.push({ l, ...d[k], n: Math.min(d[k].na, d[k].nb) }));
    else if (id === "H6") P.push({ l: "migrante con dificultad de idioma", ...d.tecnologica, n: Math.min(d.tecnologica.na, d.tecnologica.nb) });
    return P;
  }
  function forest(container, P, H) {
    const rh = 22, W = 380, left = 196, right = 16, h = P.length * rh + 24;
    const lo = Math.min(0, d3.min(P, (p) => p.lo)), hi = Math.max(0, d3.max(P, (p) => p.hi));
    const x = d3.scaleLinear([lo, hi], [left, W - right]).nice();
    const svg = d3.select(container).append("svg").attr("viewBox", `0 0 ${W} ${h}`).attr("width", W).attr("role", "img").attr("aria-label", `Diferencias con intervalo de confianza, ${H.titulo}`).attr("class", "forest");
    svg.append("line").attr("class", "ref").attr("x1", x(0)).attr("x2", x(0)).attr("y1", 0).attr("y2", P.length * rh);
    P.forEach((p, i) => {
      const y = i * rh + rh / 2, small = p.n < NMIN;
      const g = svg.append("g").datum(p).attr("class", "frow");
      g.append("rect").attr("x", 0).attr("y", y - rh / 2).attr("width", W).attr("height", rh).attr("fill", "transparent");
      const lab = p.l;
      g.append("text").attr("x", left - 6).attr("y", y + 4).attr("text-anchor", "end").attr("font-size", 11).attr("class", "t2").text(lab);
      g.append("line").attr("x1", x(p.lo)).attr("x2", x(p.hi)).attr("y1", y).attr("y2", y).attr("stroke", "var(--s1)").attr("stroke-width", 2);
      g.append("circle").attr("cx", x(p.diff)).attr("cy", y).attr("r", 4.5).attr("fill", small ? "var(--surface)" : "var(--s1)").attr("stroke", "var(--s1)").attr("stroke-width", 2);
      g.attr("aria-label", `${p.l}: ${sgn(p.diff, f1)} pp, IC95 % ${f1.format(p.lo)} a ${f1.format(p.hi)}, ${p.n} personas`);
    });
    x.ticks(4).forEach((t) => svg.append("text").attr("x", x(t)).attr("y", P.length * rh + 14).attr("text-anchor", "middle").attr("font-size", 10).attr("class", "t2").text(t));
    attachTip(svg.selectAll("g.frow"), (p) => [p.l, `${sgn(p.diff, f1)} pp (IC95 % ${f1.format(p.lo)} a ${f1.format(p.hi)})`, `Personas en el grupo más pequeño: ${fN(p.n)}` + (p.n < NMIN ? " · grupo pequeño" : "")]);
  }
  function tarjetas() {
    const wrapEl = $("cards"); wrapEl.replaceChildren();
    const ET = { "apoyada": "Apoyada", "parcial": "Parcialmente apoyada", "no apoyada": "No apoyada", "no concluyente": "No concluyente" };
    const ICON = { "apoyada": "✓", "parcial": "◐", "no apoyada": "✕", "no concluyente": "?" };
    Object.entries(D.hip).forEach(([id, h]) => {
      const c = document.createElement("article"); c.className = "card";
      const k = h.veredicto.replace(" ", "-");
      c.innerHTML = `<h3><span class="hid"></span><span class="ttl"></span></h3><span class="badge ${k}"><span aria-hidden="true">${ICON[h.veredicto] || ""}</span><span class="bt"></span></span><p class="rule"></p><div class="fcont"></div><p class="read"></p>`;
      c.querySelector(".hid").textContent = id; c.querySelector(".ttl").textContent = h.titulo; c.querySelector(".bt").textContent = ET[h.veredicto] || h.veredicto;
      c.querySelector(".rule").textContent = "Regla: " + h.regla; c.querySelector(".read").textContent = h.lectura;
      const P = puntosHip(id, h);
      if (P.length) { const cap = document.createElement("p"); cap.className = "rule"; cap.textContent = "Diferencia en pp con IC95 % (hueco: grupo pequeño)"; c.querySelector(".fcont").appendChild(cap); forest(c.querySelector(".fcont"), P, h); }
      const b = document.createElement("button"); b.type = "button"; b.className = "btn"; b.textContent = "Verlo en los gráficos";
      b.addEventListener("click", () => verHip(id)); c.appendChild(b);
      wrapEl.appendChild(c);
    });
  }
  function verHip(id) {
    const v = HVIEW[id]; if (!v) return;
    S.modo = v.modo; S.dim = v.dim; S.A = v.A; S.B = v.B; S.diff = false;
    if (v.d1) { S.d1 = v.d1; S.d2 = v.d2; }
    $("selModo").value = S.modo; $("selDim").value = S.dim; $("chkRef").checked = false; $("refWrap").hidden = true;
    $("selD1").value = S.d1; $("selD2").value = S.d2;
    syncGrupos(); renderAll();
    $("brecha").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }

  function modoInfo() {
    const n = D.meta.n_modo[S.modo];
    $("modoInfo").textContent = `Base: ${fN(n)} personas que no usaron ${S.modo} en la última semana y contestaron sus barreras. Se muestran en total ${fN(D.meta.personas)} personas encuestadas.`;
  }
  function renderAll() { modoInfo(); heatmap(); brecha(); cruces(); afirmaciones(); comentarios(); }

  function init() {
    addHatch();
    const dims = Object.keys(D.meta.dims);
    S.modo = D.meta.modos[1];
    fillSelect($("selModo"), D.meta.modos.map((m) => ({ v: m, t: m })), S.modo);
    const dopt = dims.map((d) => ({ v: d, t: dimLabel(d) }));
    fillSelect($("selDim"), dopt, S.dim); fillSelect($("selD1"), dopt, S.d1); fillSelect($("selD2"), dopt, S.d2);
    S.A = "mujer"; S.B = "hombre"; syncGrupos();
    $("selModo").addEventListener("change", (e) => { S.modo = e.target.value; renderAll(); });
    document.querySelectorAll('input[name="medida"]').forEach((r) => r.addEventListener("change", (e) => { S.medida = e.target.value; renderAll(); }));
    $("selDim").addEventListener("change", (e) => { S.dim = e.target.value; S.A = S.B = S.ref = null; syncGrupos(); renderAll(); });
    $("chkRef").addEventListener("change", (e) => { S.diff = e.target.checked; $("refWrap").hidden = !S.diff; heatmap(); });
    $("selRef").addEventListener("change", (e) => { S.ref = e.target.value; heatmap(); });
    $("selA").addEventListener("change", (e) => { S.A = e.target.value; if (S.B === S.A) S.B = gruposValidos(S.dim).find((g) => g !== S.A); fillSelect($("selB"), gruposValidos(S.dim).map((g) => ({ v: g, t: grpLabel(S.dim, g) })), S.B); brecha(); afirmaciones(); });
    $("selB").addEventListener("change", (e) => { S.B = e.target.value; if (S.A === S.B) S.A = gruposValidos(S.dim).find((g) => g !== S.B); fillSelect($("selA"), gruposValidos(S.dim).map((g) => ({ v: g, t: grpLabel(S.dim, g) })), S.A); brecha(); afirmaciones(); });
    $("btnSwap").addEventListener("click", () => { [S.A, S.B] = [S.B, S.A]; $("selA").value = S.A; $("selB").value = S.B; brecha(); afirmaciones(); });
    $("selD1").addEventListener("change", (e) => { S.d1 = e.target.value; if (S.d2 === S.d1) { S.d2 = dims.find((d) => d !== S.d1); $("selD2").value = S.d2; } cruces(); });
    $("selD2").addEventListener("change", (e) => { S.d2 = e.target.value; if (S.d1 === S.d2) { S.d1 = dims.find((d) => d !== S.d2); $("selD1").value = S.d1; } cruces(); });
    const bt = $("btnTema");
    bt.addEventListener("click", () => {
      const dark = (document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) !== "dark";
      document.documentElement.dataset.theme = dark ? "dark" : "light"; bt.setAttribute("aria-pressed", dark); bt.textContent = dark ? "Tema claro" : "Tema oscuro";
    });
    if (matchMedia("(prefers-color-scheme: dark)").matches) { bt.setAttribute("aria-pressed", "true"); bt.textContent = "Tema claro"; }

    const h4 = D.hip.H4.datos.coche.base;
    $("heroNum").textContent = sgn(h4.diff, f1);
    $("heroText").textContent = `más barreras de coste en coche perciben los hogares con menos de 1.700 € al mes que los de más de 4.000 € (IC95 % ${f1.format(h4.lo)} a ${f1.format(h4.hi)}; ${fN(h4.na)} y ${fN(h4.nb)} personas).`;
    tarjetas(); renderAll();
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideTip(); });
  }

  cargar().then(init).catch((e) => {
    const m = document.createElement("p"); m.className = "wrap"; m.style.cssText = "padding:24px"; m.textContent = "No se pudieron cargar los datos.";
    document.getElementById("contenido").prepend(m); console.error(e);
  });
})();
