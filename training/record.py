"""Record individual wake phrases locally, only on an explicit keypress."""

import argparse
import uuid
import wave

from train import CLIPS


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("name", help="Pet name")
    args = parser.parse_args()
    try:
        import sounddevice as sd
    except (ImportError, OSError):
        raise SystemExit(
            "Install sounddevice and PortAudio, or add audio files manually."
        )
    CLIPS.mkdir(parents=True, exist_ok=True)
    rate = int(sd.query_devices(kind="input")["default_samplerate"])
    print("Each take lasts 3 seconds. Use headphones for playback.")
    while True:
        if input("Enter to record, q to finish > ").strip().lower() == "q":
            return
        print(f"Recording — say Hey {args.name} once!", flush=True)
        pcm = sd.rec(
            3 * rate, samplerate=rate, channels=1, dtype="int16", blocking=True
        )
        while True:
            choice = input("Enter to save, p to play, r to discard > ").strip().lower()
            if choice == "p":
                sd.play(pcm, rate, blocking=True)
            elif choice == "r":
                break
            elif not choice:
                path = CLIPS / f"{uuid.uuid4().hex}.wav"
                with wave.open(str(path), "wb") as wav:
                    wav.setparams((1, 2, rate, 0, "NONE", ""))
                    wav.writeframes(pcm.astype("<i2").tobytes())
                print(f"Saved {path.name}")
                break


if __name__ == "__main__":
    main()
