"""Checks the video module on a short public YouTube video, the same way the app runs it."""
import json, os, subprocess, sys
script, out, root = sys.argv[1:4]
def run(request):
    r = subprocess.run([sys.executable, '-u', script], input=json.dumps(request) + '\n', capture_output=True, text=True, encoding='utf-8', timeout=600)
    last = [line for line in r.stdout.splitlines() if line.strip()][-1:]
    print(request['action'], (last or ['NO OUTPUT'])[0][:900], r.stderr[-400:])
    return json.loads(last[0]) if last else {}
got = run({'action': 'youtube', 'url': 'https://www.youtube.com/watch?v=jNQXAC9IVRw', 'out': out})
if got.get('video'):
    run({'action': 'extract', 'video': got['video'], 'sound': got.get('sound', ''), 'out': out, 'root': root, 'language': 'auto'})
text = os.path.join(out, 'transcript.txt')
print('TRANSCRIPT', open(text, encoding='utf-8').read()[:300] if os.path.exists(text) else None)
print('VIDEO_CHECK_DONE')
