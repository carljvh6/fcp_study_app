"use client";

import { doc, type WriteBatch } from "firebase/firestore";
import { getDb, userDoc } from "@/lib/firebase/firestore";
import { putPicture } from "@/lib/picture";
import type { ListId } from "./types";

/**
 * Where the pictures of patient stickers are kept. They're saved in Firestore (which is in
 * Johannesburg), as users/{uid}/wardStickers/{patientId} or firms/{firmId}/stickers/{patientId}, and not
 * in the Storage bucket, which is in the US. A patient's other pictures are in the same place, as
 * {patientId}_{pictureId}.
 */

export const stickerDoc = (list: ListId, patientId: string) =>
  list ? doc(getDb(), "firms", list, "stickers", patientId) : userDoc("wardStickers", patientId);

export const stickerPath = (list: ListId, patientId: string) => stickerDoc(list, patientId).path;

export const putSticker = (batch: WriteBatch, list: ListId, patientId: string, picture: Blob) =>
  putPicture(batch, stickerDoc(list, patientId), picture);

export const removeSticker = (batch: WriteBatch, list: ListId, patientId: string) => batch.delete(stickerDoc(list, patientId));

export const patientPictureDoc = (list: ListId, patientId: string, pictureId: string) => stickerDoc(list, `${patientId}_${pictureId}`);
export const patientPicturePath = (list: ListId, patientId: string, pictureId: string) => patientPictureDoc(list, patientId, pictureId).path;
