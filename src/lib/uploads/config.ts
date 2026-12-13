import { firebaseConfig } from "@/lib/firebase/config";

/** Files go to uploads/{uid}/{uploadId}/{original file name}. */
export const UPLOADS_FOLDER = "uploads";

/** The main bucket (fcp-study-app.firebasestorage.app). */
export const MAIN_BUCKET = firebaseConfig.storageBucket;

/**
 * Where uploads ticked "Contains PII" are stored.
 *
 * TODO(POPIA): PII uploads should live in a separate bucket in Johannesburg (africa-south1),
 * which doesn't exist yet. Once it's created (and storage.rules are deployed to it too), set its
 * name here, e.g. "fcp-study-app-pii". Until then they go to the main bucket like everything else,
 * and each upload records which bucket it's in, so older ones keep opening after the switch.
 */
export const PII_UPLOADS_BUCKET: string = MAIN_BUCKET;

export const bucketFor = (containsPii: boolean) => (containsPii ? PII_UPLOADS_BUCKET : MAIN_BUCKET);
