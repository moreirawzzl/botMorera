import sys
from pathlib import Path
from faster_whisper import WhisperModel

def main():
    source, output, language, cache = sys.argv[1:]
    model = WhisperModel("tiny", device="cpu", compute_type="int8", cpu_threads=2, num_workers=1, download_root=cache)
    segments, _ = model.transcribe(source, language=None if language == "auto" else language, beam_size=3, condition_on_previous_text=False, vad_filter=True)
    text = " ".join(segment.text.strip() for segment in segments if segment.text.strip())
    Path(output).write_text(text, encoding="utf-8")

if __name__ == "__main__":
    main()
