import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const BUILD_DIR = path.resolve(process.cwd(), 'build');
fs.mkdirSync(BUILD_DIR, { recursive: true });

// Precompute CRC32 lookup table for PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(size, rgba) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter: None
    rgba.copy(raw, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function sdRoundedRect(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - (hw - r);
  const dy = Math.abs(py - cy) - (hh - r);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

function sdSegment(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const wx = px - x1;
  const wy = py - y1;
  const lenSq = vx * vx + vy * vy || 1;
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq));
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
}

function sdTrapezoidShade(u, v) {
  // Lamp shade centered slightly left-up, tilted feel approximated with clean symmetric trapezoid
  const topY = 0.25;
  const botY = 0.44;
  const cx = 0.52;
  const topHalf = 0.085;
  const botHalf = 0.195;

  if (v >= topY && v <= botY) {
    const t = (v - topY) / (botY - topY);
    const half = topHalf + (botHalf - topHalf) * t;
    const dx = Math.abs(u - cx) - half;
    const dyTop = topY - v;
    const dyBot = v - botY;
    return Math.max(dx, dyTop, dyBot);
  }
  const dTop = sdSegment(u, v, cx - topHalf, topY, cx + topHalf, topY);
  const dBot = sdSegment(u, v, cx - botHalf, botY, cx + botHalf, botY);
  const dLeft = sdSegment(u, v, cx - topHalf, topY, cx - botHalf, botY);
  const dRight = sdSegment(u, v, cx + topHalf, topY, cx + botHalf, botY);
  return Math.min(dTop, dBot, dLeft, dRight);
}

function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function blendOver(dst, sr, sg, sb, sa) {
  const inv = 1 - sa;
  dst[0] = sr * sa + dst[0] * inv;
  dst[1] = sg * sa + dst[1] * inv;
  dst[2] = sb * sa + dst[2] * inv;
  dst[3] = sa + dst[3] * inv;
}

function renderSample(u, v) {
  const px = [0, 0, 0, 0];

  // Outer rounded square tile (warm charcoal #161412)
  const dTile = sdRoundedRect(u, v, 0.5, 0.5, 0.47, 0.47, 0.19);
  if (dTile > 0.008) return px;
  const tileAlpha = clamp01(1 - (dTile + 0.004) / 0.012);

  // Base gradient background (#1E1A16 top -> #141210 bottom)
  const bgR = 30 - v * 10;
  const bgG = 26 - v * 8;
  const bgB = 22 - v * 6;
  px[0] = bgR / 255;
  px[1] = bgG / 255;
  px[2] = bgB / 255;
  px[3] = tileAlpha;

  // Warm amber ambient desk-lamp glow centered below shade
  const glowDist = Math.hypot((u - 0.52) / 0.36, (v - 0.51) / 0.34);
  if (glowDist < 1.0) {
    const g = Math.pow(1 - glowDist, 2.1) * 0.42;
    blendOver(px, 217 / 255, 138 / 255, 78 / 255, g * tileAlpha);
  }

  // Soft warm light cone beneath the shade
  const coneTop = 0.43;
  const coneBot = 0.72;
  if (v >= coneTop && v <= coneBot) {
    const t = (v - coneTop) / (coneBot - coneTop);
    const halfW = 0.165 + t * 0.14;
    const dx = Math.abs(u - 0.52);
    if (dx < halfW) {
      const edge = clamp01((halfW - dx) / 0.05);
      const fade = (1 - t) * 0.24 * edge;
      blendOver(px, 243 / 255, 206 / 255, 152 / 255, fade * tileAlpha);
    }
  }

  // Subtle rounded inner border (#352F2A -> soft warm highlight)
  const dBorder = Math.abs(sdRoundedRect(u, v, 0.5, 0.5, 0.448, 0.448, 0.17)) - 0.011;
  if (dBorder < 0.008) {
    const a = clamp01(1 - (dBorder + 0.004) / 0.012) * 0.9;
    blendOver(px, 74 / 255, 65 / 255, 57 / 255, a * tileAlpha);
  }

  // Desk lamp stand arm (cream/warm bronze #E8D9C5)
  const dArm1 = sdSegment(u, v, 0.36, 0.72, 0.29, 0.46) - 0.022;
  const dArm2 = sdSegment(u, v, 0.29, 0.46, 0.47, 0.25) - 0.022;
  const dStand = Math.min(dArm1, dArm2);
  if (dStand < 0.008) {
    const a = clamp01(1 - (dStand + 0.004) / 0.012);
    blendOver(px, 243 / 255, 237 / 255, 226 / 255, a * tileAlpha);
  }

  // Joint pivot dot on lamp elbow
  const dElbow = Math.hypot(u - 0.29, v - 0.46) - 0.036;
  if (dElbow < 0.008) {
    const a = clamp01(1 - (dElbow + 0.004) / 0.012);
    blendOver(px, 217 / 255, 138 / 255, 78 / 255, a * tileAlpha);
  }

  // Warm bulb peek right under shade
  const dBulb = Math.hypot(u - 0.52, v - 0.445) - 0.056;
  if (dBulb < 0.008) {
    const a = clamp01(1 - (dBulb + 0.004) / 0.012);
    blendOver(px, 250 / 255, 236 / 255, 200 / 255, a * tileAlpha);
  }

  // Lamp shade (amber #D98A4E with subtle warm highlight)
  const dShade = sdTrapezoidShade(u, v) - 0.012;
  if (dShade < 0.008) {
    const a = clamp01(1 - (dShade + 0.004) / 0.012);
    const hl = clamp01(1 - (u - 0.36) * 2.2) * 0.14;
    blendOver(
      px,
      Math.min(1, 217 / 255 + hl),
      Math.min(1, 138 / 255 + hl * 0.8),
      Math.min(1, 78 / 255 + hl * 0.4),
      a * tileAlpha,
    );
  }

  // Lamp base (rounded flat bar #F3EDE2)
  const dBase = sdRoundedRect(u, v, 0.46, 0.74, 0.185, 0.026, 0.025);
  if (dBase < 0.008) {
    const a = clamp01(1 - (dBase + 0.004) / 0.012);
    blendOver(px, 243 / 255, 237 / 255, 226 / 255, a * tileAlpha);
  }

  // Subtle sage green focus dot (#7E9F82) near bottom-right of base
  const dDot = Math.hypot(u - 0.71, v - 0.735) - 0.038;
  if (dDot < 0.008) {
    const a = clamp01(1 - (dDot + 0.004) / 0.012);
    blendOver(px, 126 / 255, 159 / 255, 130 / 255, a * tileAlpha);
  }

  return px;
}

