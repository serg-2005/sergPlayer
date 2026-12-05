import { describe, expect, it } from 'vitest';
import { sanitizeDescriptionHtml } from '../../src/core/html';

describe('HTML descriptions', () => {
  it('keeps formatting and images but removes active content', () => {
    const clean = sanitizeDescriptionHtml(
      '<font color="palegreen">Привет</font><br><img src="x" onerror="alert(1)"><script>alert(1)</script><iframe src="https://evil"></iframe>',
    );
    expect(clean).toContain('<font color="palegreen">Привет</font>');
    expect(clean).toContain('<br>');
    expect(clean).not.toContain('script');
    expect(clean).not.toContain('onerror');
    expect(clean).not.toContain('iframe');
  });

  it('allows data-URI images used by torrent catalogs', () => {
    const image = 'data:image/gif;base64,R0lGODdhZgAmAOYAABwaHKyOLPTKPNTW1NyuNPzaPLy+vOS+PGxaJOzu7';
    const clean = sanitizeDescriptionHtml(`<img src="${image}" alt="cover">`);
    expect(clean).toContain('data:image/gif;base64,');
  });
});
