// 線條藍鵲：銅版雕刻風。全部是線（排線、羽枝），疏密就是明暗；只有嘴和腳是紅色。
// 座標以一張參考照片（1600×1066）量出比例為底；輪廓由人定，排線由數學算：
//   等距線（輪廓往內一圈圈）、緯線（繞著身體的弧）、羽枝（沿羽軸斜出、略彎）。
const fs = require('fs'), path = require('path')
const OUT = path.join(__dirname, '..', 'out')
const W = 1600, H = 1066

// ── 小工具 ──
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const lerp = (a, b, t) => a + (b - a) * t
function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0, s / 4294967296) }
function vdc(i) { let r = 0, f = 0.5; i = i + 1; while (i) { if (i & 1) r += f; i >>= 1; f /= 2 } return r }
function noise2(seed) {
  const h = (i, j) => { let n = (i * 374761393 + j * 668265263 + seed * 982451653) | 0; n = (n ^ (n >>> 13)) * 1274126177 | 0; return ((n ^ (n >>> 16)) >>> 0) / 4294967296 }
  return (x, y) => { const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy); return lerp(lerp(h(i, j), h(i + 1, j), sx), lerp(h(i, j + 1), h(i + 1, j + 1), sx), sy) }
}
const nz = noise2(7)
const num = v => { let s = (Math.round(v * 10) / 10).toString(); if (s === '-0') s = '0'; return s.replace(/^(-?)0\./, '$1.') }
function nums(arr) { let o = '', prev = ''; for (const v of arr) { const s = num(v); o += !prev ? s : (s[0] === '-' || (s[0] === '.' && prev.includes('.'))) ? s : ' ' + s; prev = s } return o }

function crSample(P, closed, seg = 10) {
  const n = P.length, out = [], get = i => closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))]
  const last = closed ? n : n - 1
  for (let i = 0; i < last; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2)
    for (let k = 0; k < seg; k++) {
      const t = k / seg, t2 = t * t, t3 = t2 * t
      out.push([0, 1].map(c => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)))
    }
  }
  if (!closed) out.push(P[n - 1].slice())
  return out
}
function crPath(P, closed) {
  const n = P.length, get = i => closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))]
  let d = 'M' + nums(P[0]); const last = closed ? n : n - 1
  for (let i = 0; i < last; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2)
    d += 'C' + nums([p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]])
  }
  return d + (closed ? 'Z' : '')
}
function inside(poly, x, y) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c } return c }
function segDist(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy; const t = l ? clamp(((px - ax) * dx + (py - ay) * dy) / l) : 0; const qx = ax + t * dx - px, qy = ay + t * dy - py; return Math.sqrt(qx * qx + qy * qy) }
function sdf(poly) { return (x, y) => { let m = 1e9; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const d = segDist(x, y, poly[j][0], poly[j][1], poly[i][0], poly[i][1]); if (d < m) m = d } return inside(poly, x, y) ? m : -m } }
function bbox(poly, pad = 4) { const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]); return [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad] }

// 等值線（marching squares）：field 在 bbox 上取樣，levels 每一條都接成折線
function contours(field, bb, step, levels) {
  const [x0, y0, x1, y1] = bb, nx = Math.ceil((x1 - x0) / step) + 1, ny = Math.ceil((y1 - y0) / step) + 1
  const V = new Float64Array(nx * ny)
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) V[j * nx + i] = field(x0 + i * step, y0 + j * step)
  const res = []
  levels.forEach((L, li) => {
    const segs = [], ek = (i, j, d) => (j * nx + i) * 2 + d
    const ip = (i, j, d) => { const a = V[j * nx + i], b = d ? V[(j + 1) * nx + i] : V[j * nx + i + 1]; const t = (L - a) / (b - a); return d ? [x0 + i * step, y0 + (j + t) * step] : [x0 + (i + t) * step, y0 + j * step] }
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = V[j * nx + i] > L, b = V[j * nx + i + 1] > L, c = V[(j + 1) * nx + i + 1] > L, d = V[(j + 1) * nx + i] > L
      const idx = (a ? 8 : 0) | (b ? 4 : 0) | (c ? 2 : 0) | (d ? 1 : 0)
      if (idx === 0 || idx === 15) continue
      const T = [i, j, 0], R = [i + 1, j, 1], B = [i, j + 1, 0], Lf = [i, j, 1]
      const pairs = { 1: [[Lf, B]], 14: [[Lf, B]], 2: [[B, R]], 13: [[B, R]], 3: [[Lf, R]], 12: [[Lf, R]], 4: [[T, R]], 11: [[T, R]], 6: [[T, B]], 9: [[T, B]], 7: [[Lf, T]], 8: [[Lf, T]], 5: [[Lf, T], [B, R]], 10: [[T, R], [Lf, B]] }[idx]
      for (const [e1, e2] of pairs) segs.push([ek(...e1), ip(...e1), ek(...e2), ip(...e2)])
    }
    const adj = new Map()
    segs.forEach((s, k) => { for (const key of [s[0], s[2]]) { if (!adj.has(key)) adj.set(key, []); adj.get(key).push(k) } })
    const used = new Uint8Array(segs.length)
    for (let k = 0; k < segs.length; k++) {
      if (used[k]) continue
      used[k] = 1
      const fw = [segs[k][3]], bw = []
      const ext = (key, out) => { for (;;) { const c = (adj.get(key) || []).find(m => !used[m]); if (c === undefined) return; used[c] = 1; const s = segs[c]; if (s[0] === key) { out.push(s[3]); key = s[2] } else { out.push(s[1]); key = s[0] } } }
      ext(segs[k][2], fw); ext(segs[k][0], bw)
      res.push({ li, pts: bw.reverse().concat([segs[k][1]], fw) })
    }
  })
  return res
}

// 道格拉斯-普克簡化
function simplify(pts, tol) {
  if (pts.length < 3) return pts
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1
  const st = [[0, pts.length - 1]]
  while (st.length) {
    const [a, b] = st.pop(); let md = 0, mi = -1
    for (let i = a + 1; i < b; i++) { const d = segDist(pts[i][0], pts[i][1], pts[a][0], pts[a][1], pts[b][0], pts[b][1]); if (d > md) { md = d; mi = i } }
    if (md > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]) }
  }
  return pts.filter((_, i) => keep[i])
}
// 折線 → 相對座標的 path（四捨五入誤差不累積）
function polyD(pts) {
  let px = Math.round(pts[0][0] * 10) / 10, py = Math.round(pts[0][1] * 10) / 10
  let d = 'M' + nums([px, py]), rel = []
  for (let i = 1; i < pts.length; i++) {
    const x = Math.round(pts[i][0] * 10) / 10, y = Math.round(pts[i][1] * 10) / 10
    rel.push(x - px, y - py); px = x; py = y
  }
  return d + 'l' + nums(rel)
}
const plen = pts => { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return l }

