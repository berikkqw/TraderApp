import { createInstance } from 'i18next';
import { createElement } from 'react';
import { I18nextProvider } from 'react-i18next';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ru from '../../i18n/ru.json';
import kk from '../../i18n/kk.json';
import { AnalysisPercentage } from './AnalysisMetrics';

describe('analysis percentage evidence labels', () => {
  it.each(['ru', 'kk'] as const)('keeps sample size and confidence adjacent to percentages in %s', async language => {
    const i18n = createInstance();
    await i18n.init({ lng: language, fallbackLng: false, resources: { ru: { translation: ru }, kk: { translation: kk } } });
    const markup = renderToStaticMarkup(createElement(I18nextProvider, { i18n }, createElement(AnalysisPercentage, { value: 64.2, sampleSize: 43, confidence: 'medium' })));
    expect(markup).toContain('64,2%');
    expect(markup).toContain('n=43');
    expect(markup).toContain(language === 'ru' ? ru.analysis.confidence.medium : kk.analysis.confidence.medium);
  });
  it('does not invent a percentage without a cohort', async () => {
    const i18n = createInstance();
    await i18n.init({ lng: 'ru', resources: { ru: { translation: ru } } });
    const markup = renderToStaticMarkup(createElement(I18nextProvider, { i18n }, createElement(AnalysisPercentage, { value: null, sampleSize: 0, confidence: 'low' })));
    expect(markup).not.toContain('%');
    expect(markup).toContain('n=0');
    expect(markup).toContain('—');
  });
});
