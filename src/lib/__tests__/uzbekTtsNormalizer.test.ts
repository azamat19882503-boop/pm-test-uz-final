import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  normalizeUzbekTextForTts,
  numberToUzbekWords,
} from '../../../server/uzbekTtsNormalizer.ts';

describe('uzbekTtsNormalizer', () => {
  it('converts integers and decimals from 0 to 1,000,000 to Uzbek words', () => {
    assert.equal(numberToUzbekWords(0), 'nol');
    assert.equal(numberToUzbekWords(5), 'besh');
    assert.equal(numberToUzbekWords(9), 'to‘qqiz');
    assert.equal(numberToUzbekWords(14), 'o‘n to‘rt');
    assert.equal(numberToUzbekWords(46), 'qirq olti');
    assert.equal(numberToUzbekWords(100), 'yuz');
    assert.equal(numberToUzbekWords(205), 'ikki yuz besh');
    assert.equal(numberToUzbekWords(1000), 'ming');
    assert.equal(numberToUzbekWords(1450), 'ming to‘rt yuz ellik');
    assert.equal(numberToUzbekWords(12500), 'o‘n ikki ming besh yuz');
    assert.equal(
      numberToUzbekWords(999999),
      'to‘qqiz yuz to‘qson to‘qqiz ming to‘qqiz yuz to‘qson to‘qqiz',
    );
    assert.equal(numberToUzbekWords(1_000_000), 'bir million');
    assert.equal(numberToUzbekWords(3.5), 'uch butun o‘ndan besh');
    assert.equal(numberToUzbekWords(0.25), 'nol butun yuzdan yigirma besh');
    assert.equal(numberToUzbekWords(1.05), 'bir butun yuzdan besh');
  });

  it('converts percentages into natural Uzbek spoken words', () => {
    assert.equal(normalizeUzbekTextForTts('Javob 100% aniq!'), 'Javob yuz foiz aniq!');
    assert.equal(
      normalizeUzbekTextForTts('50% chegirma va 17% qism'),
      'ellik foiz chegirma va o‘n yetti foiz qism',
    );
  });

  it('normalizes mixed apostrophes for Uzbek o‘, g‘, and tutuq belgisi', () => {
    assert.equal(
      normalizeUzbekTextForTts("O`quvchi to'g'ri ma'no topdi va gʻalaba qozondi."),
      'O‘quvchi to‘g‘ri ma’no topdi va g‘alaba qozondi.',
    );
    assert.equal(
      normalizeUzbekTextForTts("Qo'shish va bo'lish amali"),
      'Qo‘shish va bo‘lish amali',
    );
  });

  it('expands math symbols, numbers, and measurement units for 3-4 grade kids', () => {
    assert.equal(
      normalizeUzbekTextForTts('14 - 5 = 9 sm'),
      'o‘n to‘rt ayiruv besh teng to‘qqiz santimetr',
    );
    assert.equal(
      normalizeUzbekTextForTts('10 − 3 − 2 = 5'),
      'o‘n ayiruv uch ayiruv ikki teng besh',
    );
    assert.equal(
      normalizeUzbekTextForTts('5 m - 2 m = 3 m'),
      'besh metr ayiruv ikki metr teng uch metr',
    );
    assert.equal(
      normalizeUzbekTextForTts('3 × 4 = 12 sm²'),
      'uch ko‘paytiruv to‘rt teng o‘n ikki kvadrat santimetr',
    );
    assert.equal(
      normalizeUzbekTextForTts('6 * 7 = 42 kg'),
      'olti ko‘paytiruv yetti teng qirq ikki kilogramm',
    );
    assert.equal(
      normalizeUzbekTextForTts('20 ÷ 4 = 5 l'),
      'yigirma bo‘luv to‘rt teng besh litr',
    );
    assert.equal(
      normalizeUzbekTextForTts('12 / 3 = 4 g'),
      'o‘n ikki bo‘luv uch teng to‘rt gramm',
    );
    assert.equal(
      normalizeUzbekTextForTts('2 km, 3 soat, 15 daq, 30 s'),
      'ikki kilometr, uch soat, o‘n besh daqiqa, o‘ttiz soniya',
    );
    assert.equal(
      normalizeUzbekTextForTts('3,5 m + 1,5 m = 5 m'),
      'uch butun o‘ndan besh metr qo‘shuv bir butun o‘ndan besh metr teng besh metr',
    );
    assert.equal(
      normalizeUzbekTextForTts('100% -> 50%'),
      'yuz foiz, demak, ellik foiz',
    );
    assert.equal(
      normalizeUzbekTextForTts('3-4-sinf va 4-sinf'),
      'uch va to‘rtinchi sinf va to‘rtinchi sinf',
    );
  });

  it('strips markdown formatting and emojis cleanly', () => {
    assert.equal(
      normalizeUzbekTextForTts('**1)** Avval `12 + 8` ni toping 😊\n- Keyin 2 ga bo‘ling.'),
      'birinchi: Avval o‘n ikki qo‘shuv sakkiz ni toping. Keyin ikki ga bo‘ling.',
    );
  });

  it('truncates long text at a sentence boundary when possible', () => {
    const longText = 'Birinchi gap bu yerda. Ikkinchi gap ham juda yaxshi tushuntirilgan. Uchinchi gap esa juda uzun bo‘lib ketadi.';
    const out = normalizeUzbekTextForTts(longText, 70);
    assert.equal(out, 'Birinchi gap bu yerda. Ikkinchi gap ham juda yaxshi tushuntirilgan.');
  });
});
