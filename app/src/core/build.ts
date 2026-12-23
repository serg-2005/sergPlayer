/** Store build: the package ships as an empty shell — no test playlists, no
 *  demo sources, no bundled parsers (those are installed privately). */
export const STORE_BUILD = import.meta.env.VITE_STORE === '1';
/** Full release build: ships embedded modules and opens on the public catalog Home showcase. */
export const FULL_BUILD = import.meta.env.VITE_FULL === '1';
/** Home showcase ("Главная") is enabled in dev/home and --full builds, omitted in empty store/--clean shells. */
export const SHOW_HOME = !STORE_BUILD || FULL_BUILD;
/** Empty store/--clean shell without external self-update checks or remote diagnostic reporting. */
export const STORE_SHELL = STORE_BUILD && !FULL_BUILD;
