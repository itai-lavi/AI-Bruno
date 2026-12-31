"""Prepare locally generated positive features using microWakeWord's frontend."""

import random
from pathlib import Path

import numpy as np
from microwakeword.audio.audio_utils import generate_features_for_clip
from mmap_ninja.ragged import RaggedMmap
from scipy import signal
from scipy.io import wavfile

ROOT = Path.cwd()
random.seed(747)
np.random.seed(747)
train, val, held = [
    sorted((ROOT / name).glob("*.wav"))
    for name in ("training", "validation", "testing")
]


def load(path):
    rate, x = wavfile.read(path)
    assert rate == 16000 and x.ndim == 1
    x = x.astype(np.float32) / 32768
    # trim leading/trailing near-silence, preserving 80ms around detected signal
    ix = np.flatnonzero(np.abs(x) > max(0.004, np.max(np.abs(x)) * 0.025))
    return x[max(0, ix[0] - 1280) : min(len(x), ix[-1] + 1280)] if len(ix) else x


def stream(paths, repeats, augment, sliding):
    for _ in range(repeats):
        order = paths.copy()
        random.shuffle(order)
        for p in order:
            x = load(p)
            if augment:
                x = signal.resample(
                    x, max(1, int(len(x) / random.uniform(0.9, 1.1)))
                ).astype(np.float32)
                x = x * random.uniform(0.45, 1.0)
                if random.random() < 0.4:
                    delay = random.randint(300, 1000)
                    x = x + np.pad(x[:-delay], (delay, 0)) * random.uniform(0.04, 0.25)
                if random.random() < 0.7:
                    rms = np.sqrt(np.mean(x * x) + 1e-9)
                    x = x + np.random.normal(
                        0, rms / (10 ** (random.uniform(14, 30) / 20)), len(x)
                    )
            # Position end of phrase 0.1–0.3s before the end as upstream's training example does.
            jitter = random.randint(1600, 4800) if augment else 3200
            x = np.pad(x, (0, jitter))
            x = x[-51200:]
            x = np.pad(x, (51200 - len(x), 0))
            spec = generate_features_for_clip(np.clip(x, -1, 1).astype(np.float32), 10)
            for n in range(sliding):
                yield spec[: len(spec) - n] if n else spec


for name, paths, repeats, aug, sliding in [
    ("training", train, 30, True, 3),
    ("validation", val, 5, True, 1),
    ("testing", held, 1, False, 1),
]:
    out = ROOT / "positive_features" / name / "wakeword_mmap"
    out.parent.mkdir(parents=True, exist_ok=True)
    if out.exists():
        raise SystemExit(
            f"{out} exists; preserve the existing features and remove manually before regenerating"
        )
    print(name, len(paths), "sources", flush=True)
    RaggedMmap.from_generator(
        out_dir=str(out),
        sample_generator=stream(paths, repeats, aug, sliding),
        batch_size=100,
        verbose=True,
    )
print("Prepared positives; held-out recordings only appear in testing.", flush=True)
