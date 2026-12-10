/** Static product education only; never grant public access by media extension. */
export const HOME_FILM = {
  desktop: "/films/field-to-shop.mp4",
  phone: "/films/field-to-shop-phone.mp4",
  poster: "/films/field-to-shop.webp",
  phonePoster: "/films/field-to-shop-phone.webp",
} as const;

export const NAVIGATION_FILM = {
  video: "/films/navigate-vantage.mp4",
  captions: "/films/navigate-vantage.en.vtt",
  poster: "/films/navigate-vantage.webp",
} as const;

export const PUBLIC_PRODUCT_FILM_FILES = [HOME_FILM.desktop, HOME_FILM.phone, NAVIGATION_FILM.video, NAVIGATION_FILM.captions] as const;
