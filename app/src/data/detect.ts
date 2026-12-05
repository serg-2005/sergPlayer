/**
 * Format sniffing lives in the engine registry now (each engine owns its
 * detector). Only the HLS media-playlist helper remains here: both the M3U
 * parser and the player use it to tell a channel list from a segment list.
 */

export function isStreamPlaylist(text: string): boolean {
  return /^#EXTM3U[\s\S]*#EXT-X-/i.test(text.slice(0, 4096));
}