// 線的粗細分三級：淺、中、深
const WID = [0.66, 0.96, 1.3]
let INV = false // 夜版：線是光，色調反過來
const LIFT = 0.3 // 夜版的月光：暗的地方也留幾道亮線
const iv = (f, lift = LIFT) => (...a) => INV ? clamp(lift + 1 - f(...a)) : f(...a)
// 整幅縮 0.86、往右下移：鳥的右緣離畫面右邊約 35；上下留白讓 16:9～2:1 的視窗也切不到頭和尾端
const PLACE = { x: 660, y: 48, k: 0.86 }
const VIS_X = (1600 - PLACE.x) / PLACE.k // 畫面右緣在原座標裡的位置，超出去的線不畫
const cls = t => t < 0.5 ? 0 : t < 0.78 ? 1 : 2
// 開場動畫：ANIM 有值時，每條線帶 --d（長度）與 --t（開始時間）；同一段裡再依位置分 NB 批，像好幾支筆依序畫
let ANIM = null, BK = null, STG = { t0: 0, span: 0 }
const NB = 5
const stage = (t0, span = 0, bk = null) => { STG = { t0, span }; BK = bk }
const animAttr = (len, t) => ANIM ? ` style="--d:${Math.ceil(len * 1.04 + 1)};--t:${t.toFixed(2)}s"` : ''
function Ink() { return { d: {}, L: {}, add(c, s, p, len = 0) { const b = ANIM && BK && p ? clamp(Math.floor(BK(p[0], p[1]) * NB), 0, NB - 1) : 0; const k = c + '|' + b; this.d[k] = (this.d[k] || '') + s; this.L[k] = Math.max(this.L[k] || 0, len) } } }

// 等值線排線：每條線有自己的門檻（rank），色調 tone 超過門檻的地方才畫；越暗線越密、越粗
function mkOcc(polys) {
  const P = polys.map(pts => ({ pts, bb: bbox(pts, 0) }))
  return (x, y) => P.some(({ pts, bb }) => x > bb[0] && x < bb[2] && y > bb[1] && y < bb[3] && inside(pts, x, y))
}
function hatch(ink, lines, tone, o = {}) {
  const jit = o.jit ?? 0.08, minLen = o.minLen ?? 2.5, tol = o.tol ?? 0.3, rk = o.rank || (li => 0.04 + 0.92 * vdc(li))
  for (const { li, pts } of lines) {
    const r = rk(li)
    let run = [], rc = -1
    const flush = () => { if (run.length > 1 && plen(run) >= minLen) { const sp = simplify(run, tol); ink.add(rc, polyD(sp), sp[0], plen(sp)) } run = [] }
    const hid = o.occ ? pts.map(p => o.occ(p[0], p[1])) : null
    for (let k = 0; k < pts.length; k++) {
      const p = pts[k]
      const t = tone(p[0], p[1]), vis = t > r + (nz(p[0] / 9, p[1] / 9) - 0.5) * 2 * jit && !(hid && hid[k] && (k === 0 || hid[k - 1]) && (k === pts.length - 1 || hid[k + 1]))
      const c = o.cls ? o.cls(t) : cls(t)
      if (!vis) { flush(); rc = -1; continue }
      if (c !== rc && run.length) { run.push(p); const keep = run[run.length - 1]; flush(); run = [keep] }
      rc = c; run.push(p)
    }
    flush()
  }
}
const levels = (a, b, s) => { const L = []; for (let v = a; v <= b; v += s) L.push(v); return L }

// 羽毛：羽軸＋兩側羽枝（從羽軸斜向羽尖、略彎）；可以有白色羽端與黑色次端帶
function feather(o) {
  const S0 = crSample(o.shaft, false, 16)
  // 依弧長重新取樣
  const cum = [0]; for (let i = 1; i < S0.length; i++) cum.push(cum[i - 1] + Math.hypot(S0[i][0] - S0[i - 1][0], S0[i][1] - S0[i - 1][1]))
  const Lt = cum[cum.length - 1]
  const at = s => { s = clamp(s, 0, Lt); let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); const p = [lerp(S0[i - 1][0], S0[i][0], t), lerp(S0[i - 1][1], S0[i][1], t)]; const tx = S0[i][0] - S0[i - 1][0], ty = S0[i][1] - S0[i - 1][1], tl = Math.hypot(tx, ty) || 1; return { p, T: [tx / tl, ty / tl], N: [-ty / tl, tx / tl] } }
  const prof = (K, t) => { if (t <= K[0][0]) return K[0][1]; for (let i = 1; i < K.length; i++) if (t <= K[i][0]) return lerp(K[i - 1][1], K[i][1], sstep(K[i - 1][0], K[i][0], t)); return K[K.length - 1][1] }
  const tipLen = o.tipLen ?? 0.12, round = t => t > 1 - tipLen ? Math.sqrt(clamp(1 - ((t - (1 - tipLen)) / tipLen) ** 2)) : 1
  const wl = t => prof(o.wl, t) * round(t) * (o.tipBias ? (t > 1 - tipLen ? lerp(1, o.tipBias, (t - 1 + tipLen) / tipLen) : 1) : 1), wr = t => prof(o.wr, t) * round(t)
  const NS = Math.max(24, Math.round(Lt / 3))
  const left = [], right = []
  for (let k = 0; k <= NS; k++) { const s = Lt * k / NS, { p, N } = at(s), t = s / Lt; left.push([p[0] + N[0] * wl(t), p[1] + N[1] * wl(t)]); right.push([p[0] - N[0] * wr(t), p[1] - N[1] * wr(t)]) }
  let tipD = null
  if (o.tipT && !o.noBarbs) {
    const k0 = Math.ceil((o.tipT - 0.006) * NS), mid = at(Lt * (o.tipT + 0.013)).p
    tipD = polyD(left.slice(k0).concat(right.slice(k0).reverse(), [mid, left[k0]])) + 'z'
  }
  const poly = left.concat(right.reverse())
  if (o.noBarbs) return { poly }
  const ink = o.ink, gap = o.gap ?? 1.1, sp = o.sp ?? 2.4
  const passes = [{ ang: o.ang ?? 32, sp, tone: o.tone }].concat(o.cross ? [{ ang: o.cross.ang, sp: o.cross.sp ?? sp, tone: o.cross.tone, off: 0.5 }] : [])
  const quad = (P0, P1, P2, u0) => { // 取二次曲線 [u0,1] 那一段
    const a = [lerp(P0[0], P1[0], u0), lerp(P0[1], P1[1], u0)], b = [lerp(P1[0], P2[0], u0), lerp(P1[1], P2[1], u0)]
    const s0 = [lerp(a[0], b[0], u0), lerp(a[1], b[1], u0)]
    return [s0, b, P2]
  }
  passes.forEach((ps, pi) => {
    const a = ps.ang * Math.PI / 180, a0 = (ps.ang + 16) * Math.PI / 180
    for (const side of [1, -1]) {
      let idx = 0
      for (let s = (ps.off || 0) * ps.sp + 1; s < Lt - 1; s += ps.sp, idx++) {
        const t = s / Lt, { p, T, N } = at(s), wf = side > 0 ? wl : wr
        let len = 0, te = t
        for (let it = 0; it < 3; it++) { const reach = wf(te) - gap; if (reach < 1) { len = 0; break } len = reach / Math.sin(a); te = clamp(t + len * Math.cos(a) / Lt) }
        if (len < 1.5) continue
        const d = [T[0] * Math.cos(a) + side * N[0] * Math.sin(a), T[1] * Math.cos(a) + side * N[1] * Math.sin(a)]
        const d0 = [T[0] * Math.cos(a0) + side * N[0] * Math.sin(a0), T[1] * Math.cos(a0) + side * N[1] * Math.sin(a0)]
        const P0 = [p[0] + side * N[0] * gap, p[1] + side * N[1] * gap], P2 = [P0[0] + d[0] * len, P0[1] + d[1] * len], P1 = [P0[0] + d0[0] * len * 0.5, P0[1] + d0[1] * len * 0.5]
        const mid = [(P0[0] + P2[0]) / 2, (P0[1] + P2[1]) / 2]
        if (o.occ && o.occ(...P0) && o.occ(...mid) && o.occ(...P2)) continue
        if (INV && pi > 0) continue
        const tn0 = ps.tone(t, side, mid[0], mid[1]), tn = INV ? clamp(LIFT + 1 - tn0) : tn0, r = 0.04 + 0.92 * vdc(idx + pi * 7)
        if (tn <= r && !(INV && o.tipT && t > o.tipT)) continue
        const q = clamp(((INV && o.tipT && t > o.tipT ? tn0 : tn) - r) / 0.3 + 0.35, 0.35, 1) // 不夠暗的羽枝只畫靠外緣那段：羽毛的邊緣比較暗
        const [A, B, C] = q >= 1 ? [P0, P1, P2] : quad(P0, P1, P2, 1 - q)
        const str = 'M' + nums(A) + 'q' + nums([B[0] - A[0], B[1] - A[1], C[0] - A[0], C[1] - A[1]]), bl = Math.hypot(C[0] - A[0], C[1] - A[1]) * 1.15
        if (INV && o.tipT && t > o.tipT) { if (tn0 > r) o.tipInk.add(cls(tn0), str, A, bl) } else ink.add(cls(tn), str, A, bl)
      }
    }
  })
  return { poly, d: polyD(simplify(poly.concat([poly[0]]), 0.25)) + 'z', at, Lt, tipD }
}

