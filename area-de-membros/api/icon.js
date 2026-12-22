// Ícone do app gerado no servidor: nascer do sol sobre a colina,
// nas cores quentes da área. Sem arquivo binário no repositório.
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
  // Fundo terracota em degradê diagonal.
  let cor = mistura([143, 63, 31], [184, 92, 51], (u + v) / 2);
  // Halo suave atrás do sol.
  const dSol = Math.hypot(u - 0.5, v - 0.44);
  if (dSol < 0.34) cor = mistura(cor, [240, 190, 130], 0.45 * (1 - dSol / 0.34));
  // Sol creme nascendo.
  if (dSol < 0.19) cor = [255, 243, 221];
  // Colina verde na base.
  const dColina = Math.hypot((u - 0.5) / 0.78, (v - 1.18) / 0.62);
  if (dColina < 1) cor = mistura([74, 103, 65], [58, 82, 51], v);
  // Parede clara à esquerda, apoio do exercício.
  if (u > 0.16 && u < 0.225 && v > 0.30 && v < 0.78) cor = [251, 243, 231];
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
