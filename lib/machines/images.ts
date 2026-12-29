export const PRIZE_IMAGE_BUCKET = "prize-images";
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export function prizeImageUrl(path: string): string {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${PRIZE_IMAGE_BUCKET}/${path}`;
}
