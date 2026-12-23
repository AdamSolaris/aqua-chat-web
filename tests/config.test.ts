import { readConfig } from '../src/config';
import { onColor } from '../src/theme';

describe('настройки окна', () => {
  it('по умолчанию — светлая тема и наши тексты', () => {
    const c = readConfig('#key=ck_demo_x');
    expect(c).toMatchObject({ key: 'ck_demo_x', theme: 'light', title: 'Чат с поддержкой', accent: null, logo: null });
  });

  it('тема, цвет, логотип только https', () => {
    expect(readConfig('#theme=dark&accent=%23123abc').theme).toBe('dark');
    expect(readConfig('#accent=%23123abc').accent).toBe('#123abc');
    expect(readConfig('#accent=red').accent).toBeNull();
    expect(readConfig('#logo=https%3A%2F%2Fa.ru%2Fl.png').logo).toBe('https://a.ru/l.png');
    expect(readConfig('#logo=javascript%3Aalert(1)').logo).toBeNull();
    expect(readConfig('#theme=evil').theme).toBe('light');
  });

  it('пустой подзаголовок — без подзаголовка', () => {
    expect(readConfig('#subtitle=').subtitle).toBe('');
  });

  it('текст на цвете — контрастный', () => {
    expect(onColor('#2f9e44')).toBe('#ffffff');
    expect(onColor('#ffe066')).toBe('#111418');
  });
});
