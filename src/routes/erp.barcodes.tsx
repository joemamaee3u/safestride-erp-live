import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Barcode, Camera, CameraOff, Check, Printer, ScanLine, ClipboardCheck } from "lucide-react";
import { PageHeader } from "@/components/erp/page-parts";
import { DataRow, DataTable, ErrorState, LoadingState } from "@/components/erp/data-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useActiveLocation } from "@/components/erp/location-context";
import { useErpAction, useErpModule } from "@/lib/erp-api";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/erp/barcodes")({
  head: () => ({ meta: pageMeta("Barcode Operations — IER ERP", "Scan products for inventory counts and print shelf labels.") }),
  component: BarcodesPage,
});

type Obj = Record<string, any>;
type Scan = { product: Obj; count: number };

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

function Code39({ value }: { value: string }) {
  const code = value.trim().toUpperCase();
  if (!code || ![...code].every(character => C39[character] && character !== "*")) {
    return <div className="font-mono text-xs">{value}</div>;
  }
  let x = 4;
  const bars: [number, number][] = [];
  for (const character of "*" + code + "*") {
    const pattern = C39[character]!;
    [...pattern].forEach((size, index) => {
      const barWidth = size === "w" ? 3 : 1;
      if (index % 2 === 0) bars.push([x, barWidth]);
      x += barWidth;
    });
    x += 1;
  }
  return (
    <svg role="img" aria-label={"Code 39 " + code} viewBox={"0 0 " + x + " 38"} className="h-10 w-full">
      <rect width={x} height="38" fill="white" />
      {bars.map(([left, width], index) => <rect key={index} x={left} y="1" width={width} height="36" fill="black" />)}
    </svg>
  );
}