function renderIconPng(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = size >= 128 ? 2 : 3; // 2x2 or 3x3 supersampling for crisp edges

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const u = (x + (sx + 0.5) / samples) / size;
          const v = (y + (sy + 0.5) / samples) / size;
          const s = renderSample(u, v);
          r += s[0];
          g += s[1];
          b += s[2];
          a += s[3];
        }
      }
      const n = samples * samples;
      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round(clamp01(r / n) * 255);
      rgba[idx + 1] = Math.round(clamp01(g / n) * 255);
      rgba[idx + 2] = Math.round(clamp01(b / n) * 255);
      rgba[idx + 3] = Math.round(clamp01(a / n) * 255);
    }
  }
  return encodePng(size, rgba);
}

function buildIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = ICO
  header.writeUInt16LE(entries.length, 4);

  let offset = 6 + entries.length * 16;
  const dirBuffers = [];
  const dataBuffers = [];

  for (const { size, png } of entries) {
    const dir = Buffer.alloc(16);
    dir[0] = size >= 256 ? 0 : size;
    dir[1] = size >= 256 ? 0 : size;
    dir[2] = 0; // palette colors
    dir[3] = 0; // reserved
    dir.writeUInt16LE(1, 4); // planes
    dir.writeUInt16LE(32, 6); // bpp
    dir.writeUInt32LE(png.length, 8);
    dir.writeUInt32LE(offset, 12);
    dirBuffers.push(dir);
    dataBuffers.push(png);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirBuffers, ...dataBuffers]);
}

const sizes = [256, 64, 48, 32, 16];
const entries = sizes.map((size) => ({ size, png: renderIconPng(size) }));
const icon256 = entries[0].png;
const ico = buildIco(entries);

fs.writeFileSync(path.join(BUILD_DIR, 'icon.png'), icon256);
fs.writeFileSync(path.join(BUILD_DIR, 'icon.ico'), ico);
console.log(`Generated build/icon.png (${icon256.length} B) and build/icon.ico (${ico.length} B)`);
