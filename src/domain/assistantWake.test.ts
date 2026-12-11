import {describe,it,expect} from 'vitest';
import {wakeCommand,SpeechBoundary} from './assistantWake';
describe('name addressed speech',()=>{
  it('recognizes the greeting produced by local speech without matching an embedded name',()=>{
    expect(wakeCommand('Hello Kaito. Please add a note.','Kaito')).toBe('Please add a note.');
    expect(wakeCommand('Hi Kaito, open calendar','Kaito')).toBe('open calendar');
    expect(wakeCommand('Hello, I saw Kaito today','Kaito')).toBeNull();
  });
  it.each([['Кайто, бүгінге жоспар жаз','Kaito','бүгінге жоспар жаз'],['Hey Kaito: open calendar','Kaito','open calendar'],['Кайто','Кайто',''],['Мен Кайто туралы айттым','Кайто',null],['Кайтоликвид','Кайто',null],['Альфа Трейдер, сақта','Альфа Трейдер','сақта'],['сақта','Кайто',null],['Кайто сақта','',null]])('routes %s by a complete name',(text,name,expected)=>{expect(wakeCommand(text,name)).toBe(expected);});
  it('does not transcribe silence; finishes only after speech then a pause',()=>{
    const boundary=new SpeechBoundary();expect(boundary.update(0,10000)).toBe('wait');expect(boundary.hasSpeech).toBe(false);
    expect(boundary.update(.05,11000)).toBe('wait');expect(boundary.hasSpeech).toBe(true);
    expect(boundary.update(.02,12000)).toBe('wait');expect(boundary.update(0,13000)).toBe('wait');expect(boundary.update(0,13400)).toBe('finish');
  });
});