// ═════════ 形狀（照片座標） ═════════
const HEAD = [[797, 151], [783, 148], [769, 146], [771, 136], [782, 125], [799, 115], [820, 109], [845, 107], [870, 111], [893, 123], [914, 140], [932, 160], [951, 180],
  [938, 186], [922, 189], [906, 193], [890, 198], [874, 204], [860, 210], [848, 217], [838, 224], [833, 228],
  [823, 216], [813, 205], [805, 190], [799, 176], [797, 170]]
const BILL = [[797, 151], [783, 148], [768, 148], [752, 157], [738, 168], [726, 180], [718, 190], [721, 193], [735, 187], [752, 181], [770, 176], [786, 172], [797, 170]]
const GAPE = [[795, 163], [775, 169], [752, 176], [733, 184], [721, 191]]
const EYE = [823.5, 129], EYER = 8.2
const BODY = [[840, 205], [829, 226], [821, 252], [815, 282], [810, 310], [808, 332], [812, 362], [820, 392], [836, 420], [872, 428], [898, 412], [912, 420], [927, 422], [941, 420], [955, 414], [976, 418], [1005, 404], [1027, 388], [1046, 358], [1052, 322], [1050, 290], [1046, 260], [1039, 236], [1024, 214], [1004, 197], [979, 185], [950, 178], [905, 178], [868, 188]]
const BRANCH_TOP = [[669, 514], [676, 502], [720, 495], [771, 489], [850, 478], [920, 467], [988, 457], [1090, 438], [1192, 418], [1294, 392], [1370, 355], [1409, 306], [1440, 283], [1472, 267], [1510, 258], [1549, 259], [1600, 276], [1630, 290]]
const BRANCH_BOT = [[1630, 760], [1600, 737], [1562, 712], [1523, 650], [1472, 612], [1396, 622], [1294, 648], [1217, 667], [1141, 682], [1060, 712], [962, 750], [835, 775], [746, 788], [680, 790], [637, 788]]
const BRANCH_END = [[652, 770], [644, 752], [668, 734], [652, 714], [690, 692], [640, 668], [612, 644], [599, 612], [596, 586], [628, 576], [646, 568], [669, 548], [660, 528]]
const BRANCH = BRANCH_TOP.concat(BRANCH_BOT, BRANCH_END)
const KNOTS = [[768, 655, 13, 0.11], [1018, 610, 16, 0.13], [700, 560, 10, -0.08]]
const TWIG = [[1100, 676], [1150, 700], [1200, 720], [1258, 737], [1196, 730], [1150, 718], [1104, 692]]

// 尾羽：中央兩根長羽（羽軸、左右羽片寬度）
const TAIL_L = { shaft: [[908, 398], [898, 500], [886, 580], [874, 680], [865, 780], [860, 880], [857, 960], [855, 1012]],
  wl: [[0, 26], [0.12, 36], [0.3, 38], [0.6, 33], [0.82, 30], [1, 20]], wr: [[0, 14], [0.12, 17], [0.3, 23], [0.6, 25], [0.82, 23], [1, 16]] }
const TAIL_R = { shaft: [[935, 398], [933, 500], [929, 580], [923, 680], [916, 780], [910, 880], [905, 960], [902, 1020]],
  wl: [[0, 14], [0.12, 18], [0.3, 22], [0.6, 26], [0.82, 25], [1, 17]], wr: [[0, 24], [0.12, 35], [0.3, 35], [0.6, 32], [0.82, 28], [1, 19]] }
// 兩側的漸短尾羽：白端＋黑色次端帶，沿著尾巴邊緣排成一格一格
const OUTER_L = [[853, 474], [850, 500], [848, 527], [846, 554]].map(([x, y]) => ({ shaft: [[896, 402], [x + 8, y - 34], [x, y]] }))
const OUTER_R = [[972, 480], [973, 506], [972, 532], [970, 558]].map(([x, y]) => ({ shaft: [[930, 402], [x - 6, y - 34], [x, y]] }))
// 翅膀：左右各一束長羽（飛羽），上面疊幾片白端的三級飛羽；中間背上兩片小羽、尾上覆羽
// 摺起來的翅膀：一整塊，排線像飛羽一樣收向翅尖
const WINGL = [[835, 248], [824, 268], [816, 292], [810, 318], [808, 340], [812, 366], [821, 393], [836, 419], [852, 439], [868, 453], [879, 441], [888, 416], [895, 386], [898, 352], [897, 318], [890, 290], [876, 268], [856, 254]]
const WINGR = [[1028, 238], [1044, 258], [1050, 288], [1052, 322], [1047, 356], [1028, 387], [1006, 404], [991, 417], [982, 437], [971, 430], [960, 406], [951, 372], [949, 337], [953, 302], [963, 274], [980, 254], [1003, 242]]
const TIPL = [868, 453], TIPR = [982, 437]
// 羽毛的走向（往後＋偏朝下，不是直直朝下）：照片裡羽軸往身體中線、往尾巴斜著收，
// 和垂直線夾約 25°～30°，外緣的飛羽微微向外拱。[翅膀中心, 夾角（度）]
const WDIR = { L: { c: [852, 350], a: 26 }, R: { c: [1000, 330], a: 28 } }
// 外側飛羽的羽緣（斜著往內下收）與兩翅大三級飛羽的白色羽軸
const EDGES_L = [[[811, 330], [833, 388], [858, 444]], [[817, 306], [838, 362], [851, 398]]]
const EDGES_R = [[[1046, 318], [1022, 368], [992, 414]], [[1040, 346], [1016, 384], [990, 420]]]
const SHAFT_L = [[843, 283], [862, 322], [884, 363]], SHAFT_R = [[1005, 270], [991, 306], [977, 342]]
// 大三級飛羽的輪廓（一片圓圓的大羽毛，羽端就是最上面那道白月牙）
// 只描從肩上冒出來以外的那幾邊：一道細細的暗縫，把它和底下的羽毛分開
const TERT_L = [[862, 286], [884, 300], [902, 320], [907, 345], [899, 365], [876, 377], [856, 368], [846, 345], [841, 312]]
const TERT_R = [[1022, 276], [1034, 300], [1032, 328], [1018, 350], [996, 362], [974, 360], [963, 338], [964, 300]]
// 白端羽毛的月牙：[中心x, 下緣y, 半寬, 傾斜, 彎度, 右端抬高]；照片裡兩翅的月牙都是右端略低
const CRES = [[875, 372, 23, 0.12, 0.28, 1], [869, 392, 20, 0.19, 0.25, -1], [868, 401, 17, 0.17, 0.3, 1], [866, 408, 12, 0.1, 0.34, 0],
  [971, 268, 11, 0.33, 0.32, -1], [982, 309, 19, 0.15, 0.24, 1.5], [987, 343, 18, 0.1, 0.28, -1.5], [977, 373, 19, 0.1, 0.26, 1], [974, 389, 14, 0.08, 0.34, -1]]
