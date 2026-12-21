export type NavCommand =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'ok'
  | 'long-ok'
  | 'back'
  | 'exit'
  | 'menu'
  | 'info'
  | 'play'
  | 'pause'
  | 'playpause'
  | 'stop'
  | 'rew'
  | 'ff'
  | 'chup'
  | 'chdown'
  | 'red'
  | 'green'
  | 'yellow'
  | 'blue'
  | 'digit1'
  | 'digit2'
  | 'digit3'
  | 'digit4'
  | 'digit5'
  | 'digit6'
  | 'digit7'
  | 'digit8'
  | 'digit9';

/**
 * Maps browser and webOS/Tizen remote key codes to semantic commands.
 * webOS: arrows 37-40, OK 13, Back 461, colour keys 403-406,
 * media 415/19/412/417/427, channel/page 33/34.
 */
export function eventToCommand(event: KeyboardEvent): NavCommand | null {
  const code = event.keyCode;
  switch (code) {
    case 37:
      return 'left';
    case 38:
      return 'up';
    case 39:
      return 'right';
    case 40:
      return 'down';
    case 13:
      return 'ok';
    case 461:
    case 10009:
    case 27:
    case 8:
      return 'back';
    case 33:
      return 'chup';
    case 34:
      return 'chdown';
    case 415:
    case 10252:
      return 'play';
    case 19:
      return 'pause';
    case 179:
      return 'playpause';
    case 427:
      return 'stop';
    case 412:
      return 'rew';
    case 417:
      return 'ff';
    case 403:
      return 'red';
    case 404:
      return 'green';
    case 405:
      return 'yellow';
    case 406:
      return 'blue';
    case 457:
    case 36:
    case 93:
      return 'info';
    case 120:
      return 'menu';
    default:
      break;
  }
  if (code >= 49 && code <= 57) {
    return `digit${code - 48}` as NavCommand;
  }
  if (code >= 97 && code <= 105) {
    return `digit${code - 96}` as NavCommand;
  }
  if (event.key >= '1' && event.key <= '9') {
    return `digit${event.key}` as NavCommand;
  }
  switch (event.key) {
    case 'ArrowLeft':
      return 'left';
    case 'ArrowUp':
      return 'up';
    case 'ArrowRight':
      return 'right';
    case 'ArrowDown':
      return 'down';
    case 'Enter':
      return 'ok';
    case 'Escape':
      return 'back';
    case 'Backspace':
      return 'back';
    case 'MediaPlay':
      return 'play';
    case 'MediaPause':
      return 'pause';
    case 'MediaPlayPause':
      return 'playpause';
    case 'MediaStop':
      return 'stop';
    case 'MediaRewind':
      return 'rew';
    case 'MediaFastForward':
      return 'ff';
    case 'Info':
      return 'info';
    case 'ContextMenu':
      return 'menu';
    case 'F1':
      return 'red';
    case 'F2':
      return 'green';
    case 'F3':
      return 'yellow';
    case 'F4':
      return 'blue';
    default:
      return null;
  }
}
