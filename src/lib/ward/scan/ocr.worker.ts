import * as ort from "onnxruntime-web/wasm";
import { lettersIn, wordsOn, type Models } from "./ocr";
import type { Word } from "./readPatients";

/** Reads photos away from the page, so that it stays responsive. The photo never leaves the device. */

export type Answer = { type: "progress"; done: number; of: number } | { type: "words"; words: Word[] } | { type: "error"; error: string };

const MODELS = "/ocr-models/";

async function load(file: string): Promise<Response> {
  const res = await fetch(MODELS + file);
  if (!res.ok) throw new Error("Couldn't get what's needed to read photos. Try again with a connection.");
  return res;
}

let models: Promise<Models> | null = null;
async function loadModels(): Promise<Models> {
  // More threads need a page that's cut off from others, and then Google's sign-in window doesn't work.
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { wasm: "/ocr/ort-wasm-simd-threaded.wasm" };
  const open = async (file: string) => ort.InferenceSession.create(new Uint8Array(await (await load(file)).arrayBuffer()), { executionProviders: ["wasm"] });
  const [find, read, dictionary] = await Promise.all([
    open("PP-OCRv5_mobile_det_infer.ort"),
    open("en_PP-OCRv5_mobile_rec_infer_int8.ort"),
    load("ppocrv5_en_dict.txt").then((res) => res.text()),
  ]);
  return { Tensor: ort.Tensor, find, read, letters: lettersIn(dictionary) };
}

const answer = (message: Answer) => self.postMessage(message);

self.onmessage = async ({ data: photo }: MessageEvent<ImageBitmap>) => {
  try {
    models ??= loadModels();
    answer({ type: "words", words: await wordsOn(await models, photo, (done, of) => answer({ type: "progress", done, of })) });
  } catch (err) {
    models = null;
    answer({ type: "error", error: err instanceof Error ? err.message : String(err) });
  } finally {
    photo.close();
  }
};
