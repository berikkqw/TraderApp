"""Encode synthetic WAV as browser-compatible WebM for an optional real-model test."""
import av
with av.open('.artifacts/local-voice.wav') as source, av.open('.artifacts/local-voice.webm', 'w', format='webm') as output:
    stream = output.add_stream('libopus', rate=48000)
    resampler = av.AudioResampler(format='flt', layout='mono', rate=48000)
    for decoded in source.decode(audio=0):
        for frame in resampler.resample(decoded):
            frame.pts = None
            for packet in stream.encode(frame):
                output.mux(packet)
    for frame in resampler.resample(None):
        for packet in stream.encode(frame):
            output.mux(packet)
    for packet in stream.encode(None):
        output.mux(packet)