const FOOT_R = [[982, 426], [986, 440], [989, 452], [999, 457], [1005, 466], [997, 464], [990, 460], [980, 461], [973, 467], [975, 458], [984, 452], [981, 440], [977, 428]]
const FOOT_L = [[847, 430], [850, 444], [852, 458], [846, 470], [842, 468], [847, 456], [845, 444], [843, 431]]

// ═════════ 組合 ═════════
function build(theme, opt = {}) {
  const dark = theme === 'dark'
  INV = dark; ANIM = opt.anim ? {} : null; stage(0)
  const C = dark ? { bg: '#10131d', bg2: '#080a11', ink: '#d5daee', red: '#e2585d' } : { bg: '#f3eee2', bg2: '#e2d9c5', ink: '#1b2a5a', red: '#c3353b' }
  C.paper = dark ? C.ink : C.bg; C.line = dark ? C.bg : C.ink // 「白」與「黑」的刻痕
  C.head = dark ? C.ink : '#121212'; C.wood = dark ? '#aeb4c8' : '#5b4a3b'
  let defs = '', body = ''
  let clipN = 0
  const group = (ink, color, clip, extra = '') => {
    let g = ''
    for (const k of Object.keys(ink.d).sort()) { const [c, b] = k.split('|').map(Number); g += `<path d="${ink.d[k]}" stroke-width="${WID[c]}"${animAttr(ink.L[k], STG.t0 + STG.span * b / NB)}/>` }
    return g ? `<g stroke="${color}"${clip ? ` clip-path="url(#${clip})"` : ''}${extra}>${g}</g>` : ''
  }
  const regLen = {}
  const region = (poly, closedD, clip = true, len) => { const id = 'r' + clipN++; regLen[id] = len ?? (poly ? plen(crSample(poly.concat([poly[0]]), false, 4)) : 0); defs += `<path id="${id}" d="${closedD || crPath(poly, true)}"/>` + (clip ? `<clipPath id="c${id}"><use href="#${id}"/></clipPath>` : ''); return id }
  const sizes = {}, tot = () => body.length + defs.length, mark = (name, from) => { sizes[name] = (sizes[name] || 0) + tot() - from }
  const fillUse = (id, extra = '') => `<use href="#${id}" fill="url(#paperL)" stroke="none"${extra}/>`
  const outlineUse = (id, w = 0.9, color = C.ink, extra = '', dt = 0) => `<use href="#${id}" stroke="${color}" stroke-width="${w}"${extra}${animAttr(regLen[id], STG.t0 + dt)}/>`
  const lenOf = (P, closed) => plen(crSample(closed ? P.concat([P[0]]) : P, false, 8))
  const fadeIn = (t, inner) => ANIM ? `<g class="f" style="--t:${t.toFixed(2)}s">${inner}</g>` : inner

  const lam = (x, y, cx, cy, rx, ry) => { const u = (x - cx) / rx, w = (y - cy) / ry, z = Math.sqrt(clamp(1 - u * u - w * w)); const L = [-0.45, -0.55, 0.7], l = Math.hypot(...L); return clamp((u * L[0] + w * L[1] + z * L[2]) / l) }
  const FE = []
  const tailTone = (tw, tb, tside) => (t, side, x, y) => {
    if (t > tw) return 0.2 + 0.2 * sstep(tw, tw + 0.02, t) * (1 - sstep(tw + 0.03, tw + 0.08, t))
    if (t > tb) return 1
    return 0.42 + 0.3 * sstep(tb - 0.3, tb, t) + 0.3 * (1 - sstep(0, 0.07, t)) + (side === tside ? 0.12 : 0) + (nz(x / 20, y / 30) - 0.5) * 0.15
  }
  for (const sh of OUTER_L.concat(OUTER_R)) FE.push({ spec: { shaft: sh.shaft, wl: [[0, 6], [0.5, 9], [1, 9.5]], wr: [[0, 6], [0.5, 9], [1, 9.5]] }, o: {
    tipLen: 0.14, sp: 2.2, ang: 34, gap: 0.8,
    tone: (t, side, x, y) => t > 0.9 ? 0.1 : t > 0.78 ? 1 : 0.55, tipT: 0.9,
    cross: { ang: 62, tone: (t) => t > 0.78 && t <= 0.9 ? 1 : 0 } }, part: 'tail', outer: true })
  FE.push({ spec: TAIL_L, o: { tipLen: 0.08, ang: 30, sp: 2.5, tipT: 0.83, tone: tailTone(0.83, 0.75, 1), cross: { ang: 58, sp: 2.5, tone: (t) => t > 0.75 && t <= 0.83 ? 1 : t < 0.05 ? 0.6 : 0 } }, part: 'tail' })
  FE.push({ spec: TAIL_R, o: { tipLen: 0.08, ang: 30, sp: 2.5, tipT: 0.84, tone: tailTone(0.84, 0.76, -1), cross: { ang: 58, sp: 2.5, tone: (t) => t > 0.76 && t <= 0.84 ? 1 : t < 0.05 ? 0.6 : 0 } }, part: 'tail' })
  FE.forEach(f => { f.poly = feather({ ...f.spec, ...f.o, noBarbs: true }).poly })
  const headPoly = crSample(HEAD, true, 6), billPoly = crSample(BILL, true, 6), bodyPoly = crSample(BODY, true, 6)
  const wingLPoly = crSample(WINGL, true, 6), wingRPoly = crSample(WINGR, true, 6)
  const allF = FE.map(f => f.poly)

  // ── 樹枝：淡淡的、只是舞台。沿著樹幹走的長木紋，下緣較暗；左右兩端都淡出 ──
  {
    const b0 = tot()
    stage(4.2, 2.4, (x, y) => Math.abs(x - 905) / 260)
    const sTop = crSample(BRANCH_TOP, false, 8), sBot = crSample(BRANCH_BOT.slice().reverse(), false, 8)
    const yAt = (S, x) => { for (let i = 1; i < S.length; i++) if (S[i][0] >= x) { const t = (x - S[i - 1][0]) / (S[i][0] - S[i - 1][0] || 1); return lerp(S[i - 1][1], S[i][1], t) } return S[S.length - 1][1] }
    const v = (x, y) => { const xc = clamp(x, 660, 1630), a = yAt(sTop, xc), b = yAt(sBot, xc); return (y - a) / (b - a) + (nz(x / 140, y / 40) - 0.5) * 0.06 + Math.sin(x / 61 + y / 90) * 0.008 + KNOTS.reduce((acc, [kx, ky, r, amp]) => acc + amp * Math.exp(-(((x - kx) / (r * 1.7)) ** 2 + ((y - ky) / r) ** 2) / 2), 0) }
    const fade = x => (1 - 0.9 * sstep(1180, 1560, x)) * (0.55 + 0.45 * sstep(600, 760, x))
    const tone = (x, y) => { const vv = v(x, y); return (iv(() => 0.22 + 0.62 * sstep(0.25, 0.95, vv) + 0.3 * sstep(0.52, 0.58, vv) * (1 - sstep(0.6, 0.7, vv)) - 0.08 * (1 - sstep(0, 0.15, vv)) + (nz(x / 70, y / 18) - 0.5) * 0.3)()) * fade(x) }
    const id = region(BRANCH)
    const ink = Ink()
    const bOcc0 = mkOcc([bodyPoly, headPoly, wingLPoly, wingRPoly, ...allF]), bOcc = (x, y) => x > VIS_X + 4 || bOcc0(x, y)
    hatch(ink, contours(v, bbox(BRANCH), 2.2, levels(0.006, 1.2, 1 / 78)), tone, { occ: bOcc, jit: 0.04, minLen: 8, tol: 0.45, cls: t => t < 0.45 ? 0 : 1 })
    hatch(ink, contours((x, y) => x * 0.35 + y, bbox(BRANCH), 2.2, levels(600, 1400, 3.4)), (x, y) => (tone(x, y) - 0.62) / 0.38, { occ: bOcc, jit: 0.1, minLen: 4, tol: 0.5, cls: () => 0, rank: li => 0.05 + 0.9 * vdc(li + 21) })
    // 幾道沿著木紋的長裂縫
    const R = rng(11), cr = Ink()
    for (let i = 0; i < 16; i++) {
      const x = 690 + R() * 620, a = yAt(sTop, x), b = yAt(sBot, x), y = lerp(a, b, 0.12 + R() * 0.75), l = 20 + R() * 50
      const pts = []; for (let k = 0; k <= 8; k++) { const xx = x + l * k / 8; pts.push([xx, y + (yAt(sTop, xx) - a) * (1 - (y - a) / (b - a)) + (yAt(sBot, xx) - b) * ((y - a) / (b - a)) + Math.sin(k * 1.7 + i) * 1.2]) }
      const sp = simplify(pts, 0.4); cr.add(fade(x) > 0.6 ? 1 : 0, polyD(sp), sp[0], plen(sp))
    }
    let holes = ''
    for (const [x, y, rx] of [[1046, 560, 2.8], [1078, 548, 2.2], [990, 575, 2.4], [810, 590, 2.2], [1018, 610, 3.4], [768, 655, 2.8]]) holes += `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${rx * 0.75}"/>`
    // 樹皮上的地衣：右上角點點
    let dots = ''
    const RD = rng(5)
    for (let i = 0; i < 300; i++) { const x = 1405 + RD() * 200, y = 250 + RD() * 95; const a = yAt(sTop, x); if (y < a + 1 || y > a + 14 + 40 * sstep(1420, 1520, x) * RD()) continue; dots += `M${nums([x, y])}h0` }
    const twigId = region(TWIG)
    const tw = Ink()
    hatch(tw, contours((x, y) => y - 0.23 * x, bbox(TWIG), 1.5, levels(-5, 500, 2.6)), (x, y) => 0.35, {})
    body += fillUse(id) + group(ink, C.wood, 'c' + id) + group(cr, C.wood, 'c' + id) + fadeIn(5.6, `<g fill="${C.wood}" stroke="none" opacity=".8">${holes}</g>`) +
      outlineUse(id, 1, 'url(#fade)', '', 0.2)
    mark('branch', b0)
  }

  // ── 腳（紅）：在尾羽和身體後面先畫 ──
  stage(6.4, 0.3)
  for (const F of [FOOT_R, FOOT_L]) {
    const id = region(F), ink = Ink()
    hatch(ink, contours((x, y) => y, bbox(F), 1, levels(380, 480, 2.2)), iv(() => 0.6), {})
    body += fillUse(id) + group(ink, C.red, 'c' + id) + outlineUse(id, 0.9, C.red)
  }

  // ── 尾羽、翅膀：照順序畫，每片只畫沒被後面蓋住的羽枝 ──
  FE.forEach((f, i) => {
    const b0 = tot(), ink = Ink(), tipInk = Ink()
    if (f.outer) stage(3.0 + 0.07 * i, 0.6, (x, y) => (y - 400) / 170); else stage(3.1, 3.2, (x, y) => (y - 400) / 620)
    const r = feather({ ...f.spec, ...f.o, ink, tipInk, occ: mkOcc(allF.slice(i + 1).concat([headPoly, bodyPoly, wingLPoly, wingRPoly])) })
    const id = region(null, r.d, false, plen(f.poly) + 2)
    // 夜版的白尾端：整塊補亮，上面用深色線畫羽枝（就像日版的紙白配墨線）
    const tip = INV && r.tipD ? fadeIn(STG.t0 + STG.span * 0.85, `<path d="${r.tipD}" fill="${C.ink}" fill-opacity=".92" stroke="none"/>` + group(tipInk, C.bg)) : ''
    body += fillUse(id) + group(ink, C.ink) + tip + outlineUse(id, f.o.ow ?? 0.85)
    mark(f.part, b0)
  })

  // ── 背（身體）：繞著身體的緯線＋順著羽毛往下的線；左上受光、右下暗 ──
  const bodyTone = iv((x, y) => 0.36 + 0.62 * (1 - lam(x, y, 925, 290, 140, 165)) + (nz(x / 14, y / 14) - 0.5) * 0.14)
  {
    const hs = sdf(headPoly), wOcc = mkOcc([wingLPoly, wingRPoly])
    const b0 = tot(), id = region(BODY), ink = Ink(), occ = (x, y) => wOcc(x, y) || hs(x, y) > 3 + nz(x / 4, y / 3) * 9
    stage(1.3, 2.0, (x, y) => (y - 185) / 250)
    const bsd = sdf(bodyPoly)
    hatch(ink, contours(bsd, bbox(bodyPoly), 1.4, levels(1.2, 30, 2.6)), (x, y) => (bodyTone(x, y) + 0.08) * (1 - sstep(8, 28, bsd(x, y) + (nz(x / 6, y / 6) - 0.5) * 10)), { occ })
    hatch(ink, contours((x, y) => y + 0.0034 * (x - 926) ** 2 + (nz(x / 7, y / 5) - 0.5) * 1.3, bbox(BODY), 1.5, levels(150, 520, 2.6)), (x, y) => (bodyTone(x, y) - 0.06) * sstep(2, 14, bsd(x, y)), { occ, jit: 0.2 })
    hatch(ink, contours((x, y) => x * 0.5 - y * 0.85, bbox(BODY), 1.5, levels(-100, 600, 2.9)), (x, y) => (bodyTone(x, y) - 0.6) / 0.4, { occ, rank: li => 0.06 + 0.9 * vdc(li + 3) })
    body += fillUse(id) + group(ink, C.ink, 'c' + id) + outlineUse(id, 0.8)
    // 尾上覆羽下緣的陰影
    body += `<path d="M902 414c7 6 15 8 24 8" stroke="${C.ink}" stroke-width="1.1" opacity=".7"${animAttr(28, 3.2)}/>`
    mark('body', b0)
  }

  // ── 翅膀：排線順著羽毛往後（往身體中線）又偏下斜斜收去，外緣微微向外拱；暗處再加一層橫過羽毛的弧線 ──
  {
    const b0 = tot()
    for (const [P, poly, tip, side, W, TERT, SH] of [[WINGL, wingLPoly, TIPL, 1, WDIR.L, TERT_L, SHAFT_L], [WINGR, wingRPoly, TIPR, -1, WDIR.R, TERT_R, SHAFT_R]]) {
      stage(side > 0 ? 2.0 : 2.2, 2.2, (x, y) => (y - 240) / 215)
      const id = region(P), ink = Ink(), occ = mkOcc([headPoly])
      const dist = (x, y) => Math.hypot(x - tip[0], y - tip[1])
      // 羽毛的方向 d（往下、往內），與它垂直的 n；沿 d 的距離 u、沿 n 的距離 v
      const a = W.a * Math.PI / 180, d = [side * Math.sin(a), Math.cos(a)], n = [Math.cos(a), -side * Math.sin(a)]
      const u = (x, y) => (x - W.c[0]) * d[0] + (y - W.c[1]) * d[1], v = (x, y) => (x - W.c[0]) * n[0] + (y - W.c[1]) * n[1]
      // 等值線 v + k·u² 就是一條條往內下斜的羽線，兩端往外收，所以整束向外拱
      const flow = (x, y) => v(x, y) - side * 0.0011 * u(x, y) ** 2 + (nz(x / 30, y / 30) - 0.5) * 1.2
      const across = (x, y) => u(x, y) + 0.0042 * v(x, y) ** 2
      const base = iv((x, y) => 0.42 + 0.55 * (1 - lam(x, y, 925, 300, 150, 170)) + (side < 0 ? 0.06 : 0) + (nz(x / 30, y / 6) - 0.5) * 0.18)
      // 大三級飛羽比旁邊暗一點，白色羽軸和羽端的月牙才浮得出來
      const tsd = sdf(crSample(TERT, true, 6))
      const tone = (x, y) => base(x, y) - 0.55 * (1 - sstep(8, 80, dist(x, y))) - 0.25 * (1 - sstep(250, 270, y)) - 0.24 * sstep(0, 7, tsd(x, y))
      hatch(ink, contours(flow, bbox(poly), 1.2, levels(-160, 160, 2.5)), tone, { occ, tol: 0.35 })
      hatch(ink, contours(across, bbox(poly), 1.5, levels(-160, 200, 3.4)), (x, y) => (tone(x, y) - 0.66) / 0.34, { occ, rank: li => 0.05 + 0.9 * vdc(li + 11) })
      body += fillUse(id) + group(ink, C.ink, 'c' + id)
      // 外側飛羽的羽緣：一道紙色的光，旁邊一條細墨線
      for (const e of side > 0 ? EDGES_L : EDGES_R) { const dd = crPath(e, false), at = animAttr(lenOf(e), STG.t0 + 1.6); body += `<path d="${dd}" stroke="${C.paper}" stroke-width="2"${at}/><path d="${dd}" stroke="${C.line}" stroke-width=".7" transform="translate(${side * 1.4} 0)"${at}/>` }
      // 大三級飛羽：圓圓的一片，外緣一道刻痕；羽軸一道白光
      const tl = lenOf(TERT), tt = STG.t0 + 1.2
      body += `<path d="${crPath(TERT, false)}" stroke="${C.line}" stroke-width="1.5"${animAttr(tl, tt)}/>`
      body += `<path d="${crPath(SH, false)}" stroke="${C.paper}" stroke-width="1.5"${animAttr(lenOf(SH), 3.6)}/>`
      // 外框只描外側（和身體相接的上緣不描）
      const outer = side > 0 ? P.slice(1, 10) : P.slice(0, 9)
      body += `<path d="${crPath(outer, false)}" stroke="${C.ink}" stroke-width=".9"${animAttr(lenOf(outer), STG.t0 - 0.3)}/>`
    }
    // 白色月牙：上面一道深色次端帶、中間一彎紙色、下緣一條細線，再往上描兩側的羽緣
    let band = '', white = '', edge = '', sides = ''
    for (const [x, y, w, tilt = 0, cv = 0.3, lift = 0] of CRES) {
      const d = w * cv, c = Math.cos(tilt), sn = Math.sin(tilt), R = (px, py) => [x + (px - x) * c - (py - y) * sn, y + (px - x) * sn + (py - y) * c]
      const u = (dy) => { const A = R(x - w, y - d + dy + lift), B = R(x, y + d + dy), E = R(x + w, y - d + dy - lift); return `M${nums(A)}q${nums([B[0] - A[0], B[1] - A[1], E[0] - A[0], E[1] - A[1]])}` }
      band += u(-3); white += u(-0.6); edge += u(1.3)
    }
    body += `<path d="${band}" stroke="${C.line}" stroke-width="2.2"/><path d="${white}" stroke="${C.paper}" stroke-width="2.6"${animAttr(48, 4.3)}/><path d="${edge}" stroke="${C.line}" stroke-width=".8"/>`
    mark('wings', b0)
  }

  // ── 頭（黑）：沿輪廓一圈圈往內＋兩層交叉線；頭頂留一道光澤 ──（開場第一筆：頭的外框）
  const b0 = tot()
  stage(0.6, 1.5, (x, y) => (x - 765) / 185)
  {
    const headS = crSample(HEAD, true, 6), id = region(HEAD), ink = Ink()
    const sheen = (x, y) => 0.32 * Math.exp(-(((x - 838) / 22) ** 2 + ((y - 121) / 9) ** 2) / 2) + 0.18 * Math.exp(-(((x - 900) / 16) ** 2 + ((y - 140) / 22) ** 2) / 2)
    const lower = sdf(crSample(HEAD.slice(12, 23), false, 6).concat([[700, 100], [1000, 100]]))
    const soft = (x, y) => sstep(-2, 9, lower(x, y) + (nz(x / 4, y / 3) - 0.5) * 12)
    const hb = iv((x, y) => 0.78 + 0.2 * (1 - lam(x, y, 855, 150, 85, 70)) - sheen(x, y) * (INV ? 1.8 : 1) + (nz(x / 8, y / 8) - 0.5) * 0.1, 0.45)
    const tone = (x, y) => hb(x, y) * (y > 170 ? soft(x, y) : 1)
    hatch(ink, contours(sdf(headS), bbox(headS), 1.2, levels(1, 24, 2.3)), tone, { tol: 0.25, jit: 0.12 })
    hatch(ink, contours((x, y) => x * 0.42 + y * 0.9 + 0.0022 * (x - 850) ** 2, bbox(headS), 1.5, levels(380, 1000, 2.6)), (x, y) => (tone(x, y) - 0.55) / 0.45, { rank: li => 0.05 + 0.9 * vdc(li + 5) })
    hatch(ink, contours((x, y) => x * 0.95 - y * 0.3, bbox(headS), 1.5, levels(600, 900, 2.8)), (x, y) => (tone(x, y) - 0.78) / 0.22, { rank: li => 0.05 + 0.9 * vdc(li + 9) })
    // 頭的外框只描輪廓那一側；和背相接的下緣讓排線自己收掉，像羽毛
    const rim = HEAD.slice(22).concat(HEAD.slice(0, 13))
    body += group(ink, C.head, 'c' + id) + `<path d="${crPath(rim, false)}" stroke="${C.head}" stroke-width="1.05"${animAttr(lenOf(rim), 0.1)}/>`
    // 眼睛：淡色的虹膜（留白）＋眼圈＋瞳孔＋一點反光
    body += fadeIn(0.7, `<circle cx="${EYE[0]}" cy="${EYE[1]}" r="${EYER + 1.8}" fill="${C.bg}" stroke="none"/><circle cx="${EYE[0]}" cy="${EYE[1]}" r="${EYER}" fill="${dark ? C.ink : 'none'}" fill-opacity=".85" stroke="${C.head}" stroke-width="1.6"/>` +
      `<circle cx="${EYE[0]}" cy="${EYE[1]}" r="${EYER - 2.6}" fill="none" stroke="${C.head}" stroke-width=".5" stroke-dasharray="1.4 1.6"/>` +
      `<circle cx="${EYE[0] + 0.6}" cy="${EYE[1] + 0.3}" r="3.6" fill="${dark ? C.bg : C.head}" stroke="none"/><circle cx="${EYE[0] - 1}" cy="${EYE[1] - 1.4}" r="1.1" fill="${C.paper}" stroke="none"/>`)
  }
  // ── 嘴（紅）：順著嘴的長度排線，下半較深，上緣留一道亮 ──
  {
    stage(6.6, 0.7, (x, y) => (797 - x) / 80)
    const billS = crSample(BILL, true, 6), id = region(BILL), ink = Ink()
    const tone = iv((x, y) => { const top = 148 + (797 - x) * 0.55; return 0.3 + 0.5 * sstep(top - 2, top + 22, y) + 0.15 * sstep(780, 797, x) })
    hatch(ink, contours(sdf(billS), bbox(billS), 0.8, levels(0.6, 14, 1.5)), tone, { tol: 0.2, jit: 0.05 })
    body += fillUse(id) + group(ink, C.red, 'c' + id) + outlineUse(id, 1.05, C.red, '', -0.2) + `<path d="${crPath(GAPE, false)}" stroke="${C.red}" stroke-width="1"${animAttr(lenOf(GAPE), 7.2)}/>`
  }

  mark('head+bill', b0)
  if (theme === 'light') console.log(Object.entries(sizes).map(([k, v]) => k + ' ' + (v / 1000).toFixed(1) + 'k').join(', '))
  const vb = `0 0 ${W} ${H}`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" preserveAspectRatio="xMaxYMid slice">` +
    `<defs><radialGradient id="paper" gradientUnits="userSpaceOnUse" cx="1248" cy="480" r="1300"><stop offset="0" stop-color="${C.bg}"/><stop offset="1" stop-color="${C.bg2}"/></radialGradient><radialGradient id="paperL" href="#paper" cx="${num((1248 - PLACE.x) / PLACE.k)}" cy="${num((480 - PLACE.y) / PLACE.k)}" r="${num(1300 / PLACE.k)}"/>` +
    `<linearGradient id="fade" gradientUnits="userSpaceOnUse" x1="1150" y1="0" x2="1480" y2="0"><stop offset="0" stop-color="${C.wood}"/><stop offset="1" stop-color="${C.wood}" stop-opacity=".08"/></linearGradient>` +
    defs + `</defs>` + (ANIM ? `<style>${ANIM_CSS + TITLE2_CSS}</style>` : '') + `<rect width="${W}" height="${H}" fill="url(#paper)"/>` +
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round" transform="translate(${PLACE.x} ${PLACE.y}) scale(${PLACE.k})">${body}</g>` +
    (ANIM ? TITLE2(C, 7.4, { signature: opt.signature }) : '') + '</svg>'
}

