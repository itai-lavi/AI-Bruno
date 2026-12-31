"""Pair a StickS3 over USB. The OpenAI key stays on the server."""
import argparse
import getpass
from pathlib import Path
import re
import struct
import time

import serial


def packet(ssid, password, token):
    ssid, password = ssid.encode(), password.encode()
    if not (1 <= len(ssid) <= 32 and 8 <= len(password) <= 63):
        raise ValueError("Expected 1–32 SSID bytes and 8–63 password bytes")
    if b"\0" in ssid + password or not re.fullmatch(b"[a-f0-9]{64}", token):
        raise ValueError("Invalid Wi-Fi settings or device token")
    # Retain 16 reserved bytes for compatibility with existing NVS settings.
    return struct.pack("<I33s64s65s16s4s", int(time.time()), ssid, password,
                       token, b"", b"DONE")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port", help="USB serial port shown in Arduino IDE")
    args = parser.parse_args()
    token = Path(__file__).resolve().parents[1] / ".bruno-local" / "token"
    if not token.exists():
        parser.error("Run npm run token first")
    data = packet(input("2.4 GHz SSID: "), getpass.getpass("Network password: "),
                  token.read_bytes().strip())
    with serial.Serial(args.port, 115200, timeout=5, write_timeout=5) as port:
        port.write(b"P")
        if port.readline().strip() != b"SETUP READY":
            raise SystemExit("Device unavailable. Close Serial Monitor and retry.")
        for i in range(0, len(data), 48):
            port.write(data[i:i+48])
            time.sleep(0.03)
        if port.readline().strip() != b"SAVED":
            raise SystemExit("Setup failed. Check the USB connection.")
        print("Settings saved. The StickS3 will restart.")


if __name__ == "__main__":
    main()
