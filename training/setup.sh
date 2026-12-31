#!/usr/bin/env bash
# Create a local environment and install the training tools. No API keys are read.
set -euo pipefail
cd "$(dirname "$0")/.."
python_bin="${PYTHON:-python3.13}"
command -v "$python_bin" >/dev/null || { echo "Python 3.13 is required (or set PYTHON to a compatible Python)." >&2; exit 1; }
root="$PWD/.bruno-local/trainer"
umask 077
mkdir -p "$root" "$PWD/.bruno-local/recordings"
if [[ ! -d "$root/mww-source/.git" ]]; then git clone https://github.com/kahrendt/microWakeWord.git "$root/mww-source"; fi
git -C "$root/mww-source" checkout --detach 4665173cd35f1cff9a61e06fc427f124766c488e
"$python_bin" - "$root/mww-source/microwakeword/utils.py" <<'PYCODE'
import pathlib,sys
p=pathlib.Path(sys.argv[1]); s=p.read_text()
old="            assert spectrogram.shape[0] % stride == 0\n"
new="            spectrogram = spectrogram[:spectrogram.shape[0] - (spectrogram.shape[0] % stride)]\n"
if old in s: p.write_text(s.replace(old,new))
elif new not in s: raise SystemExit("Upstream calibration code changed; review patch before continuing.")
PYCODE
"$python_bin" -m venv "$root/mww-env"
"$root/mww-env/bin/python" -m pip install 'git+https://github.com/whatsnowplaying/audio-metadata@d4ebb238e6a401bb1a5aaaac60c9e2b3cb30929f'
"$root/mww-env/bin/python" -m pip install sounddevice imageio-ffmpeg audiomentations datasets mmap_ninja pymicro-features 'tensorflow==2.22.1' webrtcvad-wheels ai-edge-litert tensorboard
"$root/mww-env/bin/python" -m pip install --no-deps -e "$root/mww-source"
"$root/mww-env/bin/python" -m microwakeword.model_train_eval --help >/dev/null
echo 'Training tools ready.'
