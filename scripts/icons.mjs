// Genera los íconos PNG de la app a partir de un SVG (node scripts/icons.mjs).
import sharp from 'sharp';
import { writeFile, mkdir } from 'node:fs/promises';

const barras = (escala = 1) => {
  // Tres barras redondeadas de colores, centradas en un lienzo de 512.
  const w = 64 * escala, gap = 34 * escala, r = 32 * escala;
  const alturas = [150, 250, 196].map((h) => h * escala);
  const colores = ['#F97316', '#22C55E', '#3B82F6'];
  const total = w * 3 + gap * 2;
  const x0 = (512 - total) / 2;
  const base = 256 + 125 * escala;
  return alturas
    .map((h, i) => `<rect x="${x0 + i * (w + gap)}" y="${base - h}" width="${w}" height="${h}" rx="${r}" fill="${colores[i]}"/>`)
    .join('');
};

const svg = ({ redondeado = true, escala = 1 } = {}) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${redondeado ? 112 : 0}" fill="#111113"/>
  ${barras(escala)}
</svg>`;

await mkdir('public', { recursive: true });
await writeFile('public/favicon.svg', svg().trim());

const png = (s, size, file) => sharp(Buffer.from(s)).resize(size, size).png().toFile(`public/${file}`);
await png(svg(), 192, 'icon-192.png');
await png(svg(), 512, 'icon-512.png');
await png(svg({ redondeado: false, escala: 0.8 }), 512, 'maskable-512.png');
await png(svg({ redondeado: false }), 180, 'apple-touch-icon.png');
console.log('Íconos generados en public/');
