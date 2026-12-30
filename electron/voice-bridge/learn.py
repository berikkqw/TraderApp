"""Turns a strategy video into a timestamped transcript and a few key frames for Claude.
Reads one JSON request on stdin and writes JSON lines ({"stage", "progress"} ... then {"done"} or {"error"})."""
import html
import json
import os
import re
import shutil
import sys
from pathlib import Path

os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'
os.environ['HF_HUB_DISABLE_SYMLINKS_WARNING'] = '1'
os.environ['HF_HUB_OFFLINE'] = '1'
MAX_SECONDS = 2 * 3600 + 60
YOUTUBE = re.compile(r'^https://(www\.|m\.)?(youtube\.com/(watch\?v=|shorts/|live/)|youtu\.be/)[A-Za-z0-9_-]{6,}([?&#][^\s]*)?$')


def emit(value):
    print(json.dumps(value, ensure_ascii=True), flush=True)


class Quiet:
    def debug(self, msg): pass
    def info(self, msg): pass
    def warning(self, msg): pass
    def error(self, msg): pass


def youtube(request):
    try:
        import yt_dlp
    except ImportError:
        return emit({'error': 'NEEDS_SETUP'})
    url, out = request['url'], Path(request['out'])
    if not isinstance(url, str) or len(url) > 300 or not YOUTUBE.match(url):
        return emit({'error': 'BAD_URL'})

    def hook(d):
        if d.get('status') == 'downloading':
            total = d.get('total_bytes') or d.get('total_bytes_estimate')
            if total:
                emit({'stage': 'download', 'progress': round(min(1.0, d.get('downloaded_bytes', 0) / total), 3)})

    options = {'outtmpl': str(out / 'video.%(ext)s'), 'quiet': True, 'no_warnings': True, 'noprogress': True, 'noplaylist': True,
               'logger': Quiet(), 'socket_timeout': 30, 'retries': 3}
    # YouTube needs a JavaScript runtime to unlock most formats; use whichever one this computer has.
    runtimes = {name: {'path': shutil.which(name)} for name in ('deno', 'node', 'bun') if shutil.which(name)}
    if runtimes:
        options['js_runtimes'] = runtimes
    try:
        with yt_dlp.YoutubeDL(options) as ydl:
            info = ydl.extract_info(url, download=False, process=False)
    except Exception as error:
        text = str(error).lower()
        return emit({'error': 'PRIVATE_VIDEO' if 'private' in text or 'sign in' in text or 'members' in text else 'DOWNLOAD_FAILED', 'detail': str(error)[:300]})
    if (info.get('duration') or 0) > MAX_SECONDS:
        return emit({'error': 'TOO_LONG'})
    title = str(info.get('title') or '')[:200]
    # Captions come first: they are ready at once and usually better than local speech recognition.
    captions, track, trouble = False, pick_caption(info), []
    if track:
        try:
            with yt_dlp.YoutubeDL({**options, 'skip_download': True, 'writesubtitles': track[1], 'writeautomaticsub': not track[1],
                                   'subtitleslangs': [track[0]], 'subtitlesformat': 'vtt', 'format': 'b/bv*/ba', 'ignore_no_formats_error': True}) as ydl:
                ydl.extract_info(url, download=True)
            files = sorted(out.glob('video.*.vtt'))
            lines = format_lines(parse_vtt(files[0].read_text(encoding='utf-8-sig'))) if files else []
            if len(lines) >= 5:
                (out / 'transcript.txt').write_text('\n'.join(lines), encoding='utf-8')
                captions = True
        except Exception as error:
            trouble.append(str(error)[:300])
    def fetch(formats, name):
        """One plain stream, so no separate ffmpeg program is needed to join picture and sound."""
        before = set(out.iterdir())
        try:
            with yt_dlp.YoutubeDL({**options, 'format': formats, 'outtmpl': str(out / (name + '.%(ext)s')), 'fixup': 'never',
                                   'max_filesize': 900 * 1024 * 1024, 'progress_hooks': [hook]}) as ydl:
                ydl.extract_info(url, download=True)
        except Exception as error:
            trouble.append(str(error)[:300])
        fresh = [p for p in out.iterdir() if p not in before and p.name.startswith(name + '.') and p.suffix not in ('.part', '.ytdl', '.vtt') and p.stat().st_size > 10_000]
        return str(max(fresh, key=lambda p: p.stat().st_size)) if fresh else ''

    video = sound = ''
    if not captions:  # Speech has to be recognised here, so sound is needed too.
        video = fetch('b[height<=480]/b[height<=720]', 'video')
        if not video:
            sound = fetch('ba[ext=m4a]/ba', 'video-sound')
    if not video:
        video = fetch('bv*[height<=720][vcodec^=avc1]/bv*[height<=720]/bv*[height<=1080]/bv*', 'video-picture')
    if not video and not captions and not sound:
        return emit({'error': 'DOWNLOAD_FAILED', 'detail': ' | '.join(trouble)[:600]})
    # The words are enough to go on without a picture; Claude is told when there is none.
    emit({'done': True, 'video': video or sound, 'sound': sound, 'title': title, 'captions': captions, 'detail': ' | '.join(trouble)[:600]})