// 線條從頭畫到尾：dash 長度＝這條路徑裡最長的一段，offset 從 --d 退到 0；速度約每秒 170 單位
// 減少動態效果時動畫被拿掉，offset 回到 0，就是畫好的樣子
const ANIM_CSS = 'path[style],use[style]{stroke-dasharray:var(--d) var(--d);animation:dr calc(var(--d)*.006s + .3s) var(--t) cubic-bezier(.35,.05,.3,1) both}' +
  '.w path{animation-duration:calc(var(--d)*.0068s + .06s)}' +
  '.f{animation:fi 1.2s var(--t) both}' +
  '@keyframes dr{0%{stroke-dashoffset:var(--d);stroke-opacity:0}2%{stroke-opacity:1}100%{stroke-dashoffset:0;stroke-opacity:1}}@keyframes fi{from{opacity:0}}'

// 題字：一筆一筆寫。漢字在 100×100 的格子裡（y 向下），'c' 開頭的是彎筆（平滑），其餘是折筆（尖角）
const HANZI = {
  // 筆順線條對齊全字庫正楷體的字形（100 格、y 向下）；'c' 開頭是彎筆
  台: [[[50, 11], [23, 48], [80, 43]], [[62, 29], [79, 50]], [[28, 62], [31, 90]], [[28, 62], [73, 60], [69, 88]], [[33, 86], [68, 84]]],
  灣: [[[18, 16], [26, 25]], [[13, 37], [21, 46]], [[12, 85], [26, 55]],
    [[42, 10], [33, 21], [41, 24]], [[45, 19], [32, 36], [48, 34]], [[44, 28], [48, 33]], [[39, 36], [39, 52]], [[34, 47], [31, 55]], [[44, 43], [47, 49]],
    [[58, 8], [61, 13]], [[50, 17], [70, 16]], [[53, 25], [66, 25]], [[53, 31], [66, 31]], [[52, 36], [53, 48]], [[52, 36], [66, 36], [65, 48]], [[53, 47], [65, 47]],
    [[80, 7], [71, 18], [79, 21]], [[84, 16], [70, 32], [88, 30]], [[83, 25], [87, 30]], [[79, 32], [79, 46]], [[73, 41], [70, 48]], [[85, 37], [90, 44]],
    [[42, 53], [78, 52], [76, 63]], [[45, 64], [76, 64]], [[45, 64], [43, 76], [82, 75], [79, 95], [70, 90]]],
  藍: [[[18, 19], [47, 18]], [[31, 8], [31, 29]], [[53, 17], [84, 16]], [[68, 5], [68, 28]],
    [[22, 31], [50, 31]], [[24, 31], [24, 50]], [[24, 40], [40, 40], [40, 52]], [[32, 40], [32, 52]], [[24, 52], [42, 52]], [[24, 50], [24, 64], [52, 64]],
    ['c', [66, 29], [60, 40], [52, 50]], [[58, 40], [84, 39]], [[62, 52], [82, 57]],
    [[16, 70], [17, 88]], [[16, 70], [84, 69], [83, 88]], [[38, 71], [38, 87]], [[60, 71], [60, 87]], [[11, 91], [91, 91]]],
  鵲: [[[13, 24], [48, 23]], [[20, 14], [20, 45]], [[39, 14], [39, 45]], [[8, 50], [53, 48]], [[22, 56], [23, 85]], [[22, 56], [45, 55], [44, 85]], [[23, 70], [44, 69]], [[23, 84], [44, 83]],
    ['c', [70, 10], [66, 14], [61, 18]], [[58, 18], [58, 62]], [[58, 20], [80, 20], [80, 47]], [[58, 30], [80, 30]], [[58, 38], [80, 38]], [[58, 47], [90, 47], [88, 92], [80, 86]], [[55, 57], [86, 55]],
    [[53, 67], [51, 79]], [[60, 68], [61, 75]], [[68, 66], [70, 73]], [[76, 64], [80, 72]]],
}
// 英文：單線的斜體小寫，基線 y=0、大寫高 30、x 高 18
const LATIN = {
  T: [22, [[0, -30], [22, -30]], [[11, -30], [11, 0]]],
  a: [17, ['c', [13, -14], [9, -18], [4, -16.5], [1.5, -9], [3, -2], [7, 0], [11, -3], [13, -10]], ['c', [13.3, -18], [13, -6], [13.5, -1.5], [16, 0]]],
  i: [8, ['c', [3, -17], [3, -4], [3.6, -1], [6, 0]], [[3, -24.5], [3.1, -24]]],
  w: [19, [[0, -18], [4, 0], [8.5, -13], [13, 0], [17, -18]]],
  n: [16, [[1.5, -18], [1.5, 0]], ['c', [1.5, -11], [5, -17], [9, -18], [11.5, -14], [11.5, -3], [12.5, -0.5], [14.5, 0]]],
  B: [21, [[2, -30], [2, 0]], ['c', [2, -30], [11, -30], [16, -27], [16.5, -22], [13, -17], [2, -16]], ['c', [9, -16], [16, -14], [18, -8], [15, -2], [8, 0], [2, 0]]],
  l: [9, ['c', [3, -31], [3, -5], [4, -1], [6.5, 0]]],
  u: [17, ['c', [1.5, -18], [1.5, -6], [3.5, -1], [7, 0], [10.5, -2.5], [12.5, -8]], ['c', [12.5, -18], [12.5, -3], [13.5, -0.5], [15.5, 0]]],
  e: [16, ['c', [2.5, -9], [13, -10.5], [13, -15], [8.5, -18], [3.5, -15.5], [1.5, -9], [3.5, -2.5], [8.5, 0], [13.5, -3]]],
  M: [26, [[1, 0], [2.5, -30], [12, -6], [21.5, -30], [23, 0]]],
  g: [17, ['c', [12.5, -14], [8.5, -18], [3.5, -16.5], [1.5, -10], [3, -4], [7, -2.5], [11, -5], [12.8, -11]], ['c', [13, -18], [13, 0], [11.5, 6], [7, 9], [2, 7]]],
  p: [16, [[2, -18], [2, 10]], ['c', [2, -12], [6, -17.5], [11, -17], [13.5, -11], [12, -3], [7, 0], [2, -3]]],
  ' ': [9],
}
const LABEL = { x: 280, y: 742, size: 46, zh: '台灣藍鵲', en: 'Taiwan Blue Magpie' }
function title(C, t0) {
  let t = t0, out = ''
  const stroke = (pts, w, curvy, speed, gap) => {
    const d = curvy ? crPath(pts, false) : 'M' + pts.map(p => nums(p)).join('L'), len = curvy ? plen(crSample(pts, false, 8)) : plen(pts)
    out += `<path d="${d}" stroke-width="${w}"${animAttr(len, t)}/>`
    t += len * speed + gap
  }
  const { x, y, size } = LABEL, k = size / 100, step = size * 1.12
  ;[...LABEL.zh].forEach((ch, i) => {
    for (const st of HANZI[ch]) { const curvy = st[0] === 'c', P = (curvy ? st.slice(1) : st).map(([a, b]) => [x + i * step + a * k, y + b * k]); stroke(P, 2.3, curvy, 0.0062, 0.03) }
    t += 0.18
  })
  const zhW = step * 3 + size
  // 一道細線把中英分開
  const ruleY = y + size + 16
  out += `<path d="M${nums([x, ruleY])}h${num(zhW)}" stroke-width=".7" opacity=".55"${animAttr(zhW, t)}/>`
  t += 0.35
  // 英文：寬度對齊中文，斜 0.18
  const adv = [...LABEL.en].reduce((a, ch) => a + LATIN[ch][0], 0), ke = zhW / adv, base = ruleY + 34
  let cx = x
  for (const ch of LABEL.en) {
    const [w, ...sts] = LATIN[ch]
    for (const st of sts) { const curvy = st[0] === 'c', P = (curvy ? st.slice(1) : st).map(([a, b]) => [cx + (a - b * 0.18) * ke, base + b * ke]); stroke(P, 1.25, curvy, 0.0045, 0.015) }
    cx += w * ke
  }
  return `<g class="w" fill="none" stroke="${C.ink}" stroke-linecap="round" stroke-linejoin="round">${out}</g>`
}

