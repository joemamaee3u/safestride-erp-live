import { useEffect, useRef, useState } from "react";
import { Camera, CameraOff } from "lucide-react";
import { Button } from "@/components/ui/button";

const C39: Record<string, string> = {
  "0": "nnnwwnwnn", "1": "wnnwnnnnw", "2": "nnwwnnnnw", "3": "wnwwnnnnn",
  "4": "nnnwwnnnw", "5": "wnnwwnnnn", "6": "nnwwnwnnn", "7": "nnnwnnwnw",
  "8": "wnnwnnwnn", "9": "nnwwnnwnn", "-": "wnnnnwnnw", "*": "nwnnwnwnn",
};
const C39_REVERSE = Object.fromEntries(Object.entries(C39).map(([character, pattern]) => [pattern, character])) as Record<string, string>;

function decodeCode39Line(data: Uint8ClampedArray, width: number, y: number): string | null {
  const gray = new Uint8Array(width);
  let min = 255;
  let max = 0;
  const row = y * width * 4;
  for (let x = 0; x < width; x++) {
    const i = row + x * 4;
    const value = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
    gray[x] = value;
    if (value < min) min = value;
    if (value > max) max = value;
  }
  if (max - min < 50) return null;
  const threshold = (max + min) / 2;
  const runs: Array<{ black: boolean; size: number }> = [];
  let black = gray[0] < threshold;
  let size = 1;
  for (let x = 1; x < width; x++) {
    const nextBlack = gray[x] < threshold;
    if (nextBlack === black) size++;
    else {
      runs.push({ black, size });
      black = nextBlack;
      size = 1;
    }
  }
  runs.push({ black, size });
  const characterAt = (start: number) => {
    if (start + 9 > runs.length) return null;
    const segment = runs.slice(start, start + 9);
    if (!segment[0].black || segment.some((run, index) => run.black !== (index % 2 === 0))) return null;
    const sorted = segment.map(run => run.size).sort((a, b) => a - b);
    const narrow = sorted.slice(0, 6).reduce((sum, value) => sum + value, 0) / 6;
    const wide = sorted.slice(6).reduce((sum, value) => sum + value, 0) / 3;
    if (wide < narrow * 1.7) return null;
    const pattern = segment.map(run => run.size > (narrow + wide) / 2 ? "w" : "n").join("");
    return C39_REVERSE[pattern] ?? null;
  };
  for (let start = 0; start < runs.length - 9; start++) {
    if (!runs[start].black || characterAt(start) !== "*") continue;
    let value = "";
    let cursor = start;
    for (let count = 0; count < 40; count++) {
      cursor += 9;
      if (cursor >= runs.length || runs[cursor].black) break;
      cursor++;
      const character = characterAt(cursor);
      if (!character) break;
      if (character === "*") return value.length ? value : null;
      value += character;
    }
  }
  return null;
}

function decodeCode39Frame(context: CanvasRenderingContext2D, width: number, height: number): string | null {
  const frame = context.getImageData(0, 0, width, height);
  for (const fraction of [0.42, 0.5, 0.58, 0.35, 0.65]) {
    const value = decodeCode39Line(frame.data, width, Math.floor(height * fraction));
    if (value) return value;
  }
  return null;
}

export function CameraBarcodeScanner({ onDetected }: { onDetected: (value: string) => void }) {
  const [active, setActive] = useState(false);
  const [error, setError] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const onDetectedRef = useRef(onDetected);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let frameId = 0;
    let frameCount = 0;
    let stream: MediaStream | null = null;
    let resolved = false;
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 450;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    const stopTracks = () => stream?.getTracks().forEach(track => track.stop());
    const scanFrame = () => {
      if (stopped || resolved) return;
      const activeVideo = video.current;
      if (activeVideo && context && activeVideo.readyState >= 2 && activeVideo.videoWidth > 0) {
        frameCount++;
        if (frameCount % 4 === 0) {
          try {
            context.drawImage(activeVideo, 0, 0, canvas.width, canvas.height);
            const result = decodeCode39Frame(context, canvas.width, canvas.height);
            if (result) {
              resolved = true;
              setError("");
              onDetectedRef.current(result);
              setActive(false);
              stopTracks();
              return;
            }
          } catch {
            // Ignore incomplete camera frames while the iPhone focuses.
          }
        }
      }
      frameId = requestAnimationFrame(scanFrame);
    };
    const openCamera = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("Camera access is unavailable. Open this secure site in Safari on your iPhone.");
        }
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        if (stopped) {
          stopTracks();
          return;
        }
        if (!video.current) throw new Error("Camera preview did not load. Tap Scan with camera and try again.");
        video.current.srcObject = stream;
        await video.current.play();
        frameId = requestAnimationFrame(scanFrame);
      } catch (cause) {
        stopTracks();
        setActive(false);
        const name = cause instanceof Error ? cause.name : "";
        setError(name === "NotAllowedError" || name === "SecurityError"
          ? "Allow camera access for this site in iPhone Settings > Safari > Camera, then tap Scan with camera again."
          : cause instanceof Error ? cause.message : "Could not start the camera. Check Safari's camera permission and try again.");
      }
    };
    void openCamera();
    return () => {
      stopped = true;
      cancelAnimationFrame(frameId);
      stopTracks();
      if (video.current) video.current.srcObject = null;
    };
  }, [active]);

  return (
    <div className="space-y-3">
      <Button type="button" variant="outline" onClick={() => {
        setError("");
        setActive(value => !value);
      }}>
        {active ? <CameraOff /> : <Camera />}
        {active ? "Stop camera" : "Scan with camera"}
      </Button>
      {active && (
        <div className="relative max-w-md overflow-hidden rounded-xl bg-black">
          <video ref={video} autoPlay playsInline muted className="aspect-[4/3] w-full object-cover" aria-label="Rear camera barcode preview" />
          <div className="pointer-events-none absolute inset-x-[10%] top-1/2 h-24 -translate-y-1/2 rounded-lg border-2 border-lime-400 shadow-[0_0_0_999px_rgba(0,0,0,0.2)]" />
          <p className="absolute inset-x-2 bottom-2 rounded bg-black/70 px-3 py-2 text-center text-sm text-white">Center the printed Code 39 barcode inside the guide and hold still</p>
        </div>
      )}
      {error && <p role="status" className="max-w-md rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}
      {!active && <p className="text-sm text-muted-foreground">Use your iPhone rear camera to scan one printed Code 39 label.</p>}
    </div>
  );
}
