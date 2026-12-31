# Install on an M5Stack StickS3

Back up any firmware or settings you want to keep before flashing. Start with a [working gateway](../gateway/README.md) and the same checkout where you generated its token.

## Prepare the sketch

Run one of these from the root, substituting your verified production domain. The second command embeds your own 135 × 180 pixel baseline JPEG (up to 128 KiB). Keep it in the ignored local folder.

```sh
npm run device -- your-project.vercel.app
# Or with a portrait
npm run device -- your-project.vercel.app .bruno-local/display.jpg
```

If you [trained your own wake word](../wakeword/README.md), append `--custom` each time you generate headers. Without it, the sketch uses Hey Bruno.

This creates ignored headers containing the wake model, hostname, trusted TLS roots and optional picture. Running without an image restores the default text screen. Regenerate and reflash after changing the hostname or image.

## Upload in Arduino IDE

1. Under Preferences → Additional Boards Manager URLs, add `https://static-cdn.m5stack.com/resource/arduino/package_m5stack_index.json`.
2. Install **M5Stack** 3.3.10 in Boards Manager. Choose **M5StickS3** (board ID `m5stack:esp32:m5stack_sticks3`), USB CDC on boot enabled, PSRAM enabled and the device's USB port.
3. Install **M5Unified** 0.3.3, **M5GFX** 0.3.3, **Chirale_TensorFlowLite** 2.0.0 and **ArduinoWebsockets** 0.5.4 in Library Manager.
4. Open [BrunoWake.ino](BrunoWake/BrunoWake.ino), verify and upload. A fresh device shows **USB setup**. Close Serial Monitor before pairing.

## Pair or change Wi-Fi

From the repository root, create a virtual environment and install pyserial once.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install pyserial==3.5
python -m serial.tools.list_ports
python firmware/provision.py /dev/cu.usbmodemXXXX
```

On Windows, use `py -m venv .venv`, activate with `.venv\Scripts\Activate.ps1` in PowerShell and substitute a port such as `COM5`. On Linux the port may be `/dev/ttyACM0`. Use the port you selected in Arduino IDE.

Enter the network name and password at the prompts. The script sends both and the token over USB to the device, which saves them in flash and restarts. Use a trusted USB connection. This sketch does not enable flash encryption. Erase the entire flash before transferring the device. Re-run provisioning for network or token changes.

## First conversation

- **Joining Wi-Fi** persists if credentials are wrong or the device cannot reach a 2.4 GHz network. Check the network and re-pair.
- **Say Hey Bruno** means Wi-Fi is connected. The meter shows local microphone activity. Press **A** to test the gateway independently of wake detection.
- **Talk now** starts capture immediately. Wait through **Thinking...**, **Searching...** for online lookups, and playback before talking again. **A** or **B** ends the call. In standby **B** toggles pause.
- **Check cloud** indicates a failed secure connection. Verify the device has internet and time sync, rerun the gateway check and confirm the flashed hostname. For **Call failed**, also check Vercel logs, OpenAI billing and model access.
- Test on a table first. Playback is loud by default. To reduce it, lower the USB and battery volume values in `soundOn()` in [collar.h](BrunoWake/collar.h), then reflash.
