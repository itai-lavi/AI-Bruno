# Train “Hey Luna” for your own pet

The standard build includes **Hey Bruno**. Skip training if you only want to rename the character in [Vercel](../gateway/README.md) and use button A. For a spoken trigger, the **audio you record** teaches the phrase. The name argument sets the screen text. Use the same name throughout.

## 1. Install the training tools once

Use macOS or Linux with Git, Bash, curl and Python 3.13 with venv. Windows users can use WSL2 and import phone recordings. From the project root after `npm ci`, run

```sh
npm run train:setup
```

If Python is installed under another name, prefix the command with `PYTHON=/path/to/python3.13`. Training runs on your computer. No OpenAI account or StickS3 is needed for this part. Allow space for TensorFlow, around 5.7 GB of compressed background downloads and the extracted datasets. Use a machine with plenty of free disk space.

## 2. Add your voice

Replace Luna with your pet's name (1–12 English letters, spaces or hyphens). Keep one phrase per project copy. Aim for **40–60 different takes**. The script requires at least 20 distinct clips.

**Record from your computer** with the following command. Linux users may need the PortAudio system library. Allow microphone access if prompted.

```sh
npm run record -- Luna
```

Press Enter and say **“Hey Luna”** once during the three-second take. Press P to listen, Enter to save or R to discard. Press Q between takes to finish.

**Or import recordings** by dropping audio files directly into `.bruno-local/recordings/`. Setup creates this hidden folder. In macOS Finder press Command+Shift+period to show it. Any filenames work. Supported formats are WAV, M4A, MP3, AAC, FLAC, OGG and WebM.

- Leave a short pause before and after the phrase. Keep the spoken phrase under 1.8 seconds and each file under six seconds.
- Vary distance, pace and pitch. Include different consenting speakers. Avoid loud background noise, music and multiple phrases in one file.
- This folder is for the target phrase only. Move old recordings elsewhere before training a different phrase. Keep extra takes aside for a separate real-world test.

## 3. Check the clips and train

```sh
npm run train -- Luna --check
npm run train -- Luna
```

The first command converts audio locally, checks duration and sound level, removes exact decoded duplicates from the split and reports counts. It cannot verify the words you said. Fix any flagged clips before training.

The second command downloads and verifies the [background datasets](https://huggingface.co/datasets/kahrendt/microwakeword) on first use. It trains a streaming [microWakeWord](https://github.com/kahrendt/microWakeWord) model for 1,000 steps and checks the quantized model's input and output. Repeat runs reuse the background data. About 80% of the clips train the model, 10% validate it and 10% test it. The split is by clip, so the same speaker can appear in multiple sets.

A successful run replaces the local files `.bruno-local/custom/wake.tflite` and `name.json`. Save a private copy of that folder before retraining if you want to compare models. Your recordings, cache and custom model are ignored by Git. The original Bruno model stays intact.

## 4. Install and test

Set **BRUNO_NAME** to Luna on your Vercel project, adjust your character settings and redeploy the [gateway](../gateway/README.md). Then generate the custom headers using your own production hostname.

```sh
npm run device -- your-project.vercel.app --custom
```

For a portrait, append `.bruno-local/display.jpg`. [Upload the sketch and pair the StickS3](../firmware/README.md). Use the custom command above in place of the default generation command. **Say Hey Luna** should appear after Wi-Fi connects. To restore the included detector, omit `--custom` and upload again.

Test button A first, then try the wake phrase from different distances. Also try similar words, TV audio and quiet periods. False triggers may start a paid session. Edit `deviceCutoff` in [BrunoWake.ino](../firmware/BrunoWake/BrunoWake.ino) and reflash if needed. Start at 0.35. Raising it reduces sensitivity. Lowering it can increase false activations.

The included Bruno detector used personal and synthetic examples with a small evaluation set. Only the trained model is bundled. Accuracy will vary by speaker and environment. Review the upstream dataset and tool licenses for your intended use.
