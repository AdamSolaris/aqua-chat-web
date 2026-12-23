import { render } from '@testing-library/react';
import { allowedUrl, blocks, decodeServerEntities, Markdown } from '../src/markdown';

describe('разметка ответа', () => {
  it('абзацы и списки', () => {
    expect(blocks('Привет\n\n- раз\n- два\n1. один\n2. два')).toEqual([
      { kind: 'p', text: 'Привет' },
      { kind: 'ul', items: [{ mark: '•', text: 'раз' }, { mark: '•', text: 'два' }] },
      { kind: 'ol', items: [{ mark: '1.', text: 'один' }, { mark: '2.', text: 'два' }] },
    ]);
  });

  it('жирный, ссылки, телефоны; HTML не исполняется', () => {
    const { container } = render(
      <Markdown text={'**Важно**: [сайт](https://niagara74.ru/a). Звоните 8 (351) 123-45-67. &lt;b&gt;нет&lt;/b&gt; [x](javascript:alert(1))'} />,
    );
    expect(container.querySelector('strong')?.textContent).toBe('Важно');
    const links = [...container.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(['https://niagara74.ru/a', 'tel:+73511234567']);
    expect(container.querySelector('b')).toBeNull();
    expect(container.textContent).toContain('<b>нет</b>');
  });

  it('точка в конце адреса — не часть ссылки', () => {
    const { container } = render(<Markdown text="См. https://niagara74.ru/dostavka." />);
    expect(container.querySelector('a')?.getAttribute('href')).toBe('https://niagara74.ru/dostavka');
  });

  it('разрешены только https и tel', () => {
    expect(allowedUrl('https://a.ru')).toBe(true);
    expect(allowedUrl('http://a.ru')).toBe(false);
    expect(allowedUrl('javascript:alert(1)')).toBe(false);
    expect(decodeServerEntities('&amp;lt;')).toBe('&lt;');
  });
});
