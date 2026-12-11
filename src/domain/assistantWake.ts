const letters: Record<string,string> = {а:'a',ә:'a',б:'b',в:'v',г:'g',ғ:'g',д:'d',е:'e',ё:'yo',ж:'zh',з:'z',и:'i',й:'i',к:'k',қ:'k',л:'l',м:'m',н:'n',ң:'n',о:'o',ө:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ұ:'u',ү:'u',ф:'f',х:'h',һ:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sh',ы:'y',і:'i',э:'e',ю:'yu',я:'ya',ь:'',ъ:''};
const normalize=(text:string)=>Array.from(text.toLowerCase().normalize('NFKC')).map(c=>letters[c]??c).join('').replace(/y/g,'i');
/** Require the whole configured name at the beginning; never wake from a substring in a sentence. */
export function wakeCommand(text:string,name:string):string|null {
  const words=[...text.matchAll(/[\p{L}\p{N}]+/gu)], names=name.match(/[\p{L}\p{N}]+/gu)??[];
  if(!names.length||!words.length)return null;
  let offset=0;
  if(['hey','hello','hi','эй','сәлем','привет'].includes(words[0][0].toLowerCase()))offset=1;
  if(names.some((w,i)=>normalize(w)!==normalize(words[offset+i]?.[0]??'')))return null;
  const last=words[offset+names.length-1];
  return text.slice(last.index!+last[0].length).replace(/^[\s,.:;!?—-]+/u,'').trim();
}
export class SpeechBoundary {
  private started:number|null=null;
  private lastSound=0;
  update(rms:number,at:number):'wait'|'finish' {
    if(rms>.018){this.started??=at;this.lastSound=at;}
    return this.started!==null&&at-this.started>500&&at-this.lastSound>=1400?'finish':'wait';
  }
  get hasSpeech(){return this.started!==null;}
}
