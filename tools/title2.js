// 題字第二版：真正的字型（全字庫正楷體、IM Fell English Italic）轉成線條，亮金色墨水。
// 漢字：用照筆順定好的線條當「毛筆」，在遮罩裡照筆順刷過去，楷書就一筆一筆露出來；筆尖帶著仙女棒的星火。
// 英文：從左到右寫出來，筆尖的星火跟著走。右下角落款：銅版畫的老規矩「del. et sculp.」（繪製並刻版）。
const G = require('./glyphs.json')

module.exports = function makeTitle(h) {
  const { nums, num, plen, simplify, crSample, crPath, HANZI } = h

  // 解析 fontTools 的 SVG 路徑（M L H V Q C Z，絕對座標），攤平成折線、簡化，轉成畫布座標的相對路徑
  function glyphD(d, tx, ty, s, tol = 0.07) {
    const tk = d.match(/[MLHVQCZ]|-?\d*\.?\d+(?:e-?\d+)?/g) || []
    const contours = []
    let cur = null, x = 0, y = 0, i = 0, cmd = ''
    const P = (px, py) => [tx + px * s, ty - py * s]
    const num_ = () => +tk[i++]
    while (i < tk.length) {
      if (/[A-Z]/.test(tk[i])) cmd = tk[i++]
      if (cmd === 'M') { x = num_(); y = num_(); cur = [P(x, y)]; contours.push(cur); cmd = 'L' }
      else if (cmd === 'L') { x = num_(); y = num_(); cur.push(P(x, y)) }
      else if (cmd === 'H') { x = num_(); cur.push(P(x, y)) }
      else if (cmd === 'V') { y = num_(); cur.push(P(x, y)) }
      else if (cmd === 'Q') {
        const x1 = num_(), y1 = num_(), x2 = num_(), y2 = num_()
        for (let k = 1; k <= 6; k++) { const t = k / 6, a = (1 - t) ** 2, b = 2 * (1 - t) * t, c = t * t; cur.push(P(a * x + b * x1 + c * x2, a * y + b * y1 + c * y2)) }
        x = x2; y = y2
      } else if (cmd === 'C') {
        const x1 = num_(), y1 = num_(), x2 = num_(), y2 = num_(), x3 = num_(), y3 = num_()
        for (let k = 1; k <= 8; k++) { const t = k / 8, a = (1 - t) ** 3, b = 3 * (1 - t) ** 2 * t, c = 3 * (1 - t) * t * t, e = t ** 3; cur.push(P(a * x + b * x1 + c * x2 + e * x3, a * y + b * y1 + c * y2 + e * y3)) }
        x = x3; y = y3
      } else if (cmd === 'Z') { cmd = ''; }
      else i++
    }
    let out = ''
    for (const c of contours) {
      if (c.length < 3) continue
      const sp = simplify(c.concat([c[0]]), tol)
      let px = Math.round(sp[0][0] * 10) / 10, py = Math.round(sp[0][1] * 10) / 10, rel = []
      for (let k = 1; k < sp.length - 1; k++) { const qx = Math.round(sp[k][0] * 10) / 10, qy = Math.round(sp[k][1] * 10) / 10; if (qx === px && qy === py) continue; rel.push(qx - px, qy - py); px = qx; py = qy }
      out += 'M' + nums([Math.round(sp[0][0] * 10) / 10, Math.round(sp[0][1] * 10) / 10]) + 'l' + nums(rel) + 'z'
    }
    return out
  }
  // 一行英文：回傳路徑與寬度
  function line(text, x0, base, em, tol) {
    const f = G.fell, s = em / f.upm
    let x = x0, d = ''
    for (const ch of text) { const g = f.g[ch]; if (!g) { x += em * 0.25; continue } if (g.d) d += glyphD(g.d, x, base, s, tol); x += g.adv * s }
    return { d, w: x - x0 }
  }
  const lineW = (text, em) => { const f = G.fell, s = em / f.upm; let w = 0; for (const ch of text) w += f.g[ch] ? f.g[ch].adv * s : em * 0.25; return w }

  return function title(C, t0, opt = {}) {
    const X = 280, Y = 735, EM = 50, STEP = EM * 1.06, ks = EM / 1024
    let defs = '', mask = '', glyphs = '', sparks = '', t = t0
    const at = (tt) => `--t:${tt.toFixed(2)}s`
    // 筆尖星火：一個光點＋八道向外迸的小火花（在 defs 裡一份，每一筆用 use 帶著走）
    let rays = ''
    for (let k = 0; k < 8; k++) { const a = k * 45 + (k % 2) * 17, l = 5 + (k % 3) * 2.5; rays += `<path class="r r${k % 4}" d="M0 0l${num(Math.cos(a * Math.PI / 180) * l)} ${num(Math.sin(a * Math.PI / 180) * l)}"/>` }
    defs += `<radialGradient id="sg"><stop offset="0" stop-color="#fffbe6"/><stop offset=".35" stop-color="#ffd877" stop-opacity=".75"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient>` +
      `<g id="spark"><circle r="9" fill="url(#sg)"/><g stroke="#ffe39a" stroke-width=".9" stroke-linecap="round">${rays}</g><circle r="1.7" fill="#fffdf2"/></g>` +
      `<linearGradient id="gold" gradientUnits="userSpaceOnUse" x1="0" y1="${Y}" x2="0" y2="${Y + EM}"><stop offset="0" stop-color="#fff2c2"/><stop offset=".45" stop-color="#f4c95e"/><stop offset="1" stop-color="#d0922e"/></linearGradient>` +
      `<filter id="gl" x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation="1.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`
    const spark = (pathD, len, tt, dur) => `<use class="sp" href="#spark" opacity="0" style="offset-path:path('${pathD}');${at(tt)};--u:${dur.toFixed(2)}s"/>`

    // ── 台灣藍鵲：每個字的楷書字形＋照筆順刷開的遮罩 ──
    ;[...'台灣藍鵲'].forEach((ch, i) => {
      const ox = X + i * STEP
      glyphs += `<path d="${glyphD(G.kai.g[ch].d, ox, Y + 820 * ks, ks, 0.1)}"/>`
      for (const st of HANZI[ch]) {
        const curvy = st[0] === 'c', P = (curvy ? st.slice(1) : st).map(([a, b]) => [ox + a * EM / 100, Y + b * EM / 100])
        const d = curvy ? crPath(P, false) : 'M' + P.map(p => nums(p)).join('L')
        const len = curvy ? plen(crSample(P, false, 8)) : plen(P), dur = len * 0.0042 + 0.045
        mask += `<path d="${d}" style="--d:${Math.ceil(len + 2)};${at(t)};--u:${dur.toFixed(2)}s"/>`
        sparks += spark(d, len, t, dur)
        t += dur + 0.02
      }
      // 這個字寫完，整個字確定露出來（筆順線條沒蓋到的邊角也補上）
      mask += `<rect class="fz" x="${num(ox - 4)}" y="${Y - 4}" width="${num(EM + 8)}" height="${EM + 8}" style="${at(t)}"/>`
      t += 0.15
    })
    const zhW = STEP * 3 + EM
    // ── 細線＋英文：從左到右寫出來 ──
    const ruleY = Y + EM + 14
    const rule = `<path d="M${nums([X, ruleY])}h${num(zhW)}" stroke="url(#gold)" stroke-width=".7" opacity=".6" style="--d:${Math.ceil(zhW + 2)};${at(t)};--u:.7s"/>`
    t += 0.5
    const en = 'Taiwan Blue Magpie', emE = EM * 0.5, enEm = emE * zhW / lineW(en, emE), base = ruleY + enEm * 0.78
    const E = line(en, X, base, enEm, 0.1)
    const enDur = 2.4
    defs += `<mask id="me" maskUnits="userSpaceOnUse" x="${X - 10}" y="${num(ruleY)}" width="${num(zhW + 30)}" height="${num(enEm * 1.4)}"><rect class="wp" x="${X - 6}" y="${num(ruleY)}" width="${num(zhW + 24)}" height="${num(enEm * 1.4)}" fill="#fff" style="${at(t)};--u:${enDur}s"/></mask>`
    const wave = `M${nums([X - 2, base - enEm * 0.25])}C${nums([X + zhW * 0.3, base - enEm * 0.45, X + zhW * 0.6, base - enEm * 0.05, X + zhW + 4, base - enEm * 0.3])}`
    sparks += spark(wave, zhW, t, enDur)
    t += enDur + 0.6
    // ── 右下落款（月光色、小字） ──
    // opt.signature：給一行文字就在右下角落款（銅版畫的老規矩，例如「Name del. et sculp. 2026」）；不給就不落款
    let sigPath = ''
    if (opt.signature) {
    const sig = opt.signature, sEm = 15, sW = lineW(sig, sEm), sx = 1585 - sW, sBase = 958
    const S = line(sig, sx, sBase, sEm, 0.16)
    sigPath = `<path class="sg" mask="url(#ms)" d="${S.d}" fill="${C.ink}" opacity=".72"/>`
    defs += `<mask id="ms" maskUnits="userSpaceOnUse" x="${num(sx - 6)}" y="${sBase - 14}" width="${num(sW + 12)}" height="22"><rect class="wp" x="${num(sx - 4)}" y="${sBase - 14}" width="${num(sW + 8)}" height="22" fill="#fff" style="${at(t)};--u:2.2s"/></mask>`
    }
    defs += `<mask id="mz" maskUnits="userSpaceOnUse" x="${X - 10}" y="${Y - 10}" width="${num(zhW + 20)}" height="${EM + 20}"><g class="bz" fill="none" stroke="#fff" stroke-width="${num(EM * 0.17)}" stroke-linecap="round" stroke-linejoin="round">${mask}</g></mask>`
    const out = `<defs>${defs}</defs>` +
      `<g class="tt" filter="url(#gl)" fill="url(#gold)"><g mask="url(#mz)">${glyphs}</g>` +
      `<path mask="url(#me)" d="${E.d}"/></g>` + `<g class="w" fill="none">${rule}</g>` +
      sigPath +
      `<g class="spk">${sparks}</g>`
    return out
  }
}

// 題字的動畫 CSS（接在 ANIM_CSS 後面）
module.exports.CSS =
  '.bz path{stroke-dasharray:var(--d) var(--d);animation:bz var(--u) cubic-bezier(.45,.05,.45,1) var(--t) both}' +
  '@keyframes bz{0%{stroke-dashoffset:var(--d);stroke-opacity:0}2%{stroke-opacity:1}100%{stroke-dashoffset:0;stroke-opacity:1}}' +
  '.fz{animation:fi .35s var(--t) both}' +
  '.wp{transform-box:fill-box;transform-origin:0 50%;animation:wp var(--u) linear var(--t) both}@keyframes wp{from{transform:scaleX(0)}}' +
  'use.sp{offset-rotate:0deg;animation:pen var(--u) cubic-bezier(.45,.05,.45,1) var(--t)}' +
  '@keyframes pen{from{opacity:1;offset-distance:0%}to{opacity:1;offset-distance:100%}}' +
  '.r{animation:crk .32s linear infinite}.r1{animation-delay:-.08s}.r2{animation-delay:-.16s}.r3{animation-delay:-.24s}' +
  '@keyframes crk{0%{transform:scale(.25);opacity:1}100%{transform:scale(1.35);opacity:0}}'