function BarcodesPage() {
  const q = useErpModule<{ products: Obj[]; locations: Obj[]; costs: Obj[]; movements: Obj[] }>("inventory");
  const { locationId, locationLabel } = useActiveLocation();
  const [barcode, setBarcode] = useState("");
  const [scans, setScans] = useState<Scan[]>([]);
  const [counted, setCounted] = useState<Record<string, string>>({});
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const post = useErpAction("erp_post_cycle_count");
  const target = locationId === "all" ? q.data?.locations?.[0]?.id : locationId;
  const products = Array.from(new Map((q.data?.products ?? []).map(product => [String(product.product_id), product])).values());
  const locationProducts = useMemo(() => (q.data?.products ?? []).filter(product => product.location_id === target), [q.data?.products, target]);
  const byCode = useMemo(() => new Map<string, Obj>(locationProducts.flatMap(product => [
    [String(product.barcode), product],
    [String(product.sku).toLowerCase(), product],
  ] as [string, Obj][])), [locationProducts]);
  const addBarcodeToCount = useCallback((raw: string) => {
    const value = raw.trim();
    const product = byCode.get(value) ?? byCode.get(value.toLowerCase());
    if (!product) {
      setBarcode(value);
      return false;
    }
    setScans(old => {
      const found = old.find(scan => scan.product.product_id === product.product_id);
      return found
        ? old.map(scan => scan.product.product_id === product.product_id ? { ...scan, count: scan.count + 1 } : scan)
        : [{ product, count: 1 }, ...old];
    });
    setBarcode("");
    input.current?.focus();
    return true;
  }, [byCode]);

  useEffect(() => {
    if (!cameraActive) return;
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
              const matched = addBarcodeToCount(result);
              setCameraError(matched ? "" : "Scanned " + result + ", but it isn't assigned to an item at this location.");
              setCameraActive(false);
              stopTracks();
              return;
            }
          } catch {
            // The camera can briefly return an incomplete frame while it focuses.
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
        if (!video.current) throw new Error("Camera preview did not load. Tap Use camera and try again.");
        video.current.srcObject = stream;
        await video.current.play();
        frameId = requestAnimationFrame(scanFrame);
      } catch (error) {
        stopTracks();
        setCameraActive(false);
        const name = error instanceof Error ? error.name : "";
        setCameraError(name === "NotAllowedError" || name === "SecurityError"
          ? "Allow camera access for this site in iPhone Settings > Safari > Camera, then tap Use camera again."
          : error instanceof Error ? error.message : "Could not start the camera. Check Safari's camera permission and try again.");
      }
    };
    void openCamera();

    return () => {
      stopped = true;
      cancelAnimationFrame(frameId);
      stopTracks();
      if (video.current) video.current.srcObject = null;
    };
  }, [cameraActive, byCode]);

  if (q.isPending) return <LoadingState />;
  if (q.error) return <ErrorState error={q.error} />;

  const saveCount = async () => {
    if (!target || !scans.length) return;
    await post.mutateAsync({
      p_location_id: target,
      p_counts: scans.map(scan => ({
        product_id: scan.product.product_id,
        counted_quantity: Number(counted[scan.product.product_id] ?? scan.count),
      })),
    });
    setScans([]);
    setCounted({});
  };

  return (
    <>
      <PageHeader icon={Barcode} title="Barcode Operations" description={"Scan product codes with the iPhone camera or a USB/Bluetooth scanner. Working at " + locationLabel + "."} />
      <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
        <section className="rounded-xl border bg-card p-5">
          <h2 className="flex items-center gap-2 font-semibold"><ScanLine className="size-5 text-lime" />Cycle count scan</h2>
          <p className="mt-1 text-sm text-muted-foreground">Use your iPhone's rear camera, or type a barcode/SKU below. Every scan adds one unit to this count.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Input ref={input} value={barcode} onChange={event => setBarcode(event.target.value)} onKeyDown={event => {
              if (event.key === "Enter") {
                event.preventDefault();
                addBarcodeToCount(barcode);
              }
            }} placeholder="Scan barcode or enter SKU" aria-label="Scan barcode" />
            <Button variant="lime" onClick={() => addBarcodeToCount(barcode)}>Add scan</Button>
            <Button variant="outline" onClick={() => {
              setCameraError("");
              setCameraActive(active => !active);
            }}>
              {cameraActive ? <CameraOff /> : <Camera />}
              {cameraActive ? "Stop camera" : "Use camera"}
            </Button>
          </div>
          {cameraActive && (
            <div className="relative mt-4 overflow-hidden rounded-xl bg-black">
              <video ref={video} autoPlay playsInline muted className="aspect-[4/3] w-full object-cover" aria-label="iPhone rear camera barcode preview" />
              <div className="pointer-events-none absolute inset-x-[10%] top-1/2 h-24 -translate-y-1/2 rounded-lg border-2 border-lime-400 shadow-[0_0_0_999px_rgba(0,0,0,0.2)]" />
              <p className="absolute inset-x-2 bottom-2 rounded bg-black/70 px-3 py-2 text-center text-sm text-white">Center the printed barcode inside the guide and hold still</p>
            </div>
          )}
          {cameraError && <p role="status" className="mt-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{cameraError}</p>}
          {!cameraActive && !cameraError && <p className="mt-2 text-xs text-muted-foreground">Camera access works on the published HTTPS site. Safari will ask permission the first time.</p>}
          {barcode && !byCode.has(barcode) && !byCode.has(barcode.toLowerCase()) && <p className="mt-2 text-sm text-amber-700">No matching item yet. Check the label or try its SKU.</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => void saveCount()} disabled={!scans.length || post.isPending}><ClipboardCheck />Post counted quantities</Button>
            <Button variant="outline" onClick={() => { setScans([]); setCounted({}); }}>Clear</Button>
          </div>
          {post.error && <p className="mt-2 text-sm text-destructive">{post.error.message}</p>}
          <p className="mt-3 text-xs text-muted-foreground">Scans stay staged until you choose Post counted quantities; stock does not change before posting.</p>
        </section>
        <section className="rounded-xl border bg-card p-5">
          <h2 className="font-semibold">Print product shelf labels</h2>
          <p className="mt-1 text-sm text-muted-foreground">Print Code 39 barcodes for the seeded product codes, then scan the labels here.</p>
          <Button className="mt-4" variant="outline" onClick={() => window.print()}><Printer />Print labels</Button>
          <div className="print-labels mt-4 grid grid-cols-2 gap-2">
            {products.map(product => (
              <div key={product.product_id} className="rounded-lg border p-3">
                <div className="text-sm font-bold">{product.name ?? product.product_name ?? product.sku}</div>
                <div className="mt-1 font-bold">Price: ${Number(product.price ?? 0).toFixed(2)}</div>
                <div className="font-mono text-xs">SKU: {product.sku}</div>
                <Code39 value={String(product.barcode ?? "")} />
                <div className="text-center font-mono text-[10px]">{product.barcode}</div>
              </div>
            ))}
          </div>
        </section>
      </div>
      <section className="mt-5 rounded-xl border bg-card p-4">
        <h2 className="mb-3 font-semibold">Scanned items</h2>
        <DataTable columns={["Item", "Barcode", "System on hand", "Counted", "Variance", "State"]} empty={!scans.length}>
          {scans.map(scan => {
            const stock = Number(scan.product.quantity_on_hand ?? 0);
            const quantity = Number(counted[scan.product.product_id] ?? scan.count);
            return <DataRow key={scan.product.product_id} values={[
              scan.product.sku + " · " + (scan.product.name ?? scan.product.product_name ?? "Unnamed item"),
              scan.product.barcode,
              stock,
              <Input className="w-24" type="number" min="0" value={counted[scan.product.product_id] ?? String(scan.count)} onChange={event => setCounted({ ...counted, [scan.product.product_id]: event.target.value })} />,
              quantity - stock,
              <span className="flex items-center gap-1 text-lime-foreground"><Check className="size-4" />Counted</span>,
            ]} />;
          })}
        </DataTable>
      </section>
    </>
  );
}