const TITLE2 = require('./title2.js')({ nums, num, plen, simplify, crSample, crPath, HANZI }), TITLE2_CSS = require('./title2.js').CSS

// 骨架（對照照片用）：只有輪廓與羽軸
function skel() {
  let s = ''
  const ln = (P, c, closed = true) => { s += `<path d="${crPath(P, closed)}" fill="none" stroke="${c}" stroke-width="1.5"/>` }
  ln(HEAD, '#f00'); ln(BILL, '#ff0'); ln(BODY, '#0f0'); ln(BRANCH, '#f80'); ln(FOOT_R, '#f0f'); ln(FOOT_L, '#f0f')
  for (const F of [TAIL_L, TAIL_R, ...OUTER_L, ...OUTER_R]) ln(F.shaft, '#0ff', false)
  ln(WINGL, '#0f0'); ln(WINGR, '#0f0')
  for (const e of EDGES_L.concat(EDGES_R, [SHAFT_L])) ln(e, '#00f', false)
  for (const [x, y, w] of CRES.map(c => c.slice(0, 3))) s += `<path d="M${x - w} ${y - w * 0.38}q${w} ${w * 0.76} ${2 * w} 0" fill="none" stroke="#fff" stroke-width="1.5"/>`
  s += `<circle cx="${EYE[0]}" cy="${EYE[1]}" r="${EYER}" fill="none" stroke="#f00"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${s}</svg>`
}

