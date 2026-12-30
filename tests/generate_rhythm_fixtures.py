#!/usr/bin/env python3
"""Generate deterministic, original percussion pulses for metronome QA.

No recording or external music is used. WAV files and ground-truth JSON are
generated locally on demand using only the Python standard library.
"""
from __future__ import annotations

import argparse
import array
import json
import math
import random
import sys
import wave
from pathlib import Path

SAMPLE_RATE = 22050
LEAD_IN = 0.15
TAIL = 0.25


def write_fixture(out: Path, name: str, sections: list[dict], *, equal_accents: bool = False) -> dict:
    rng = random.Random(926)
    events: list[tuple[float, float, float]] = []
    expected_segments = []
    position = LEAD_IN
    for section in sections:
        bpm, meter, bars = section["bpm"], section["meter"], section["bars"]
        slots, denominator = map(int, meter.split("/"))
        pulses_per_beat = 3 if section["unit"] == "dotted-quarter" else 1
        interval = 60 / bpm / pulses_per_beat
        start = position
        for bar in range(bars):
            for idx in range(slots):
                # The first pulse is strong, the second compound beat / midpoint
                # is moderately stressed, and subdivisions are intentionally softer.
                if equal_accents:
                    amplitude, freq = 0.52, 440
                elif idx == 0:
                    amplitude, freq = 0.86, 155
                elif pulses_per_beat == 3 and idx % 3 != 0:
                    amplitude, freq = 0.23, 780
                elif (slots == 4 and idx == 2) or (slots == 6 and idx == 3):
                    amplitude, freq = 0.62, 250
                else:
                    amplitude, freq = 0.42, 480
                if not section.get("silent"):
                    events.append((position, amplitude, freq))
                position += interval
        expected_segments.append({
            "start": round(start, 4), "end": round(position, 4),
            "bpm": bpm, "meter": None if equal_accents or section.get("silent") else meter,
            "unit": section["unit"], "bars": bars,
            "first_beat": round(start, 4),
        })
    length = math.ceil((position + TAIL) * SAMPLE_RATE)
    signal = array.array("h", [0]) * length
    pulse_len = round(SAMPLE_RATE * 0.045)
    for time, amplitude, freq in events:
        start = round(time * SAMPLE_RATE)
        for i in range(pulse_len):
            if start + i >= len(signal):
                break
            t = i / SAMPLE_RATE
            attack = min(1.0, i / max(1, round(SAMPLE_RATE * 0.0015)))
            env = attack * math.exp(-t * 100)
            value = amplitude * env * (0.75 * math.sin(2 * math.pi * freq * t)
                                       + 0.25 * rng.uniform(-1.0, 1.0))
            signal[start + i] = min(32767, max(-32768, signal[start + i] + round(value * 32767)))
    if sys.byteorder != "little":
        signal.byteswap()
    path = out / f"{name}.wav"
    with wave.open(str(path), "wb") as file:
        file.setparams((1, 2, SAMPLE_RATE, length, "NONE", "not compressed"))
        file.writeframes(signal.tobytes())
    return {"file": path.name, "duration": round(length / SAMPLE_RATE, 4),
            "pulse_count": len(events), "expected_segments": expected_segments,
            "purpose": "meter intentionally ambiguous" if equal_accents else "known programmed transitions"}


def section(bpm: int, meter: str, bars: int, unit: str = "quarter", **kwargs) -> dict:
    return {"bpm": bpm, "meter": meter, "bars": bars, "unit": unit, **kwargs}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("rhythm-fixtures"))
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    cases = [
        write_fixture(args.out, "steady_96_4-4", [section(96, "4/4", 12)]),
        write_fixture(args.out, "tempo_meter_changes",
                      [section(96, "4/4", 8), section(132, "3/4", 12),
                       section(84, "6/8", 12, "dotted-quarter")]),
        write_fixture(args.out, "ambiguous_96", [section(96, "4/4", 12)], equal_accents=True),
        write_fixture(args.out, "silence", [section(96, "4/4", 8, silent=True)]),
    ]
    # Silence has no musical beat or meter. Do not credit the nominal layout.
    cases[-1]["expected_segments"] = []
    cases[-1]["purpose"] = "silence; no reliable tempo or meter"
    manifest = {"sample_rate": SAMPLE_RATE, "format": "PCM16 mono WAV",
                "lead_in_seconds": LEAD_IN, "cases": cases}
    path = args.out / "ground_truth.json"
    path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(path)
    for case in cases:
        print(f"{case['file']}: {case['duration']:.2f}s; {case['pulse_count']} pulses")


if __name__ == "__main__":
    main()
