import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { _electron as electron } from 'playwright';

// Isolated profile, synthetic AI and market transport: never calls a real AI provider.
const root = process.cwd(), profile = await mkdtemp(path.join(os.tmpdir(), 'traderapp-assistant-'));
const bootstrap = path.join(profile, 'bootstrap.mjs');
await writeFile(bootstrap, `
import { installChartTransport } from ${JSON.stringify(pathToFileURL(path.join(root, 'scripts/fixtures/chart-transport.mjs')).href)};
installChartTransport();
const { dialog } = await import('electron');
globalThis.__microphonePrompts = [];
dialog.showMessageBox = async (_window, options) => { globalThis.__microphonePrompts.push(options); await new Promise(resolve=>setTimeout(resolve,600)); return { response: globalThis.__denyMicrophone ? 0 : 1 }; };
const {LocalAI}=await import(${JSON.stringify(pathToFileURL(path.join(root,'dist-electron/electron/local-ai.js')).href)});
globalThis.__localTranscriptions=0;
LocalAI.prototype.command=async()=>({phase:'idle',error:null,voiceInstalled:true,readyModels:['small'],ollamaAvailable:true,models:['smoke-test']});
LocalAI.prototype.transcribe=async(audio)=>{if(audio.length<16)throw Error('INVALID_REQUEST');globalThis.__localTranscriptions++;return {text:globalThis.__speechQueue?.shift()??'Кайто, объясни риск'};};
const originalFetch = globalThis.fetch;
globalThis.__assistantCalls = [];
globalThis.__transcriptions = 0;
globalThis.fetch = async (input, options) => {
  if (String(input) === 'https://api.openai.com/v1/audio/transcriptions') {
    if (options.body.get('model') !== 'gpt-4o-mini-transcribe' || options.body.get('file').size < 16) throw new Error('Invalid audio form');
    globalThis.__transcriptions++;
    return new Response(JSON.stringify({ text: globalThis.__speechQueue?.shift() ?? 'Объясни ликвидность на EURUSD' }));
  }
  if (String(input) === 'http://127.0.0.1:11434/api/chat') {
    globalThis.__assistantCalls.push(JSON.parse(options.body));
    if(globalThis.__nextAction){const action=globalThis.__nextAction;globalThis.__nextAction=null;return new Response(JSON.stringify({done:true,message:{role:'assistant',content:'',tool_calls:[{function:{name:'propose_app_action',arguments:action}}]}}));}
    return new Response(JSON.stringify({ done: true, message: { role: 'assistant', content: 'Тестовый ответ: зона — только первый шаг. Нужны снятие ликвидности и закрытие за структурой. Это не гарантия прибыли.' } }));
  }
  return originalFetch(input, options);
};
await import(${JSON.stringify(pathToFileURL(path.join(root, 'dist-electron/electron/main.js')).href)});
`);
const env = { ...process.env, TRADERAPP_USER_DATA: profile };
delete env.ELECTRON_RUN_AS_NODE; delete env.VITE_DEV_SERVER_URL;
let app, page;
try {
  app = await electron.launch({ args: [bootstrap, '--use-fake-device-for-media-stream'], cwd: root, env });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.hide()));
  page = await app.firstWindow(); const errors = [];
  page.setDefaultTimeout(15000); page.on('pageerror', e => errors.push(e.message));
  await page.getByRole('button', { name: 'Открыть ИИ-помощника' }).waitFor();
  await page.addInitScript(() => {
    window.__spoken = []; window.__micTracks = [];
    const synth = new EventTarget(); let timer;
    synth.getVoices = () => [{ localService: true, voiceURI: 'smoke-local-ru', lang: 'ru-RU', name: 'Test local voice' }];
    synth.cancel = () => clearTimeout(timer);
    synth.speak = utterance => { window.__spoken.push({ text: utterance.text, rate: utterance.rate, pitch: utterance.pitch, volume: utterance.volume }); timer = setTimeout(() => utterance.onend?.(), 100); };
    Object.defineProperty(window, 'speechSynthesis', { value: synth });
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    const NativeAudioContext=window.AudioContext;
    window.AudioContext=class extends NativeAudioContext {
      createAnalyser(){const analyser=super.createAnalyser();let started;analyser.getFloatTimeDomainData=data=>{started??=Date.now();data.fill(!window.__silentMicrophone&&Date.now()-started<1200?.08:0);};return analyser;}
    };
    const getMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async constraints => { const stream = await getMedia(constraints); window.__micTracks.push(...stream.getTracks()); return stream; };
  });
  await page.reload();
  const launcher = page.getByRole('button', { name: 'Открыть ИИ-помощника' });
  await launcher.click();
  const panel = page.getByRole('region', { name: 'ИИ-помощник' });
  await panel.getByRole('button', { name: 'Рынок сегодня', exact: true }).click();
  await panel.getByLabel('Сервис ИИ', { exact: true }).selectOption('ollama');
  await panel.getByLabel('Название модели', { exact: true }).fill('smoke-test');
  await panel.getByRole('button', { name: 'Сохранить подключение', exact: true }).click();
  await panel.getByRole('button', { name: 'Сохранено', exact: true }).waitFor();
  assert.equal(await page.evaluate(async () => { try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach(t => t.stop()); return 'allowed'; } catch { return 'denied'; } }), 'denied');
  await panel.getByLabel('Имя твоего помощника', { exact: true }).fill('Kaito');
  await panel.getByRole('button', { name: 'Бык-трейдер', exact: true }).click();
  await panel.getByLabel('Включить голосовой ввод', { exact: true }).check();
  await panel.getByLabel('Распознавание речи', { exact: true }).selectOption('openai');
  await panel.getByLabel('Читать новые ответы ИИ вслух', { exact: true }).check();
  await panel.getByLabel('Голос компьютера', { exact: true }).selectOption('smoke-local-ru');
  await panel.getByRole('button', { name: 'Проверить голос', exact: true }).click();
  await page.waitForFunction(() => window.__spoken.length === 1);
  await panel.getByRole('button', { name: 'Сохранить персонажа и голос', exact: true }).click();
  await panel.getByRole('heading', { name: 'Kaito AI', exact: true }).waitFor();
  const preferences = await page.evaluate(() => window.desktop.invoke('assistant:state', undefined));
  assert.equal(preferences.value.settings.personalization.skin, 'bull');
  await panel.getByLabel('Имя твоего помощника', { exact: true }).scrollIntoViewIfNeeded();
  await mkdir(path.join(root, '.artifacts'), { recursive: true });
  await page.screenshot({ path: path.join(root, '.artifacts/assistant-skins.png'), animations: 'disabled' });
  await page.evaluate(() => window.desktop.invoke('assistant:configure', { provider: 'ollama', model: 'smoke-test', dailyBriefing: false, dailyHour: 9, apiKey: 'synthetic-audio-key' }));
  await page.reload(); await launcher.click();
  assert.equal(await launcher.locator('svg[data-skin]').getAttribute('data-skin'), 'bull');
  assert.equal(await page.evaluate(() => window.__spoken.length), 0, 'Never read history automatically on launch');
  await app.evaluate(() => { globalThis.__denyMicrophone = true; });
  await panel.getByRole('button', { name: 'Говорить', exact: true }).click();
  await panel.getByText('Нет доступа к микрофону.', { exact: false }).waitFor();
  assert.equal(await page.evaluate(() => window.__micTracks.length), 0, 'Refused consent must not open any microphone');
  await app.evaluate(() => { globalThis.__denyMicrophone = false; });
  await panel.getByRole('button', { name: 'Говорить', exact: true }).click();
  await panel.getByText('Ожидаю доступ к микрофону…', { exact: false }).waitFor();
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await panel.getByRole('button', { name: 'Завершить запись', exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelector('.lumi-panel meter')?.value > 0);
  assert.equal(await app.evaluate(() => globalThis.__microphonePrompts.length), 2);
  await panel.getByRole('button', { name: 'Завершить запись', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.lumi-panel textarea')?.value === 'Объясни ликвидность на EURUSD');
  assert.equal(await app.evaluate(() => globalThis.__transcriptions), 1);
  assert.equal(await app.evaluate(() => globalThis.__assistantCalls.length), 0, 'Transcription is a draft, not an automatic chat request');
  assert.equal(await page.evaluate(() => window.__micTracks.every(t => t.readyState === 'ended')), true);
  await page.evaluate(() => { window.__silentMicrophone = true; });
  await panel.getByRole('button', { name: 'Говорить', exact: true }).click();
  await panel.getByRole('button', { name: 'Завершить запись', exact: true }).waitFor();
  await page.waitForTimeout(500);
  await panel.getByRole('button', { name: 'Завершить запись', exact: true }).click();
  await panel.getByText('С микрофона не поступает звук.', { exact: false }).waitFor();
  assert.equal(await app.evaluate(() => globalThis.__transcriptions), 1, 'Silence is diagnosed before spending inference');
  await page.evaluate(() => { window.__silentMicrophone = false; });
  await panel.getByRole('button', { name: 'Говорить', exact: true }).click();
  await panel.getByRole('button', { name: 'Завершить запись', exact: true }).waitFor();
  await panel.getByRole('button', { name: 'Отменить запись', exact: true }).click();
  assert.equal(await page.evaluate(() => window.__micTracks.every(t => t.readyState === 'ended')), true);
  assert.equal(await app.evaluate(() => globalThis.__transcriptions), 1);
  await panel.getByRole('button', { name: 'Диалог', exact: true }).click();
  await panel.getByRole('button', { name: 'Объясни мои сигналы', exact: true }).click();
  await panel.getByText('Тестовый ответ:', { exact: false }).waitFor();
  await page.waitForFunction(() => window.__spoken.length >= 1);
  assert.equal(await app.evaluate(() => globalThis.__assistantCalls.length), 1);
  const payload = await app.evaluate(() => globalThis.__assistantCalls[0]);
  assert.equal(payload.messages[0].role, 'system');
  assert.match(payload.messages.at(-1).content, /strategies/);
  assert.match(payload.messages.at(-1).content, /BTCUSDT/);
  await panel.getByRole('button', { name: 'Закрыть', exact: true }).click();
  const before = await launcher.boundingBox();
  await page.mouse.move(before.x + 35, before.y + 35); await page.mouse.down();
  await page.mouse.move(before.x - 170, before.y - 65, { steps: 12 }); await page.mouse.up();
  const after = await launcher.boundingBox(); assert.ok(after.x < before.x - 100);
  await page.getByRole('navigation').getByRole('button', { name: 'Журнал', exact: true }).click();
  await launcher.waitFor();
  const saved = await page.evaluate(() => localStorage.getItem('traderapp.assistant.position.v1'));
  await page.reload(); await launcher.waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('traderapp.assistant.position.v1')), saved);
  await launcher.click();
  await panel.getByText('Тестовый ответ:', { exact: false }).waitFor();
  await mkdir(path.join(root, '.artifacts'), { recursive: true });
  await page.screenshot({ path: path.join(root, '.artifacts/assistant-night.png'), animations: 'disabled' });
  await page.evaluate(async () => { await window.desktop.invoke('settings:set', { key: 'theme', value: 'day' }); });
  await page.reload(); await launcher.click();
  await panel.getByText('Тестовый ответ:', { exact: false }).waitFor();
  await page.screenshot({ path: path.join(root, '.artifacts/assistant-day.png'), animations: 'disabled' });
  await panel.getByRole('button', { name: 'Очистить диалог', exact: true }).click();
  await panel.getByRole('button', { name: 'Удалить', exact: true }).click();
  await panel.getByText('Разберём рынок вместе.', { exact: true }).waitFor();
  const state = await page.evaluate(() => window.desktop.invoke('assistant:state', undefined));
  assert.equal(state.ok, true); assert.equal(state.value.messages.length, 0);
  // Name listening: mock recognizer text, real MediaRecorder/permission, synthetic speech boundary.
  await page.evaluate(async()=>{const s=await window.desktop.invoke('assistant:state',undefined);await window.desktop.invoke('assistant:personalize',{...s.value.settings.personalization,handsFreeConsent:true});});
  await page.reload();await launcher.click();
  const beforeCalls=await app.evaluate(()=>globalThis.__assistantCalls.length);
  await app.evaluate(()=>{globalThis.__speechQueue=['Погода сегодня хорошая'];});
  await panel.getByRole('button',{name:'Включить обращение по имени',exact:true}).click();
  await page.getByRole('navigation').getByRole('button',{name:'Журнал',exact:true}).click();
  await page.waitForFunction(()=>window.__micTracks.length>0);
  await page.waitForTimeout(3500);
  assert.equal(await app.evaluate(()=>globalThis.__assistantCalls.length),beforeCalls,'Ambient words without name must not trigger chat');
  await app.evaluate(()=>{globalThis.__speechQueue=['Кайто, запиши в календарь 18 ноября: разобрать EURUSD'];globalThis.__nextAction={type:'calendar_note',date:'2026-11-18',text:'Разобрать EURUSD'};});
  await page.getByTestId('assistant-action-draft').waitFor();
  assert.equal((await page.evaluate(()=>window.desktop.invoke('calendar:notes',{date:'2026-11-18'}))).value.length,0);
  await page.screenshot({path:path.join(root,'.artifacts/assistant-action-draft.png'),animations:'disabled'});
  await app.evaluate(()=>{globalThis.__speechQueue=['Кайто, сохрани'];});
  await page.waitForFunction(()=>!document.querySelector('[data-testid="assistant-action-draft"]'));
  await page.getByRole('button',{name:'Остановить прослушивание',exact:true}).first().click();
  await page.waitForFunction(()=>window.__micTracks.every(t=>t.readyState==='ended'));
  await page.getByTestId('calendar-day-panel').getByText('Разобрать EURUSD',{exact:true}).waitFor();
  assert.equal((await page.evaluate(()=>window.desktop.invoke('calendar:notes',{date:'2026-11-18'}))).value.length,1);
  assert.equal(await app.evaluate(()=>globalThis.__assistantCalls.length),beforeCalls+1,'Save confirmation is local, not another model call');
  await page.evaluate(async()=>{
    const time=Math.floor(Date.now()/1000),event={id:'smoke-stage',time,strategyId:'smoke-strategy',analyzerId:'ict',stage:'entry',zone:{id:'smoke-zone',low:100,high:110,direction:'buy',knownAt:time-100},entry:110,stopLoss:100,takeProfit:130};
    const input={provider:'binance',symbol:'BTCUSDT',timeframe:'M15',confirmation:'M1',events:[event]};await window.desktop.invoke('signals:record',input);await window.desktop.invoke('signals:record',input);
  });
  await page.reload();
  await page.getByRole('navigation').getByRole('button',{name:'Анализ',exact:true}).click();
  await page.getByTestId('signal-archive').locator('summary').click();
  await page.getByTestId('signal-archive').getByText('BTCUSDT · ICT · BUY',{exact:true}).waitFor();
  await page.screenshot({path:path.join(root,'.artifacts/signal-archive.png'),animations:'disabled'});
  // Keyless local setup and wake detection use the same renderer flow, with a synthetic local worker.
  await launcher.click();
  await panel.getByRole('button',{name:'Подключение ИИ',exact:true}).first().click();
  await panel.getByRole('button',{name:'Включить бесплатный режим',exact:true}).click();
  await page.evaluate(async()=>{const s=(await window.desktop.invoke('assistant:state',undefined)).value.settings;await window.desktop.invoke('assistant:configure',{provider:s.provider,model:s.model,dailyBriefing:false,dailyHour:9,clearKey:true});});
  await page.reload();await launcher.click();
  const free=await page.evaluate(()=>window.desktop.invoke('assistant:state',undefined));
  assert.equal(free.value.settings.hasKey,false);assert.equal(free.value.settings.personalization.speechProvider,'local');
  const cloudCalls=await app.evaluate(()=>globalThis.__transcriptions),localChatCalls=await app.evaluate(()=>globalThis.__assistantCalls.length);
  await panel.getByRole('button',{name:'Включить обращение по имени',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.lumi-message.from-user')?.parentElement?.textContent?.includes('объясни риск'));
  await page.waitForFunction(()=>window.__micTracks.every(t=>t.readyState==='ended'));
  await page.getByRole('button',{name:'Остановить прослушивание',exact:true}).first().click();
  assert.equal(await app.evaluate(()=>globalThis.__transcriptions),cloudCalls,'Free voice must never call OpenAI');
  assert.ok(await app.evaluate(()=>globalThis.__localTranscriptions)>0);
  assert.ok(await app.evaluate(()=>globalThis.__assistantCalls.length)>localChatCalls);
  await panel.getByRole('button',{name:'Подключение ИИ',exact:true}).first().click();
  await page.screenshot({path:path.join(root,'.artifacts/local-ai-settings.png'),animations:'disabled'});
  for (const [language, label, title] of [['kk', 'AI көмекшіні ашу', 'AI көмекші'], ['en', 'Open AI companion', 'AI companion']]) {
    await page.evaluate(async language => { await window.desktop.invoke('settings:set', { key: 'language', value: language }); }, language);
    await page.reload(); await page.getByRole('button', { name: label, exact: true }).click();
    await page.getByRole('region', { name: title, exact: true }).waitFor();
  }
  assert.deepEqual(errors, []);
  console.log('Assistant smoke passed: name wake/ignored ambient speech across navigation, preview and voice confirmation, calendar integration and durable deduplicated signal archive; custom name/skin persistence, microphone consent and real MediaRecorder with fake device, transcription draft/cancel, synthetic speech selection/auto-read, context, drag, history, themes and languages. No real audio/model API calls.');
} catch (error) {
  console.error(error);
  if (page && !page.isClosed()) { console.log((await page.locator('.lumi-panel').innerText().catch(() => 'No panel')).slice(0, 3500)); await mkdir(path.join(root, '.artifacts'), { recursive: true }); await page.screenshot({ path: path.join(root, '.artifacts/assistant-failure.png') }).catch(() => {}); }
  throw error;
} finally { await app?.close(); }
