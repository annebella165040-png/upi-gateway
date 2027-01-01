"""Records the narration of the how-to videos and works out their timing.

  python scripts/video-voice.py      (needs Python with edge-tts and numpy, and ffmpeg)

Reads scripts/video-voice.json: for each video and step, the lines the narrator says and the part of
the scene each line belongs to. Writes public/audio/<video>-<lang>.mp3 and public/js/video-tracks.js,
where every line has its real start and end. The player maps the voice onto the scene with those
times, so the pointer clicks when the narrator says it.
"""
import asyncio, json, subprocess, sys, tempfile
from pathlib import Path
import edge_tts
import numpy as np

HERE = Path(__file__).resolve().parent
PUB = HERE.parent / 'public'
SR = 44100
LEAD, GAP, TAIL = 0.3, 0.25, 0.5   # seconds: before the first line, between lines, after the last one


def pcm(path):
    """One line as samples: silence trimmed at both ends, a little clearer in the consonants."""
    cut = 'silenceremove=start_periods=1:start_threshold=-46dB:start_silence=0.03'
    out = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-af',
                          f'{cut},areverse,{cut},areverse,highpass=f=80,equalizer=f=3200:t=q:w=1.1:g=2.5',
                          '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(out, np.float32)


async def say(text, voice, path, gate):
    async with gate:
        for tries in range(5):   # the service drops a request now and then
            try:
                return await edge_tts.Communicate(text, voice['name'], rate=voice['rate']).save(str(path))
            except Exception:
                if tries == 4: raise
                await asyncio.sleep(1 + tries)


async def record(cfg, video, lang, tmp, gate):
    steps, out_steps, sounds = cfg['videos'][video], [], []
    silence = lambda s: np.zeros(int(round(s * SR)), np.float32)
    name = lambda si, li: tmp / f'{video}-{lang}-{si}-{li}.mp3'
    await asyncio.gather(*[say(line[lang][0], cfg['voices'][lang], name(si, li), gate)
                           for si, step in enumerate(steps) for li, line in enumerate(step['lines'])])
    for si, step in enumerate(steps):
        t, lines, warp = LEAD, [], [[0, 0]]
        sounds.append(silence(LEAD))
        for li, line in enumerate(step['lines']):
            x = pcm(name(si, li))
            if li:
                sounds.append(silence(GAP)); t += GAP
            a, b = t, t + len(x) / SR
            sounds.append(x); t = b
            lines.append([round(a, 2), round(b, 2), line[lang][1]])
            warp += [[round(a, 2), line['scene'][0]], [round(b, 2), line['scene'][1]]]
        sounds.append(silence(TAIL)); t += TAIL
        warp.append([round(t, 2), step['end']])
        out_steps.append({'dur': round(t, 2), 'lines': lines, 'warp': warp})
    out = PUB / 'audio' / f'{video}-{lang}.mp3'
    out.parent.mkdir(exist_ok=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-',
                    '-af', 'loudnorm=I=-16:TP=-1.5:LRA=7', '-ar', str(SR), '-c:a', 'libmp3lame', '-b:a', '80k', str(out)],
                   input=np.concatenate(sounds).astype(np.float32).tobytes(), check=True)
    print(f'{video} {lang}: {sum(s["dur"] for s in out_steps):.1f}s, {out.stat().st_size // 1024} KB,', ' '.join(f"{s['dur']:.1f}" for s in out_steps))
    return {'src': f'/audio/{video}-{lang}.mp3?v={cfg["version"]}', 'steps': out_steps}


async def main():
    cfg, gate = json.loads((HERE / 'video-voice.json').read_text('utf-8')), asyncio.Semaphore(6)
    with tempfile.TemporaryDirectory() as d:
        tracks = {v: {lang: await record(cfg, v, lang, Path(d), gate) for lang in cfg['voices']} for v in cfg['videos']}
    body = json.dumps(tracks, ensure_ascii=False, separators=(',', ':')).replace('{"dur"', '\n  {"dur"')
    (PUB / 'js' / 'video-tracks.js').write_text(
        '// Made by scripts/video-voice.py: do not edit by hand. Times are seconds into each step.\n'
        '// lines: [start, end, words]; warp: [seconds of voice, seconds of scene].\n'
        f'export const TRACKS = {body};\n', 'utf-8', newline='\n')

sys.stdout.reconfigure(encoding='utf-8')
asyncio.run(main())
