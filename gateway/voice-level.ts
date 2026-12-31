// Per-stream, mono 24 kHz signed PCM16. Preserve timing and packet lengths.
export class VoiceLevel {
  private gain = 1;
  private envelope = 0;

  constructor(private readonly direction: "microphone" | "speaker") {}

  process(pcm: Buffer) {
    if (pcm.length % 2) throw new Error("Incomplete PCM sample");
    const speaker = this.direction === "speaker";
    const ceiling = speaker ? 32000 : 30000;
    const knee = ceiling * 0.78;

    // Look at 5 ms at a time so that a whole reply chunk never sets the level.
    for (let start = 0; start < pcm.length; start += 240) {
      const end = Math.min(start + 240, pcm.length);
      const count = (end - start) / 2;
      let energy = 0;
      for (let i = start; i < end; i += 2) energy += pcm.readInt16LE(i) ** 2;
      const rms = Math.sqrt(energy / count);
      this.envelope = Math.max(rms, this.envelope * Math.exp(-count / 3600));

      // Taper the boost back to unity in quiet rooms. Avoid turning ambient
      // microphone hiss into speech that could keep a session open.
      const activity = Math.min(1, Math.max(0, (this.envelope - 180) / 620));
      const maxGain = speaker ? 8 : 1 + 3 * activity;
      const target = Math.min(
        maxGain,
        (speaker ? 10800 : 6500) / Math.max(1, this.envelope),
      );
      const ramp = target < this.gain ? 24 : speaker ? 480 : 720;
      const step = 1 - Math.exp(-1 / ramp);
      for (let i = start; i < end; i += 2) {
        this.gain += (target - this.gain) * step;
        const x = pcm.readInt16LE(i) * this.gain;
        const amplitude = Math.abs(x);
        const y =
          amplitude <= knee
            ? x
            : Math.sign(x) *
              (knee +
                (ceiling - knee) *
                  Math.tanh((amplitude - knee) / (ceiling - knee)));
        pcm.writeInt16LE(Math.round(y), i);
      }
    }
    return pcm;
  }
}
