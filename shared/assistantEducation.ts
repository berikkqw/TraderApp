import type { Language } from './settings.js';
import { courses, glossary } from './strategyEducation.js';
import { referenceTerms } from './tradingKnowledge.js';

/** The same authored definitions shown in the strategy course, not model-invented expansions. */
export function assistantEducation(question:string,language:Language) {
  const tokens=new Set(question.toLowerCase().replace(/\bict\s+2\b/g,'ict2').match(/[a-z]+[0-9]*/g)??[]);
  const matched=referenceTerms(question,language);
  return {
    source:'TraderApp strategy mini-course; educational definitions, not current signals',
    glossary:matched.length?matched:glossary.map(([term,definitions])=>({term,definition:definitions[language]})),
    lessons:Object.entries(courses).filter(([id])=>tokens.has(id)).slice(0,2).map(([id,course])=>({
      id,title:course.title[language],intro:course.intro[language],steps:course.steps.map(step=>step[language]),invalidation:course.invalidation[language],
    })),
  };
}
