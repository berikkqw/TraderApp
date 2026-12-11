"""Local-only speech recognition. stdout is JSON protocol; audio is never written to disk."""
import base64
import io
import json
import os
import sys
from pathlib import Path

os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'
os.environ['HF_HUB_DISABLE_SYMLINKS_WARNING'] = '1'


def reply(value):
    print(json.dumps(value, ensure_ascii=True), flush=True)


def main():
    root = Path(sys.argv[1])
    model_name = sys.argv[2]
    if model_name not in ('base', 'small'):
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
            segments, _ = model.transcribe(waveform, language=None if language == 'auto' else language,
                                           beam_size=3, vad_filter=True, condition_on_previous_text=False,
                                           initial_prompt=(name + '.') if name else None)
            text = ' '.join(segment.text.strip() for segment in segments).strip()
            if len(text) > 4000:
                raise ValueError()
            reply({'text': text})
        except Exception:
            reply({'error': 'INVALID_RESPONSE'})


if __name__ == '__main__':
    main()
