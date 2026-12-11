"""Optional official Qwen GGUF download with bounded HTTP ranges and SHA-256 verification.
Source/hash: https://huggingface.co/Qwen/Qwen3-4B-GGUF/blob/main/Qwen3-4B-Q4_K_M.gguf
No model is executed by this helper. Only fixed public model data is fetched.
"""
import concurrent.futures
import hashlib
import os
from pathlib import Path
import re
import time
import urllib.request

URL = 'https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf'
EXPECTED = '7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5'
ROOT = Path(os.environ['APPDATA']) / 'TraderApp' / 'local-ai' / 'qwen-http'
ROOT.mkdir(parents=True, exist_ok=True)
CHUNK = 8 * 1024 * 1024


def open_range(start, end):
    request = urllib.request.Request(URL, headers={'Range': f'bytes={start}-{end}'})
    return urllib.request.urlopen(request, timeout=60)


with open_range(0, 0) as response:
    match = re.fullmatch(r'bytes 0-0/(\d+)', response.headers.get('Content-Range', ''))
    if response.status != 206 or not match:
        raise RuntimeError('Server did not honor the requested range')
    size = int(match[1])


def download(index):
    start, end = index * CHUNK, min(size - 1, (index + 1) * CHUNK - 1)
    target = ROOT / f'{index:05}.part'
    if target.exists() and target.stat().st_size == end - start + 1:
        return end - start + 1
    for attempt in range(5):
        try:
            with open_range(start, end) as response:
                if response.status != 206 or response.headers.get('Content-Range') != f'bytes {start}-{end}/{size}':
                    raise RuntimeError('Unexpected range response')
                with target.with_suffix('.tmp').open('wb') as output:
                    remaining = end - start + 1
                    while remaining:
                        data = response.read(min(1024 * 1024, remaining))
                        if not data:
                            raise RuntimeError('Incomplete range')
                        output.write(data)
                        remaining -= len(data)
            target.with_suffix('.tmp').replace(target)
            return end - start + 1
        except Exception:
            if attempt == 4:
                raise RuntimeError(f'Model chunk {index} failed; rerun to resume') from None
            time.sleep(1 + attempt)


parts = (size + CHUNK - 1) // CHUNK
completed = 0
last = -5
print(f'Official Qwen 4B: {size} bytes, SHA-256 will be checked.', flush=True)
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
    for future in concurrent.futures.as_completed([pool.submit(download, i) for i in range(parts)]):
        completed += future.result()
        percent = completed * 100 // size
        if percent >= last + 5:
            last = percent
            print(f'Model: {percent}%', flush=True)

destination = ROOT / 'Qwen3-4B-Q4_K_M.gguf'
digest = hashlib.sha256()
with destination.with_suffix('.tmp').open('wb') as output:
    for index in range(parts):
        with (ROOT / f'{index:05}.part').open('rb') as part:
            while data := part.read(1024 * 1024):
                digest.update(data)
                output.write(data)
if digest.hexdigest() != EXPECTED:
    raise RuntimeError('Model hash mismatch: do not import this file')
destination.with_suffix('.tmp').replace(destination)
print(f'Verified model: {destination}', flush=True)
