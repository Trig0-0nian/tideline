export type CameraFailure = "unsupported" | "insecure" | "denied" | "missing" | "busy" | "other";

export class CameraError extends Error {
  constructor(
    public kind: CameraFailure,
    message: string,
  ) {
    super(message);
  }
}

export interface CameraHandle {
  /** whether the torch could be switched on */
  torch: boolean;
  stop(): void;
}

/**
 * Opens the rear camera and reports, for every new frame, the mean red/green/blue
 * of the central region. The frame itself is never stored or displayed.
 */
export async function openCamera(onFrame: (nowMs: number, r: number, g: number, b: number) => void): Promise<CameraHandle> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new CameraError(
      window.isSecureContext ? "unsupported" : "insecure",
      window.isSecureContext
        ? "This browser cannot reach a camera."
        : "Browsers only allow camera access on secure (https) pages.",
    );
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" }, width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 30 } },
    });
  } catch (e) {
    const name = (e as DOMException)?.name;
    if (name === "NotAllowedError" || name === "SecurityError") throw new CameraError("denied", "Camera permission was declined.");
    if (name === "NotFoundError" || name === "OverconstrainedError") throw new CameraError("missing", "No camera was found on this device.");
    if (name === "NotReadableError" || name === "AbortError") throw new CameraError("busy", "The camera is in use by another app.");
    throw new CameraError("other", "The camera could not be started.");
  }

  const track = stream.getVideoTracks()[0];
  let torch = false;
  try {
    const caps = (track.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean };
    if (caps.torch) {
      await track.applyConstraints({ advanced: [{ torch: true } as MediaTrackConstraintSet] });
      torch = true;
    }
  } catch {
    torch = false;
  }

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.setAttribute("playsinline", "");
  video.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none;";
  video.srcObject = stream;
  document.body.appendChild(video);
  try {
    await video.play();
  } catch {
    stream.getTracks().forEach((t) => t.stop());
    video.remove();
    throw new CameraError("other", "The camera stream would not start.");
  }

  const W = 40;
  const H = 30;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const x0 = Math.floor(W * 0.2);
  const x1 = Math.ceil(W * 0.8);
  const y0 = Math.floor(H * 0.2);
  const y1 = Math.ceil(H * 0.8);

  let stopped = false;
  let lastMediaTime = -1;
  let rvfc = 0;
  let raf = 0;

  const sample = (now: number) => {
    ctx.drawImage(video, 0, 0, W, H);
    const px = ctx.getImageData(0, 0, W, H).data;
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * W + x) * 4;
        r += px[i];
        g += px[i + 1];
        b += px[i + 2];
        n++;
      }
    }
    onFrame(now, r / n, g / n, b / n);
  };

  const hasRvfc = typeof (video as HTMLVideoElement).requestVideoFrameCallback === "function";
  if (hasRvfc) {
    const loop = (now: number) => {
      if (stopped) return;
      sample(now);
      rvfc = (video as HTMLVideoElement).requestVideoFrameCallback(loop);
    };
    rvfc = (video as HTMLVideoElement).requestVideoFrameCallback(loop);
  } else {
    const loop = (now: number) => {
      if (stopped) return;
      if (video.currentTime !== lastMediaTime && video.readyState >= 2) {
        lastMediaTime = video.currentTime;
        sample(now);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  }

  return {
    torch,
    stop() {
      if (stopped) return;
      stopped = true;
      if (hasRvfc) (video as HTMLVideoElement).cancelVideoFrameCallback?.(rvfc);
      cancelAnimationFrame(raf);
      try {
        if (torch) track.applyConstraints({ advanced: [{ torch: false } as MediaTrackConstraintSet] }).catch(() => {});
      } catch {
        /* torch already off */
      }
      stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
      video.remove();
    },
  };
}
