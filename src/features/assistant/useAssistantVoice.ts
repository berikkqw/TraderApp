import { SpeechBoundary } from '../../domain/assistantWake';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AssistantPersonalization } from '../../../shared/assistantPersonalization';
import { MAX_RECORDING_BYTES, MAX_RECORDING_SECONDS } from '../../../shared/assistantPersonalization';
import { useAssistant } from '../../store/assistant';

export function useAssistantVoice(settings: AssistantPersonalization, language: string, onTranscript: (text: string, handsFree: boolean) => void) {
  const [phase, setPhase] = useState<'idle' | 'permission' | 'recording' | 'transcribing'>('idle');
  const [seconds, setSeconds] = useState(0), [error, setError] = useState('');
  const [speaking, setSpeaking] = useState(false), [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]), [level, setLevel] = useState(0);
  const [deviceId, setDeviceId] = useState(() => { try { return localStorage.getItem('assistant.microphone') ?? ''; } catch { return ''; } });
  const selectDevice = (id: string) => { setDeviceId(id); try { localStorage.setItem('assistant.microphone', id); } catch { /* Session-only selection still works. */ } };
  const updateDevices = useCallback(async () => {
    try { setDevices((await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput')); } catch { /* Permission/errors are reported by recording. */ }
  }, []);
  const mic = useRef<{ recorder: MediaRecorder; stream: MediaStream; timer: number; context?:AudioContext; automatic:boolean } | null>(null);
  const generation = useRef(0), speechGeneration = useRef(0), speechTimer = useRef<number | undefined>(undefined);
  const pending = useRef(false), ownsBusy = useRef(false), transcript = useRef(onTranscript); transcript.current = onTranscript;
  const stopSpeaking = useCallback(() => { speechGeneration.current++; clearTimeout(speechTimer.current); window.speechSynthesis?.cancel(); setSpeaking(false); }, []);
  const stopRecording = useCallback((discard = false) => {
    setLevel(0);
    if (discard) { generation.current++; setPhase('idle'); }
    const current = mic.current;
    if (current) { clearInterval(current.timer); void current.context?.close().catch(()=>{}); if (current.recorder.state !== 'inactive') current.recorder.stop(); current.stream.getTracks().forEach(track => track.stop()); mic.current = null; }
    if (discard && pending.current) void window.desktop.invoke('assistant:cancel', undefined).catch(() => {});
    if (discard && ownsBusy.current && !pending.current) { ownsBusy.current = false; useAssistant.setState({ busy: false }); }
  }, []);
  useEffect(() => {
    const update = () => setVoices(window.speechSynthesis?.getVoices().filter(v => v.localService) ?? []);
    update(); window.speechSynthesis?.addEventListener('voiceschanged', update);
    // Native permission dialogs blur the window: never cancel a pending grant.
    const blur = () => { if (mic.current && !mic.current.automatic) stopRecording(); };
    window.addEventListener('blur', blur);
    void updateDevices(); navigator.mediaDevices?.addEventListener('devicechange', updateDevices);
    return () => { navigator.mediaDevices?.removeEventListener('devicechange', updateDevices); window.speechSynthesis?.removeEventListener('voiceschanged', update); window.removeEventListener('blur', blur); stopRecording(true); stopSpeaking(); };
  }, [stopRecording, stopSpeaking, updateDevices]);
  const speak = useCallback((text: string, preferences = settings) => {
    stopSpeaking(); setError('');
    const voice = preferences.voiceURI ? voices.find(v => v.voiceURI === preferences.voiceURI) : voices.find(v => v.lang.toLowerCase().startsWith(language));
    if (!voice || !window.speechSynthesis || !window.SpeechSynthesisUtterance) { setError('noVoice'); return; }
    const chunks = text.match(/[\s\S]{1,220}(?:\s|$)|[\s\S]{1,220}/g) ?? [];
    const id = speechGeneration.current; let index = 0;
    const next = () => {
      if (id !== speechGeneration.current) return;
      const part = chunks[index++]; if (!part) { setSpeaking(false); return; }
      const utterance = new SpeechSynthesisUtterance(part); utterance.voice = voice; utterance.lang = voice.lang;
      utterance.rate = preferences.rate; utterance.pitch = preferences.pitch; utterance.volume = preferences.volume;
      utterance.onend = () => { clearTimeout(speechTimer.current); next(); };
      utterance.onerror = () => { if (id === speechGeneration.current) { stopSpeaking(); setError('playbackError'); } };
      speechTimer.current = window.setTimeout(() => { if (id === speechGeneration.current) { stopSpeaking(); setError('playbackError'); } }, 60000);
      try { window.speechSynthesis.speak(utterance); } catch { stopSpeaking(); setError('playbackError'); }
    };
    setSpeaking(true); next();
  }, [settings, language, voices, stopSpeaking]);
  const startRecording = async (automatic = false) => {
    if (phase !== 'idle' || mic.current || ownsBusy.current || pending.current || useAssistant.getState().busy) return;
    stopSpeaking(); setError('');
    if (settings.speechProvider === 'openai' && !useAssistant.getState().state?.settings.hasKey) { setError('voiceSetup'); return; }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder || !MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) { setError('unsupported'); return; }
    const id = ++generation.current; setPhase('permission'); ownsBusy.current = true; useAssistant.setState({ busy: true });
    try {
      const allowed = await window.desktop.invoke('assistant:microphone', undefined);
      if (id !== generation.current) return;
      if (!allowed) { stopRecording(true); setError('denied'); return; }
      await useAssistant.getState().load();
      if (id !== generation.current) return;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { ...(deviceId ? { deviceId: { exact: deviceId } } : {}), echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
      if (id !== generation.current) { stream.getTracks().forEach(t => t.stop()); return; }
      void updateDevices();
      let recorder: MediaRecorder;
      try { recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 64000 }); }
      catch (e) { stream.getTracks().forEach(t => t.stop()); throw e; }
      const chunks: Blob[] = []; let size = 0, hasInput = false;
      const boundary = new SpeechBoundary(); let audioContext:AudioContext|undefined, analyser:AnalyserNode|undefined;
      {
        try{audioContext=new AudioContext();await audioContext.resume();analyser=audioContext.createAnalyser();analyser.fftSize=1024;audioContext.createMediaStreamSource(stream).connect(analyser);}
        catch(e){stream.getTracks().forEach(t=>t.stop());void audioContext?.close().catch(()=>{});throw e;}
        if(id!==generation.current){stream.getTracks().forEach(t=>t.stop());void audioContext.close().catch(()=>{});return;}
      }
      recorder.ondataavailable = e => {
        if (id !== generation.current) return;
        size += e.data.size; if (size > MAX_RECORDING_BYTES) { setError('tooLong'); stopRecording(true); return; }
        if (e.data.size) chunks.push(e.data);
      };
      recorder.onerror = () => { setError('micError'); stopRecording(true); };
      recorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        void audioContext?.close().catch(()=>{});
        if (mic.current?.recorder === recorder) { clearInterval(mic.current.timer); mic.current = null; }
        if (id !== generation.current) return;
        if (automatic && !boundary.hasSpeech) { setPhase('idle'); ownsBusy.current=false; useAssistant.setState({busy:false}); return; }
        if (!hasInput) { setError('noSignal'); setPhase('idle'); ownsBusy.current=false; useAssistant.setState({busy:false}); return; }
        if (!chunks.length) { setError('emptyAudio'); setPhase('idle'); ownsBusy.current = false; useAssistant.setState({ busy: false }); return; }
        setPhase('transcribing'); pending.current = true;
        useAssistant.setState({ busy: true });
        void (async () => {
          let recognized:string|null=null;
          try {
            const audio = new Uint8Array(await new Blob(chunks, { type: 'audio/webm' }).arrayBuffer());
            if (id !== generation.current) return;
            const r = await window.desktop.invoke('assistant:transcribe', { audio, mimeType: 'audio/webm' });
            if (id !== generation.current) return;
            if (r.ok) { recognized=r.value.text; if(!recognized.trim()&&!automatic)setError('noSpeech'); } else setError(`api.${r.error}`);
          } catch { if (id === generation.current) setError('micError'); }
          finally { pending.current = false; ownsBusy.current = false; useAssistant.setState({ busy: false }); if (id === generation.current) { setPhase('idle'); if(recognized)transcript.current(recognized,automatic); } }
        })();
      };
      const started = Date.now(); setSeconds(0);
      const samples=new Float32Array(1024);
      const timer = window.setInterval(() => {
        const elapsed=Math.floor((Date.now()-started)/1000);setSeconds(elapsed);
        if(analyser){analyser.getFloatTimeDomainData(samples);const rms=Math.sqrt(samples.reduce((sum,v)=>sum+v*v,0)/samples.length);if(rms>.001)hasInput=true;setLevel(Math.min(1,rms*8));const ended=boundary.update(rms,Date.now())==='finish';if(automatic&&ended){stopRecording();return;}}
        if(elapsed>=MAX_RECORDING_SECONDS)stopRecording();
      },100);
      mic.current = { recorder, stream, timer, context:audioContext, automatic }; recorder.start(250); setPhase('recording');
    } catch (e) { if (id !== generation.current) return; stopRecording(true); const name = e instanceof Error ? e.name : ''; setError(name === 'NotAllowedError' ? 'denied' : ['NotFoundError','OverconstrainedError'].includes(name) ? 'noDevice' : name === 'NotReadableError' ? 'deviceBusy' : 'micError'); }
  };
  return { phase, seconds, error, speaking, voices, devices, deviceId, selectDevice, level, startRecording, stopRecording, speak, stopSpeaking };
}