// 給第二張（mkfly.js）共用的工具
function setMode(inv, anim) { INV = inv; ANIM = anim ? {} : null; stage(0) }
module.exports = { clamp, sstep, lerp, rng, vdc, nz, num, nums, crSample, crPath, inside, sdf, bbox, contours, simplify, polyD, plen, WID, cls, Ink, mkOcc, hatch, levels, feather, stage, animAttr, iv, setMode, ANIM_CSS, TITLE2, TITLE2_CSS, W, H, OUT, LIFT, __stg: () => STG }

if (require.main === module) {
  const light = build('light'), dark = build('dark'), open = build('dark', { anim: true })
  fs.writeFileSync(path.join(__dirname, 'magpie-open.svg'), open)
  fs.writeFileSync(path.join(__dirname, 'magpie.svg'), light)
  fs.writeFileSync(path.join(__dirname, 'magpie-dark.svg'), dark)
  fs.writeFileSync(path.join(__dirname, 'skel.svg'), skel())
  if (process.argv.includes('--out')) {
    fs.mkdirSync(OUT, { recursive: true })
    fs.writeFileSync(path.join(OUT, '台灣藍鵲-線條.svg'), light)
    fs.writeFileSync(path.join(OUT, '台灣藍鵲-線條-夜.svg'), dark)
    fs.writeFileSync(path.join(OUT, '台灣藍鵲-線條-夜-開場.svg'), open)
  }
  console.log('light', light.length, 'dark', dark.length, 'open', open.length)
}
