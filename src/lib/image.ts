import type { ExtractionMode, PaletteColor, Rgb } from "../types";
import { clamp, makePaletteColor, rgbToHex, rgbToHsl } from "./color";

interface Sample extends Rgb {
  x: number;
  y: number;
  score: number;
}

const modeScore = (rgb: Rgb, mode: ExtractionMode) => {
  const hsl = rgbToHsl(rgb);
  const saturation = hsl.s / 100;
  const light = hsl.l / 100;
  if (mode === "vivid") return saturation * 1.5 + Math.abs(light - 0.52);
  if (mode === "soft") return (1 - Math.abs(saturation - 0.38)) + (1 - Math.abs(light - 0.72));
  if (mode === "dark") return 1 - light + saturation * 0.25;
  if (mode === "light") return light + saturation * 0.15;
  return saturation * 0.35 + (1 - Math.abs(light - 0.55));
};

function colorDistance(a: Rgb, b: Rgb) {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return dr * dr + dg * dg + db * db;
}

export function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("图片读取失败"));
    image.src = URL.createObjectURL(file);
  });
}

export function drawImageToCanvas(image: HTMLImageElement, maxSize = 900) {
  const canvas = document.createElement("canvas");
  const ratio = Math.min(maxSize / image.naturalWidth, maxSize / image.naturalHeight, 1);
  canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("无法创建图片画布");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export function extractPaletteFromCanvas(canvas: HTMLCanvasElement, mode: ExtractionMode, count = 5): PaletteColor[] {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return [];
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const step = Math.max(4, Math.floor(Math.sqrt((canvas.width * canvas.height) / 7000)) * 4);
  const samples: Sample[] = [];

  for (let y = 0; y < canvas.height; y += step / 4) {
    for (let x = 0; x < canvas.width; x += step / 4) {
      const index = (Math.floor(y) * canvas.width + Math.floor(x)) * 4;
      const alpha = data[index + 3];
      if (alpha < 180) continue;
      const rgb = { r: data[index], g: data[index + 1], b: data[index + 2] };
      const hsl = rgbToHsl(rgb);
      if (hsl.l < 3 || hsl.l > 97) continue;
      samples.push({ ...rgb, x: x / canvas.width, y: y / canvas.height, score: modeScore(rgb, mode) });
    }
  }

  if (!samples.length) return [];
  samples.sort((a, b) => b.score - a.score);
  let centroids = samples.slice(0, count).map(({ r, g, b, x, y }) => ({ r, g, b, x, y }));

  for (let iteration = 0; iteration < 8; iteration += 1) {
    const groups = centroids.map(() => [] as Sample[]);
    for (const sample of samples) {
      let nearest = 0;
      let nearestDistance = Infinity;
      centroids.forEach((centroid, index) => {
        const distance = colorDistance(sample, centroid);
        if (distance < nearestDistance) {
          nearest = index;
          nearestDistance = distance;
        }
      });
      groups[nearest].push(sample);
    }
    centroids = groups.map((group, index) => {
      if (!group.length) return centroids[index];
      const total = group.reduce(
        (sum, sample) => ({
          r: sum.r + sample.r,
          g: sum.g + sample.g,
          b: sum.b + sample.b,
          x: sum.x + sample.x,
          y: sum.y + sample.y,
        }),
        { r: 0, g: 0, b: 0, x: 0, y: 0 },
      );
      return {
        r: total.r / group.length,
        g: total.g / group.length,
        b: total.b / group.length,
        x: total.x / group.length,
        y: total.y / group.length,
      };
    });
  }

  return centroids
    .map((centroid) => makePaletteColor(rgbToHex(centroid), { x: clamp(centroid.x, 0, 1), y: clamp(centroid.y, 0, 1) }))
    .sort((a, b) => a.hsl.h - b.hsl.h)
    .slice(0, count);
}

export function pickColorAt(canvas: HTMLCanvasElement, xRatio: number, yRatio: number) {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  const x = clamp(Math.round(xRatio * canvas.width), 0, canvas.width - 1);
  const y = clamp(Math.round(yRatio * canvas.height), 0, canvas.height - 1);
  const data = context.getImageData(x, y, 1, 1).data;
  return makePaletteColor(rgbToHex({ r: data[0], g: data[1], b: data[2] }), { x: xRatio, y: yRatio });
}
