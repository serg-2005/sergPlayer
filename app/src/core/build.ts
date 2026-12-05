/** Store build: the package ships as an empty shell — no test playlists, no
 *  demo sources, no bundled parsers (those are installed privately). */
export const STORE_BUILD = import.meta.env.VITE_STORE === '1';
