// png.js — just enough PNG to measure contrast from a device screenshot: 8-bit RGB/RGBA/grey, non-interlaced.
// No dependencies (node:zlib ships with Bun).

import { inflateSync } from "node:zlib";

export function decodePng(buf) {
  const b = Buffer.from(buf);
  if (b.readUInt32BE(0) !== 0x89504e47) throw new Error("not a PNG");
  let p = 8, w = 0, h = 0, depth = 0, type = 0, interlace = 0, palette = null;
  const idat = [];
  while (p < b.length) {
    const len = b.readUInt32BE(p), kind = b.toString("latin1", p + 4, p + 8), data = b.subarray(p + 8, p + 8 + len);
    if (kind === "IHDR") { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; type = data[9]; interlace = data[12]; }
    else if (kind === "PLTE") palette = data;
    else if (kind === "IDAT") idat.push(data);
    else if (kind === "IEND") break;
    p += 12 + len;
  }
  if (depth !== 8 || interlace) throw new Error(`unsupported PNG (depth ${depth}, interlace ${interlace})`);
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  if (!ch) throw new Error(`unsupported PNG colour type ${type}`);
  const raw = inflateSync(Buffer.concat(idat)), stride = w * ch, out = Buffer.alloc(w * h * 3);
  let prev = Buffer.alloc(stride), cur = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? cur[i - ch] : 0, up = prev[i], c = i >= ch ? prev[i - ch] : 0;
      let v = line[i];
      if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) { const pa = Math.abs(up - c), pb = Math.abs(a - c), pc = Math.abs(a + up - 2 * c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
      cur[i] = v & 255;
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 3, s = x * ch;
      if (type === 2 || type === 6) { out[o] = cur[s]; out[o + 1] = cur[s + 1]; out[o + 2] = cur[s + 2]; }
      else if (type === 3) { const i = cur[s] * 3; out[o] = palette[i]; out[o + 1] = palette[i + 1]; out[o + 2] = palette[i + 2]; }
      else out[o] = out[o + 1] = out[o + 2] = cur[s];
    }
    [prev, cur] = [cur, prev];
  }
  return { w, h, rgb: out };
}

const lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const luminance = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const ratio = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

/** Text contrast inside a box (pixels). Background = the commonest colour. Ink = pixels that stand out from it; the
 *  text's colour is the 90th-percentile ink pixel, so anti-aliased edges don't drag the ratio down. */
export function boxContrast(img, { x, y, w, h }) {
  const x0 = Math.max(0, Math.round(x)), y0 = Math.max(0, Math.round(y)), x1 = Math.min(img.w, Math.round(x + w)), y1 = Math.min(img.h, Math.round(y + h));
  if (x1 - x0 < 4 || y1 - y0 < 4) return null;
  const hist = new Map(), px = (xx, yy) => { const o = (yy * img.w + xx) * 3; return [img.rgb[o], img.rgb[o + 1], img.rgb[o + 2]]; };
  for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const [r, g, b] = px(xx, yy), k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3); hist.set(k, (hist.get(k) || 0) + 1); }
  const total = (x1 - x0) * (y1 - y0), top = [...hist].sort((a, b) => b[1] - a[1])[0][0];
  const bg = [((top >> 10) & 31) * 8 + 4, ((top >> 5) & 31) * 8 + 4, (top & 31) * 8 + 4];
  const ink = [];
  for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const c = px(xx, yy), r = ratio(bg, c); if (r > 1.25) ink.push([r, c]); }
  if (ink.length < Math.max(8, total * 0.003)) return { ratio: null, bg, flat: true };
  ink.sort((a, b) => a[0] - b[0]);
  const [r, fg] = ink[Math.floor(ink.length * 0.9)];
  return { ratio: Math.round(r * 100) / 100, bg, fg, ink: ink.length / total };
}
export const hex = c => "#" + c.map(v => Math.min(255, v).toString(16).padStart(2, "0")).join("");
