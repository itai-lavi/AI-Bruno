"""Build a private, streaming microWakeWord model from one phrase per file."""

import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
import wave
import zipfile
from pathlib import Path

import imageio_ffmpeg

HERE = Path(__file__).resolve().parent
LOCAL = HERE.parent / ".bruno-local"
CACHE = LOCAL / "trainer" / "negative"
CLIPS = LOCAL / "recordings"
DATASETS = {
    "dinner_party": "18a0885d595ced7faa73736a8680206f5ba6e80113ca3e6ce43130e510aac18f",
    "dinner_party_eval": "e08e23a5e654dd4415a1c41a4b6cd02d1f983c821512367ad937bac1aeed8299",
    "no_speech": "722dbcc967275c64c9581ecb85729549830a9094ce605ee22b2ddab9dbabf3c8",
    "speech": "68b6b811b347b8321169f9e75ea2b9be73245943b4470af9532ca288d9f1b3cc",
}


def backgrounds():
    CACHE.mkdir(parents=True, exist_ok=True)
    for name, checksum in DATASETS.items():
        if (CACHE / name).is_dir():
            continue
        url = f"https://huggingface.co/datasets/kahrendt/microwakeword/resolve/main/{name}.zip"
        with tempfile.TemporaryDirectory(dir=CACHE) as folder:
            archive = Path(folder) / "data.zip"
            subprocess.run(
                ["curl", "-fL", "--retry", "3", "-o", archive, url], check=True
            )
            with archive.open("rb") as source:
                if hashlib.file_digest(source, "sha256").hexdigest() != checksum:
                    raise SystemExit(f"Checksum mismatch for {name}. Stopping.")
            with zipfile.ZipFile(archive) as z:
                z.extractall(folder)
            (Path(folder) / name).rename(CACHE / name)


def prepare(root):
    import numpy as np

    CLIPS.mkdir(parents=True, exist_ok=True)
    formats = {".wav", ".mp3", ".m4a", ".ogg", ".flac", ".webm", ".aac"}
    unique = {}
    for path in sorted(CLIPS.iterdir()):
        if not path.is_file() or path.suffix.lower() not in formats:
            continue
        result = subprocess.run(
            [
                imageio_ffmpeg.get_ffmpeg_exe(),
                "-nostdin",
                "-v",
                "error",
                "-i",
                path,
                "-t",
                "6",
                "-ac",
                "1",
                "-ar",
                "16000",
                "-f",
                "s16le",
                "pipe:1",
            ],
            check=False,
            capture_output=True,
        )
        pcm = result.stdout
        samples = np.abs(np.frombuffer(pcm, dtype="<i2").astype(float))
        active = np.flatnonzero(samples > max(132, samples.max(initial=0) * 0.025))
        if (
            result.returncode
            or len(samples) >= 96000
            or not active.size
            or not 3200 <= active[-1] - active[0] <= 28800
        ):
            raise SystemExit(
                f"Re-record {path.name}. Use one clear phrase (0.2–1.8 s) in a clip under 6 s."
            )
        unique[hashlib.sha256(pcm).digest()] = pcm
    if len(unique) < 20:
        raise SystemExit(
            f"Found {len(unique)} distinct clips. Add at least 20 in {CLIPS}"
        )
    n = len(unique) // 10
    for i, key in enumerate(sorted(unique)):
        split = "testing" if i < n else "validation" if i < 2 * n else "training"
        folder = root / split
        folder.mkdir(exist_ok=True)
        with wave.open(str(folder / f"{i}.wav"), "wb") as wav:
            wav.setparams((1, 2, 16000, 0, "NONE", ""))
            wav.writeframes(unique[key])
    print(
        f"{len(unique) - 2 * n} training, {n} validation, {n} testing clips", flush=True
    )


def export(root, name):
    import numpy as np
    from ai_edge_litert.interpreter import Interpreter

    model = (
        root
        / "trained/custom/tflite_stream_state_internal_quant/stream_state_internal_quant.tflite"
    )
    net = Interpreter(model_path=str(model))
    net.allocate_tensors()
    (x,) = net.get_input_details()
    (y,) = net.get_output_details()
    if (
        list(x["shape"])[-2:] != [3, 40]
        or x["dtype"] != np.int8
        or np.prod(y["shape"]) != 1
        or y["dtype"] != np.uint8
    ):
        raise SystemExit("Model does not match StickS3 input/output.")
    output = LOCAL / "custom"
    output.mkdir(exist_ok=True)
    shutil.copyfile(model, output / "wake.tflite")
    (output / "name.json").write_text(json.dumps(name))
    print("Custom model ready. Use npm run device -- YOUR-HOST --custom")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("name", help="Pet name in 'Hey NAME'")
    parser.add_argument("--check", action="store_true", help="Only validate recordings")
    args = parser.parse_args()
    if (
        not re.fullmatch(r"[A-Za-z][A-Za-z -]{0,11}", args.name)
        or args.name != args.name.strip()
    ):
        parser.error(
            "Use a short display name (1–12 ASCII letters, spaces or hyphens)."
        )
    with tempfile.TemporaryDirectory(dir=LOCAL) as folder:
        root = Path(folder)
        prepare(root)
        if args.check:
            return
        backgrounds()
        (root / "negative").symlink_to(CACHE, target_is_directory=True)
        shutil.copyfile(HERE / "parameters.yaml", root / "training_parameters.yaml")
        subprocess.run([sys.executable, HERE / "features.py"], cwd=root, check=True)
        subprocess.run(["bash", HERE / "fit.sh", sys.executable], cwd=root, check=True)
        export(root, args.name)


if __name__ == "__main__":
    main()
