// Ícone do app gerado no servidor: flor tipo hibisco, grande e
// reconhecível pequena, fundo quente da área. Sem arquivo binário.
const zlib = require('zlib');

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(tipo, dados) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(dados.length);
  const corpo = Buffer.concat([Buffer.from(tipo, 'ascii'), dados]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(corpo));
  return Buffer.concat([len, corpo, crc]);
}

function mistura(a, b, t) {
  return [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t));
}

function corDoPixel(x, y, s) {
  const u = x / s, v = y / s;
  // Fundo creme quente, flor rosa se destaca pequena na tela inicial.
  let cor = mistura([253, 240, 221], [246, 220, 190], (u + v) / 2);
  const cx = 0.5, cy = 0.54;
  // Folha verde atrás, embaixo à esquerda e à direita.
  for (const lado of [-1, 1]) {
    const lx = cx + lado * 0.24, ly = 0.82;
    const dl = Math.hypot((u - lx) / 0.145, (v - ly) / 0.075);
    if (dl < 1) cor = mistura([96, 140, 82], [64, 104, 56], v);
  }
  // Cinco pétalas do hibisco, elipses giradas ao redor do centro.
  let dentro = 0;
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + i * (Math.PI * 2 / 5);
    const px = cx + Math.cos(a) * 0.155, py = cy + Math.sin(a) * 0.155;
    const dx = u - px, dy = v - py;
    const radial = dx * Math.cos(a) + dy * Math.sin(a);
    const tang = -dx * Math.sin(a) + dy * Math.cos(a);
    const d = Math.hypot(radial / 0.215, tang / 0.165);
    if (d < 1) dentro = Math.max(dentro, 1 - d);
  }
  if (dentro > 0) {
    const dc = Math.hypot(u - cx, v - cy);
    // Rosa vivo na ponta, vinho no miolo, borda um pouco mais escura.
    cor = mistura([238, 96, 138], [198, 40, 92], Math.max(0, 1 - dc / 0.34));
    if (dc < 0.10) cor = mistura(cor, [146, 24, 66], 0.75 * (1 - dc / 0.10));
    if (dentro < 0.10) cor = mistura(cor, [176, 32, 80], 0.55);
  }
  // Estame amarelo saindo do centro para cima, com pontinhos.
  const t = Math.max(0, Math.min(1, (0.54 - v) / 0.30));
  const curvaX = cx + 0.16 * t * t, curvaY = 0.54 - 0.30 * t;
  if (v < 0.56 && v > 0.22 && Math.abs(u - curvaX) < 0.016) cor = [250, 196, 64];
  for (const [qx, qy] of [[0.665, 0.235], [0.635, 0.265], [0.695, 0.275], [0.655, 0.305], [0.61, 0.30]]) {
    if (Math.hypot(u - qx, v - qy) < 0.028) cor = [252, 210, 84];
  }
  return cor;
}

function gerarPng(s) {
  const bruto = Buffer.alloc(s * (1 + s * 4));
  let p = 0;
  for (let y = 0; y < s; y++) {
    bruto[p++] = 0;
    for (let x = 0; x < s; x++) {
      const [r, g, b] = corDoPixel(x, y, s);
      bruto[p++] = r; bruto[p++] = g; bruto[p++] = b; bruto[p++] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(s, 0);
  ihdr.writeUInt32BE(s, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(bruto, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const cache = {};
module.exports = (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pedido = parseInt(url.searchParams.get('size') || '512', 10);
  const s = [180, 192, 512].includes(pedido) ? pedido : 512;
  if (!cache[s]) cache[s] = gerarPng(s);
  res.statusCode = 200;
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
  res.end(cache[s]);
};