def pick_caption(info):
    """(track, is_manual): the author's own captions first, then YouTube's in the original language, never a translation."""
    manual = [k for k, v in (info.get('subtitles') or {}).items() if v and k != 'live_chat']
    auto = [k for k, v in (info.get('automatic_captions') or {}).items() if v]
    originals = sorted(k for k in auto if k.endswith('-orig'))
    spoken = originals[0][:-5] if len(originals) == 1 else str(info.get('language') or '')
    base = spoken.split('-')[0]
    same = sorted(k for k in manual if base and k.split('-')[0] == base)
    if same:
        return same[0], True
    if originals:
        return originals[0], False
    if base and base in auto:
        return base, False
    order = {'kk': 0, 'ru': 1, 'en': 2}
    return (min(manual, key=lambda k: (order.get(k.split('-')[0], 9), k)), True) if manual else None


TIMING = re.compile(r'^\s*((?:\d{2,}:)?[0-5]\d:[0-5]\d[.,]\d{3})\s+-->\s+((?:\d{2,}:)?[0-5]\d:[0-5]\d[.,]\d{3})')


def parse_vtt(text):
    """Timed lines; YouTube's rolling captions repeat each line, so only new words are kept."""
    def seconds(stamp):
        return sum(float(part) * 60 ** i for i, part in enumerate(reversed(stamp.replace(',', '.').split(':'))))
    out, recent, start = [], [], None
    for raw in text.splitlines():
        match = TIMING.match(raw)
        if match:
            start = seconds(match.group(1))
            continue
        line = html.unescape(re.sub(r'<[^>]*>', '', raw)).replace('\u200b', '').strip()
        if start is None or not line or line in recent:
            continue
        out.append((start, line))
        recent = (recent + [line])[-3:]
    return out


def format_lines(rows, span=12, limit=150_000):
    """Joins short captions into one timestamped line per about 12 seconds."""
    lines, size, begin, words = [], 0, None, []
    for start, text in rows + [(float('inf'), '')]:
        if begin is not None and (start - begin >= span):
            line = f"[{clock(begin)}] {' '.join(words)}"
            size += len(line)
            if size > limit:
                break
            lines.append(line)
            begin, words = None, []
        if text:
            begin = start if begin is None else begin
            words.append(text)
    return lines


def clock(seconds):
    seconds = int(seconds)
    return f'{seconds // 3600:d}:{seconds % 3600 // 60:02d}:{seconds % 60:02d}' if seconds >= 3600 else f'{seconds // 60:02d}:{seconds % 60:02d}'


CUES = re.compile(r'look at|look here|as you can see|you can see|right here|this is (the|our)|for example|entry|stop loss|'
                  r'смотри|видите|видим|вот здесь|вот тут|вот этот|например|вход|стоп|'
                  r'қара|көріп|мына жер|осы жер|мысалы|кіреміз|кіру', re.I)
MAX_FRAMES, MAX_CUES = 36, 12


def cue_moments(path):
    """Times where the speaker points at the chart or names an entry or a stop."""
    found = []
    for line in path.read_text(encoding='utf-8').splitlines():
        match = re.match(r'^\[(?:(\d+):)?(\d+):(\d+)\] (.*)', line)
        if match and CUES.search(match.group(4)):
            hours, minutes, secs = (int(v or 0) for v in match.groups()[:3])
            found.append(hours * 3600 + minutes * 60 + secs + 4)
    step = max(1, len(found) / MAX_CUES)
    return [found[int(i * step)] for i in range(min(MAX_CUES, len(found)))]


def stream_seconds(container):
    """Length from the picture stream when the file itself does not say."""
    stream = container.streams.video[0] if container.streams.video else None
    return float(stream.duration * stream.time_base) if stream is not None and stream.duration else 0


def thumb(image):
    return image.convert('RGB').resize((16, 16)).tobytes()


def differs(a, b, limit):
    return sum(abs(x - y) for x, y in zip(a, b)) / len(a) > limit


