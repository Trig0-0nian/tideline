import { useEffect, useRef, type MutableRefObject } from "react";
import { TideField, type TideDrive } from "../lib/waves";

interface Props {
  drive: MutableRefObject<TideDrive>;
  className?: string;
  onSplash?: (strength: number) => void;
  fieldRef?: MutableRefObject<TideField | null>;
}

const INTERACTIVE = "button,a,input,label,select,textarea,[data-nosplash]";

export default function TideCanvas({ drive, className = "", onSplash, fieldRef }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const splashRef = useRef(onSplash);
  splashRef.current = onSplash;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const field = new TideField(canvas, drive.current.level, (s) => splashRef.current?.(s));
    if (fieldRef) fieldRef.current = field;

    const fit = () => {
      const r = canvas.getBoundingClientRect();
      field.resize(r.width, r.height, Math.min(window.devicePixelRatio || 1, 2));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);

    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting), { threshold: 0 });
    io.observe(canvas);

    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = (now - last) / 1000;
      last = now;
      if (!visible || document.hidden) return;
      field.frame(dt, drive.current, now);
    };
    raf = requestAnimationFrame(loop);

    const local = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top, inside: e.clientY >= r.top && e.clientY <= r.bottom && e.clientX >= r.left && e.clientX <= r.right };
    };
    const move = (e: PointerEvent) => {
      const p = local(e);
      if (!p.inside) return field.pointerLeave();
      field.pointerMove(p.x, p.y, e.timeStamp, drive.current.touch);
    };
    const down = (e: PointerEvent) => {
      const p = local(e);
      if (!p.inside || !drive.current.touch) return;
      if ((e.target as Element | null)?.closest?.(INTERACTIVE)) return;
      field.splash(p.x, 1);
    };
    const up = (e: PointerEvent) => {
      const p = local(e);
      if (p.inside && drive.current.touch) field.release(p.x);
    };
    const leave = () => field.pointerLeave();
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", down, { passive: true });
    window.addEventListener("pointerup", up, { passive: true });
    document.addEventListener("pointerleave", leave);
    window.addEventListener("blur", leave);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      document.removeEventListener("pointerleave", leave);
      window.removeEventListener("blur", leave);
      if (fieldRef) fieldRef.current = null;
    };
  }, [drive, fieldRef]);

  return <canvas ref={ref} className={`block h-full w-full ${className}`} aria-hidden="true" />;
}
