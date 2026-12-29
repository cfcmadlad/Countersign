import { createCanvas, loadImage } from "@napi-rs/canvas";
import { PDFDocument } from "pdf-lib";
import { inspectPdf } from "../src/lib/pdf/inspect.ts";

const LOOK = {
  light: { tilt: 0.4, detail: 0.9, noise: 14, ink: 1, quality: 80 },
  bad: { tilt: -1.7, detail: 0.52, noise: 46, ink: 0.62, quality: 38 },
};

/** Turns a one-page PDF into a picture of a tilted, faded, noisy scan. The result has no text inside, only pixels. */
export async function scan(file: Uint8Array, worn: keyof typeof LOOK): Promise<Uint8Array> {
  const look = LOOK[worn];
  const image = await loadImage((await inspectPdf(file, 1)).images[0]!.data);
  const { width, height } = image;

  // Drawing it small and then large again loses detail, as a cheap scanner does.
  const small = createCanvas(Math.round(width * look.detail), Math.round(height * look.detail));
  const smallContext = small.getContext("2d");
  smallContext.fillStyle = "#e9e6df";
  smallContext.fillRect(0, 0, small.width, small.height);
  smallContext.globalAlpha = look.ink;
  smallContext.translate(small.width / 2, small.height / 2);
  smallContext.rotate((look.tilt * Math.PI) / 180);
  smallContext.drawImage(image, -small.width / 2, -small.height / 2, small.width, small.height);

  const canvas = createCanvas(width, height);
  const context = canvas.getContext("2d");
  context.drawImage(small, 0, 0, width, height);
  const picture = context.getImageData(0, 0, width, height);
  let seed = 7; // the same noise every time, so the file does not change between runs
  for (let i = 0; i < picture.data.length; i += 4) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    const grey = 0.3 * picture.data[i]! + 0.59 * picture.data[i + 1]! + 0.11 * picture.data[i + 2]! + (seed / 2147483648 - 0.5) * look.noise;
    picture.data.fill(grey, i, i + 3);
  }
  context.putImageData(picture, 0, 0);

  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  page.drawImage(await pdf.embedJpg(await canvas.encode("jpeg", look.quality)), { x: 0, y: 0, width: 595, height: 842 });
  return pdf.save();
}
