import { TradingGlossary } from './TradingGlossary';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BookOpen, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button, Card } from '../../components/ui';
import { strategyRuleText, type Strategy } from '../../../shared/strategies';
import { CourseDiagram } from './CourseDiagram';
import { courseFor, courses, courseUi as ui } from '../../../shared/strategyEducation';

export function StrategyCourse({ strategy }: { strategy: Strategy }) {
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage === 'kk' ? 'kk' : i18n.resolvedLanguage === 'en' ? 'en' : 'ru';
  const [step, setStep] = useState(0);
  const [answer, setAnswer] = useState<number | null>(null);
  const id = courseFor(strategy), course = courses[id];
  return <Card className="p-5 sm:p-6" data-testid="strategy-course">
    <header className="mb-4 flex items-center justify-between gap-4"><h3 className="flex items-center gap-2 text-base font-semibold"><BookOpen size={18}/>{ui.title[language]}</h3><span className="font-mono text-xs text-muted">{step + 1} / 4</span></header>
    <div role="tablist" aria-label={ui.title[language]} className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {ui.tabs.map((label, index) => <Button key={index} id={`course-tab-${index}`} type="button" role="tab" tabIndex={step === index ? 0 : -1} aria-selected={step === index} aria-controls="course-panel" className={`!rounded-xl !px-3 !py-2 text-xs ${step === index ? 'bg-foreground text-canvas' : 'text-muted'}`} onClick={() => setStep(index)} onKeyDown={event => {
        const next = event.key === 'ArrowRight' ? (index + 1) % 4 : event.key === 'ArrowLeft' ? (index + 3) % 4 : event.key === 'Home' ? 0 : event.key === 'End' ? 3 : null;
        if (next === null) return;
        event.preventDefault(); setStep(next);
        event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
      }}>{label[language]}</Button>)}
    </div>
    <div id="course-panel" role="tabpanel" aria-labelledby={`course-tab-${step}`} className="space-y-4" data-course-step={step}>
      {step === 0 && <>
        <h4 className="text-lg font-semibold">{course.title[language]}</h4>
        <p className="text-sm leading-7 text-secondary">{course.intro[language]}</p>
        <CourseDiagram kind={id} label={`${course.title[language]}. ${ui.illustration[language]}`}/>
        <p className="text-[11px] leading-5 text-muted">{ui.illustration[language]}</p>
        <TradingGlossary language={language}/>
      </>}
      {step === 1 && <>
        <CourseDiagram kind={id} label={`${course.title[language]}. ${ui.illustration[language]}`}/>
        <p className="text-[11px] text-muted">{ui.illustration[language]}</p>
        <h4 className="font-semibold">{ui.steps[language]}</h4>
        <ol className="grid gap-3 sm:grid-cols-2">{course.steps.map((text, index) => <li key={index} className="rounded-xl border border-line p-3 text-sm leading-6">{text[language]}</li>)}</ol>
        <div className="rounded-xl border border-loss/25 bg-loss/5 p-4"><h5 className="text-sm font-semibold">{ui.invalidation[language]}</h5><p className="mt-2 text-xs leading-6 text-secondary">{course.invalidation[language]}</p></div>
        <details className="text-xs"><summary className="cursor-pointer font-semibold">{ui.model[language]}</summary><p className="mt-2 leading-6 text-muted">{course.model[language]}</p></details>
      </>}
      {step === 2 && <>
        <h4 className="font-semibold">{ui.riskTitle[language]}</h4>
        <CourseDiagram kind="risk" label={ui.riskText[language]}/>
        <p className="text-sm leading-7">{ui.riskText[language]}</p>
        <p className="text-xs leading-6 text-muted">{ui.sizing[language]}</p>
      </>}
      {step === 3 && <>
        <h4 className="font-semibold">{ui.quiz[language]}</h4><p className="text-sm">{ui.question[language]}</p>
        <div className="grid gap-2">{ui.answers.map((text, index) => <Button key={index} aria-pressed={answer === index} className={`justify-start !rounded-xl text-left text-sm ${answer === index ? 'border-foreground' : ''}`} onClick={() => setAnswer(index)}>{text[language]}</Button>)}</div>
        {answer !== null && <p role="status" className="rounded-xl border border-line p-3 text-sm">{(answer === 1 ? ui.correct : ui.incorrect)[language]}</p>}
        <p className="text-sm leading-7 text-secondary">{ui.practice[language]}</p>
        <h5 className="text-sm font-semibold">{ui.rules[language]}</h5>
        {strategy.rules.length ? <ul className="space-y-2">{strategy.rules.map(rule => <li key={rule.id} className="rounded-lg border border-line p-3 text-xs leading-6">{strategyRuleText(rule, language)}</li>)}</ul> : <p className="text-sm text-muted">{ui.noRules[language]}</p>}
      </>}
    </div>
    <footer className="mt-5 space-y-4 border-t border-line pt-4">
      <div className="flex justify-between gap-3"><Button disabled={step === 0} onClick={() => setStep(step - 1)}><ChevronLeft size={16}/>{ui.previous[language]}</Button><Button disabled={step === 3} onClick={() => setStep(step + 1)}>{ui.next[language]}<ChevronRight size={16}/></Button></div>
      <p className="text-[11px] leading-5 text-muted">{ui.caution[language]}</p>
      <details className="text-[11px] text-muted"><summary className="cursor-pointer">{ui.sources[language]}</summary><div className="mt-2 flex flex-wrap gap-4"><a className="underline" href="https://www.cmegroup.com/education/courses/technical-analysis/support-and-resistance" target="_blank" rel="noreferrer">CME · Support & Resistance</a><a className="underline" href="https://www.cmegroup.com/education/courses/trade-and-risk-management/proper-position-size" target="_blank" rel="noreferrer">CME · Position Size</a></div></details>
    </footer>
  </Card>;
}
