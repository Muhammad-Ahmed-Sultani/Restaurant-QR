// Helpers for the public "menu-images" bucket. Files live in {restaurant_id}/.
export const MENU_IMAGES_BUCKET = "menu-images";

function publicPrefix(supabaseUrl: string, restaurantId: string): string {
  return `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/${MENU_IMAGES_BUCKET}/${restaurantId}/`;
}

// Is this URL a file in this restaurant's folder of the bucket?
export function isOwnImageUrl(url: string, supabaseUrl: string, restaurantId: string): boolean {
  const prefix = publicPrefix(supabaseUrl, restaurantId);
  return url.startsWith(prefix) && url.length > prefix.length && !url.slice(prefix.length).includes("/");
}

// Storage object path ("{restaurant_id}/file.webp") for one of our public URLs, else null.
export function storagePathFromUrl(
  url: string | null | undefined,
  supabaseUrl: string,
  restaurantId: string,
): string | null {
  if (!url || !isOwnImageUrl(url, supabaseUrl, restaurantId)) return null;
  return `${restaurantId}/${url.slice(publicPrefix(supabaseUrl, restaurantId).length)}`;
}
