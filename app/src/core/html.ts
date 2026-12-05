import DOMPurify from 'dompurify';

const ALLOWED_TAGS = [
  'a',
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'small',
  'big',
  'sub',
  'sup',
  'br',
  'p',
  'div',
  'span',
  'font',
  'center',
  'hr',
  'ul',
  'ol',
  'li',
  'table',
  'thead',
  'tbody',
  'tr',
  'td',
  'th',
  'img',
];

const ALLOWED_ATTR = ['href', 'src', 'alt', 'title', 'color', 'size', 'face', 'align', 'width', 'height', 'style'];

/**
 * Catalog descriptions are third-party HTML. Keep formatting and images, but
 * strip scripts, event handlers, forms, frames and active content.
 */
export function sanitizeDescriptionHtml(html: string): string {
  if (!html) return '';
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    ADD_DATA_URI_TAGS: ['img'],
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'video', 'audio', 'source', 'link', 'meta', 'svg', 'math'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus'],
  });
}


/** Titles may contain legacy inline colour markup, never links or images. */
export function sanitizeNameHtml(html: string): string {
  if (!html) return '';
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['b', 'strong', 'i', 'em', 'u', 's', 'small', 'big', 'span', 'font', 'br'],
    ALLOWED_ATTR: ['color', 'size', 'face', 'style'],
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'video', 'audio', 'source', 'link', 'meta', 'svg', 'math', 'img', 'a'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'href', 'src'],
  });
}