def take_frames(av, container, stream, duration, out, cues):
    """Scene changes from keyframes, plus the pointed-at moments; near-identical pictures are dropped."""
    picked = []  # (seconds, image, small, is_cue)

    def grab(moment, cue):
        container.seek(int(max(0, moment) * av.time_base), backward=True, any_frame=False)
        last = None
        for frame in container.decode(stream):
            last = frame
            if not cue or frame.time is None or frame.time >= moment:
                break
        if last is not None:
            image = last.to_image()
            image.thumbnail((1024, 1024))
            picked.append((last.time if last.time is not None else moment, image, thumb(image), cue))

    # Looking at many evenly spaced keyframes finds scene changes without decoding the whole video.
    probes = max(12, min(150, int(duration // 6)))
    jobs = [(duration * (i + 0.5) / probes, False) for i in range(probes)] + [(c, True) for c in cues if c < duration]
    for i, (moment, cue) in enumerate(jobs):
        try:
            grab(moment, cue)
        except Exception:
            continue
        emit({'stage': 'frames', 'progress': round((i + 1) / len(jobs), 3)})
    picked.sort(key=lambda f: f[0])
    kept = []
    for item in picked:
        if not kept or differs(item[2], kept[-1][2], 1.5 if item[3] else 3.5):
            kept.append(item)
    scenes, pinned = [f for f in kept if not f[3]], [f for f in kept if f[3]]
    room = MAX_FRAMES - len(pinned)
    if len(scenes) > room:
        scenes = [scenes[int(i * len(scenes) / room)] for i in range(room)]
    frames = []
    for i, (moment, image, _, _) in enumerate(sorted(scenes + pinned, key=lambda f: f[0])):
        name = f'frame_{i + 1:02d}_{clock(moment).replace(":", "-")}.jpg'
        image.convert('RGB').save(out / name, quality=82)
        frames.append({'file': name, 'time': clock(moment)})
    return frames


def extract(request):
    try:
        import av
        from PIL import Image  # noqa: F401  (needed by frame.to_image)
        from faster_whisper import WhisperModel
    except ImportError:
        return emit({'error': 'NEEDS_SETUP'})
    video, out, root, language = request['video'], Path(request['out']), Path(request['root']), request.get('language', 'auto')
    if language not in ('auto', 'kk', 'ru', 'en'):
        return emit({'error': 'VALIDATION_ERROR'})
    try:
        container = av.open(video)
    except Exception:
        return emit({'error': 'BAD_VIDEO'})
    duration = (container.duration or 0) / 1_000_000
    if duration > MAX_SECONDS:
        container.close()
        return emit({'error': 'TOO_LONG'})
    if not duration and stream_seconds(container):
        duration = stream_seconds(container)
    transcript = out / 'transcript.txt'
    stream = container.streams.video[0] if container.streams.video else None
    frames = take_frames(av, container, stream, duration, out, cue_moments(transcript) if transcript.exists() else []) if stream is not None and duration > 0 else []
    if transcript.exists():  # The captions already hold every word.
        container.close()
        return emit({'done': True, 'frames': frames, 'duration': round(duration)})
    container.close()
    try:
        model = WhisperModel('small', device='cpu', compute_type='int8', cpu_threads=max(2, os.cpu_count() or 4),
                             download_root=str(root / 'models'), local_files_only=True)
    except Exception:
        return emit({'error': 'NEEDS_SETUP'})
    lines, size = [], 0
    try:
        segments, _ = model.transcribe(request.get('sound') or video, language=None if language == 'auto' else language, beam_size=2,
                                       vad_filter=True, condition_on_previous_text=False)
        for segment in segments:
            text = segment.text.strip()
            if text:
                line = f'[{clock(segment.start)}] {text}'
                size += len(line)
                if size > 150_000:
                    break
                lines.append(line)
            if duration:
                emit({'stage': 'transcribe', 'progress': round(min(1.0, segment.end / duration), 3)})
    except Exception:
        return emit({'error': 'TRANSCRIBE_FAILED'})
    (out / 'transcript.txt').write_text('\n'.join(lines), encoding='utf-8')
    emit({'done': True, 'frames': frames, 'duration': round(duration), 'lines': len(lines)})


def main():
    try:
        request = json.loads(sys.stdin.readline(20000))
        action = request['action']
        if action == 'youtube':
            youtube(request)
        elif action == 'extract':
            extract(request)
        else:
            emit({'error': 'VALIDATION_ERROR'})
    except Exception:
        emit({'error': 'FAILED'})


if __name__ == '__main__':
    main()
