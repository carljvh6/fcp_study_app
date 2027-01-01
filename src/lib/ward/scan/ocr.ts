import type { InferenceSession, Tensor } from "onnxruntime-web";
import type { Word } from "./readPatients";

/**
 * Reads the text on a photo with PaddleOCR's small models (PP-OCRv5 mobile, Apache 2.0): one finds the lines of text,
 * the other reads each. Runs in the browser, in a worker (ocr.worker.ts).
 */

type TensorType = new (type: "float32", data: Float32Array, dims: number[]) => Tensor;
export type Models = { Tensor: TensorType; find: InferenceSession; read: InferenceSession; letters: string[] };

/** A piece of text on the photo: its middle, its size, and how it's turned. */
type Box = { x: number; y: number; width: number; height: number; angle: number };

/** The longest side of the photo when looking for text. Larger finds smaller text, and takes longer. */
const FIND_SIDE = 1920;
/** How sure the first model has to be that a pixel is text, and that a piece as a whole is. */
const PIXEL = 0.3;
const PIECE = 0.5;
/** The first model marks only the core of the text: how much to add around it (PaddleOCR's own rule). */
const AROUND = 1.6;
/** What the second model expects. */
const READ_HEIGHT = 48;

/** What each of the second model's answers stands for. The dictionary's first line is empty, for no letter; a space comes after its last. */
export const lettersIn = (dictionary: string) => [...dictionary.replace(/\n$/, "").split("\n"), " "];

function pixels(draw: (context: OffscreenCanvasRenderingContext2D) => void, width: number, height: number, mean: number[], deviation: number[]): Float32Array {
  const context = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("This browser can't work with the photo.");
  context.imageSmoothingQuality = "high";
  draw(context);
  const { data } = context.getImageData(0, 0, width, height);
  const size = width * height;
  const out = new Float32Array(size * 3);
  // The models were trained with blue first.
  for (let i = 0; i < size; i++) for (let c = 0; c < 3; c++) out[c * size + i] = (data[i * 4 + 2 - c] / 255 - mean[c]) / deviation[c];
  return out;
}

async function run({ Tensor }: Models, model: InferenceSession, data: Float32Array, width: number, height: number): Promise<Tensor> {
  const result = await model.run({ [model.inputNames[0]]: new Tensor("float32", data, [1, 3, height, width]) });
  return result[model.outputNames[0]];
}

async function findText(models: Models, photo: ImageBitmap): Promise<Box[]> {
  const scale = Math.min(1, FIND_SIDE / Math.max(photo.width, photo.height));
  const [width, height] = [photo.width, photo.height].map((side) => Math.max(32, Math.round((side * scale) / 32) * 32));
  const data = pixels((c) => c.drawImage(photo, 0, 0, width, height), width, height, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]);
  const text = (await run(models, models.find, data, width, height)).data as Float32Array;
  return boxesIn(text, width, height).map((b) => ({ ...b, x: (b.x * photo.width) / width, y: (b.y * photo.height) / height, width: (b.width * photo.width) / width, height: (b.height * photo.height) / height }));
}

/** A box around each patch of pixels that are text. */
function boxesIn(text: Float32Array, width: number, height: number): Box[] {
  const seen = new Uint8Array(text.length);
  const boxes: Box[] = [];
  for (let start = 0; start < text.length; start++) {
    if (seen[start] || text[start] <= PIXEL) continue;
    const patch = [start];
    seen[start] = 1;
    let [sum, sx, sy, sxx, sxy] = [0, 0, 0, 0, 0];
    for (let i = 0; i < patch.length; i++) {
      const at = patch[i];
      const x = at % width;
      const y = (at - x) / width;
      sum += text[at];
      sx += x;
      sy += y;
      sxx += x * x;
      sxy += x * y;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const next = ny * width + nx;
          if (!seen[next] && text[next] > PIXEL) {
            seen[next] = 1;
            patch.push(next);
          }
        }
      }
    }
    const n = patch.length;
    if (n < 12 || sum / n < PIECE) continue;
    // Which way it runs, from the line that fits its pixels best. Short pieces can't tell.
    const spread = sxx - (sx * sx) / n;
    const straight = Math.sqrt((12 * spread) / n) < 40;
    const angle = straight ? 0 : Math.max(-0.3, Math.min(0.3, Math.atan((sxy - (sx * sy) / n) / spread)));
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const at of patch) {
      const x = at % width;
      const y = (at - x) / width;
      const along = x * cos + y * sin;
      const across = y * cos - x * sin;
      left = Math.min(left, along);
      right = Math.max(right, along + 1);
      top = Math.min(top, across);
      bottom = Math.max(bottom, across + 1);
    }
    const [w, h] = [right - left, bottom - top];
    const more = (w * h * AROUND) / (2 * (w + h));
    const [along, across] = [(left + right) / 2, (top + bottom) / 2];
    boxes.push({ x: along * cos - across * sin, y: along * sin + across * cos, width: w + 2 * more, height: h + 2 * more, angle });
  }
  return boxes;
}

/** The words in one piece of text, each with how sure its least certain letter is. */
async function readText(models: Models, photo: ImageBitmap, box: Box): Promise<Word[]> {
  const scale = READ_HEIGHT / box.height;
  const width = Math.max(16, Math.min(3200, Math.ceil(box.width * scale)));
  const data = pixels(
    (c) => {
      c.translate(width / 2, READ_HEIGHT / 2);
      c.scale(width / box.width, scale);
      c.rotate(-box.angle);
      c.translate(-box.x, -box.y);
      c.drawImage(photo, 0, 0);
    },
    width, READ_HEIGHT, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5],
  );
  const result = await run(models, models.read, data, width, READ_HEIGHT);
  const scores = result.data as Float32Array;
  const [, steps, kinds] = result.dims;

  const [cos, sin] = [Math.cos(box.angle), Math.sin(box.angle)];
  // The box has room around the text; this is about the height of the letters themselves.
  const tall = box.height * 0.6;
  const words: Word[] = [];
  let word: { text: string; from: number; to: number; sure: number } | null = null;
  const finish = () => {
    if (!word) return;
    const [from, to] = [word.from, word.to + 1].map((step) => (step / steps - 0.5) * box.width);
    const middle = box.y + ((from + to) / 2) * sin;
    words.push({ text: word.text, left: box.x + from * cos, right: box.x + to * cos, top: middle - tall / 2, bottom: middle + tall / 2, sure: word.sure });
    word = null;
  };
  let before = 0;
  for (let step = 0; step < steps; step++) {
    let best = 0;
    for (let k = 1; k < kinds; k++) if (scores[step * kinds + k] > scores[step * kinds + best]) best = k;
    // The same letter several steps in a row is one letter.
    if (best !== 0 && best !== before) {
      const letter = models.letters[best] ?? "";
      const sure = scores[step * kinds + best];
      if (!letter.trim()) finish();
      else if (word) word = { text: word.text + letter, from: word.from, to: step, sure: Math.min(word.sure, sure) };
      else word = { text: letter, from: step, to: step, sure };
    }
    before = best;
  }
  finish();
  return words;
}

export async function wordsOn(models: Models, photo: ImageBitmap, onProgress: (done: number, of: number) => void): Promise<Word[]> {
  onProgress(0, 0);
  const boxes = await findText(models, photo);
  const words: Word[] = [];
  for (const [i, box] of boxes.entries()) {
    onProgress(i, boxes.length);
    words.push(...(await readText(models, photo, box)));
  }
  return words;
}
