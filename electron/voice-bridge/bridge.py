"""Local-only speech recognition. stdout is JSON protocol; audio is never written to disk."""
import base64
import re
import io
import json
import os
import sys
from pathlib import Path

os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'
os.environ['HF_HUB_DISABLE_SYMLINKS_WARNING'] = '1'


KAZAKH_LETTERS = re.compile('[әғқңөұүһіӘҒҚҢӨҰҮҺІ]')
# Whisper often hears Kazakh as a related Turkic language or as Russian; lean to Kazakh when it is close.
TURKIC_LOOKALIKES = {'tr', 'tt', 'ba', 'ky', 'uz', 'az', 'tk', 'mn'}


def pick_language(model, waveform):
    try:
        top, top_prob, probs = model.detect_language(waveform)
    except Exception:
        return None
    # The user speaks Kazakh, Russian or English; related Turkic guesses count as Kazakh.
    chance = dict(probs) if probs else {top: top_prob}
    kk = chance.get('kk', 0.0) + sum(chance.get(code, 0.0) for code in TURKIC_LOOKALIKES)
    ru, en = chance.get('ru', 0.0) + chance.get('uk', 0.0) + chance.get('be', 0.0), chance.get('en', 0.0)
    if kk >= 0.5 * max(ru, en):
        return 'kk'
    return 'ru' if ru >= en else 'en'


# Ordinary, correctly spelled sentences teach Whisper to write whole words instead of sounds.
HINTS = {
    'kk': 'Сәлем, Claude! Қай кезде мәміле ашқан дұрыс? Бүгін қандай жаңалық бар? Алтынға талдау жаса, стратегияны түсіндір, тәуекел, стоп-лосс, тейк-профит, лот, тренд, өтімділік.',
    'ru': 'Привет, Claude! Когда лучше открыть сделку? Какие сегодня новости? Сделай анализ золота, объясни стратегию, риск, стоп-лосс, тейк-профит, лот, тренд, ликвидность.',
    'en': 'Hi Claude! When is it better to open a trade? What news is there today? Analyse gold, explain the strategy, risk, stop loss, take profit, lot, trend, liquidity.',
}


def without_hint(text, hint):
    """On near-silence Whisper may repeat the hint itself; that is not speech."""
    plain = lambda value: re.sub(r'\W+', ' ', value.lower()).strip()
    said = plain(text)
    return '' if len(said) > 24 and said in plain(hint) else text


def reply(value):
    print(json.dumps(value, ensure_ascii=True), flush=True)


def main():
    root = Path(sys.argv[1])
    model_name = sys.argv[2]
    if model_name not in ('base', 'small', 'large-v3-turbo'):
        reply({'error': 'INVALID_REQUEST'})
        return
    try:
        from faster_whisper import WhisperModel
        from faster_whisper.audio import decode_audio
    except ImportError:
        reply({'error': 'LOCAL_VOICE_MISSING'})
        return
    download = len(sys.argv) > 3 and sys.argv[3] == '--download'
    if not download:
        os.environ['HF_HUB_OFFLINE'] = '1'
    try:
        model = WhisperModel(model_name, device='cpu', compute_type='int8', cpu_threads=4,
                             download_root=str(root / 'models'), local_files_only=not download)
    except Exception:
        reply({'error': 'LOCAL_DOWNLOAD_FAILED' if download else 'LOCAL_MODEL_MISSING'})
        return
    if download:
        (root / (model_name + '.ready')).write_text('1', encoding='ascii')
        reply({'ready': True})
        return
    for line in sys.stdin:
        try:
            if len(line) > 6 * 1024 * 1024:
                raise ValueError()
            request = json.loads(line)
            language = request.get('language')
            name = request.get('name', '')
            if not isinstance(name, str) or len(name) > 32:
                raise ValueError()
            if language not in ('auto', 'kk', 'ru', 'en'):
                raise ValueError()
            audio = base64.b64decode(request['audio'], validate=True)
            if len(audio) > 4 * 1024 * 1024 or not audio.startswith(bytes.fromhex('1a45dfa3')):
                raise ValueError()
            waveform = decode_audio(io.BytesIO(audio), sampling_rate=16000)
            if len(waveform) > 61 * 16000:
                raise ValueError()
            chosen = None if language == 'auto' else language
            if chosen is None:
                chosen = pick_language(model, waveform)
            segments, info = model.transcribe(waveform, language=chosen,
                                              beam_size=5, vad_filter=True, condition_on_previous_text=False,
                                              initial_prompt=HINTS.get(chosen) if name else None)
            text = ' '.join(segment.text.strip() for segment in segments).strip()
            if name:
                text = without_hint(text, HINTS.get(chosen, ''))
            if len(text) > 4000:
                raise ValueError()
            detected = chosen or getattr(info, 'language', None) or ''
            if KAZAKH_LETTERS.search(text):
                detected = 'kk'
            reply({'text': text, 'language': detected if re.fullmatch(r'[a-z]{2,3}', detected or '') else ''})
        except Exception:
            reply({'error': 'INVALID_RESPONSE'})


if __name__ == '__main__':
    main()
