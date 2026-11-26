import { z } from "zod";

/**
 * Reconstruction request contract.
 *
 * Photographs arrive as base64 because a route handler has no access to the
 * browser's IndexedDB. They are never written anywhere: the bytes go straight
 * into the model request and out of memory with the response.
 */

export const MAX_PHOTOS = 12;
/** Per-photograph ceiling before the model call. The client downsizes to 2048 px. */
export const MAX_PHOTO_BYTES = 12 * 1024 * 1024;
/** Total decoded payload ceiling, so a oversized request cannot pin memory. */
export const MAX_TOTAL_BYTES = 40 * 1024 * 1024;

/** Formats Gemini accepts as inline data. The client always emits JPEG. */
export const ACCEPTED_MIME = ["image/jpeg", "image/png", "image/webp"] as const;

const PhotoInput = z.object({
  /** Base64 payload, with or without a `data:` prefix. */
  data: z.string().min(1),
  mime: z.string(),
  name: z.string().max(120).optional(),
});

export const ReconstructRequest = z.object({
  photos: z.array(PhotoInput).min(1, "Send at least one photograph.").max(MAX_PHOTOS, `Send at most ${MAX_PHOTOS} photographs.`),
  name: z.string().min(1).max(80).optional(),
  /** Free text from the user, e.g. "a two-bedroom flat above a shop". */
  hint: z.string().max(400).optional(),
});

export type ReconstructRequest = z.infer<typeof ReconstructRequest>;

export type NormalisedPhoto = { data: string; mime: string; name: string };
export type NormaliseResult =
  | { ok: true; photos: NormalisedPhoto[]; totalBytes: number }
  | { ok: false; error: string };

const BASE64 = /^[A-Za-z0-9+/=\s]+$/;

/** Strip a data URL prefix and validate the payload without buffering it twice. */
export function normalisePhotos(input: unknown): NormaliseResult {
  const parsed = ReconstructRequest.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ") };
  }

  const photos: NormalisedPhoto[] = [];
  let totalBytes = 0;

  for (let index = 0; index < parsed.data.photos.length; index += 1) {
    const photo = parsed.data.photos[index];
    const mime = photo.mime.toLowerCase();
    if (!ACCEPTED_MIME.includes(mime as (typeof ACCEPTED_MIME)[number])) {
      return { ok: false, error: `photograph ${index + 1}: unsupported format "${photo.mime}". Send JPEG, PNG or WebP.` };
    }

    // Tolerate a `data:image/jpeg;base64,` prefix from a sloppy client.
    const comma = photo.data.indexOf(",");
    const raw = photo.data.startsWith("data:") && comma > -1 ? photo.data.slice(comma + 1) : photo.data;
    if (!BASE64.test(raw)) {
      return { ok: false, error: `photograph ${index + 1}: payload is not valid base64.` };
    }

    const bytes = Math.floor((raw.length * 3) / 4);
    if (bytes > MAX_PHOTO_BYTES) {
      return {
        ok: false,
        error: `photograph ${index + 1}: about ${Math.round(bytes / 1024 / 1024)} MB, over the ${Math.round(
          MAX_PHOTO_BYTES / 1024 / 1024
        )} MB limit.`,
      };
    }

    totalBytes += bytes;
    if (totalBytes > MAX_TOTAL_BYTES) {
      return { ok: false, error: "That set of photographs is too large to send in one request." };
    }

    photos.push({ data: raw, mime, name: photo.name ?? `Photograph ${index + 1}` });
  }

  return { ok: true, photos, totalBytes };
}
