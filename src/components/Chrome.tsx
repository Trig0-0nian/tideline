import { motion, useScroll, useMotionValueEvent } from "motion/react";
import { useState } from "react";
import type { RouteName } from "../lib/route";
import Button from "./Button";

export function Mark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M2.5 18.5c3.2-6.4 6.4-6.4 9.6 0s6.4 6.4 9.6 0c1.9-3.8 3.8-5 6-4.2" stroke="#7fd0c8" strokeWidth="2.3" strokeLinecap="round" />
      <path d="M2.5 25c3.2-4 6.4-4 9.6 0s6.4 4 9.6 0c1.9-2.4 3.8-3.2 6-2.6" stroke="#7fd0c8" strokeOpacity=".35" strokeWidth="2" strokeLinecap="round" />
      <circle cx="24.5" cy="8" r="3" fill="#ff6f4d" />
    </svg>
  );
}

export function Header({ route }: { route: RouteName }) {
  const { scrollY } = useScroll();
  const [solid, setSolid] = useState(false);
  useMotionValueEvent(scrollY, "change", (v) => setSolid(v > 24));

  const link = (href: string, label: string, active: boolean) => (
    <a
      href={href}
      className={`group relative hidden text-[13px] tracking-wide transition-colors sm:block ${active ? "text-foam" : "text-foam/60 hover:text-foam"}`}
    >
      {label}
      <span
        className={`absolute -bottom-1.5 left-0 h-px bg-coral transition-all duration-500 ease-[var(--ease-out-expo)] ${active ? "w-full" : "w-0 group-hover:w-full"}`}
      />
    </a>
  );

  return (
    <motion.header
      initial={{ y: -24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ type: "spring", stiffness: 120, damping: 20, delay: 0.1 }}
      className={`fixed inset-x-0 top-0 z-50 transition-[background,backdrop-filter] duration-500 ${
        solid ? "bg-ink/70 backdrop-blur-xl" : "bg-transparent"
      }`}
    >
      <div className="mx-auto flex h-[68px] max-w-[1320px] items-center justify-between px-5 sm:px-8">
        <a href="#/" className="flex items-center gap-2.5" aria-label="Tideline, home">
          <Mark />
          <span className="display text-[26px] leading-none tracking-[-0.01em]">Tideline</span>
        </a>
        <nav className="flex items-center gap-7">
          {link("#/method", "Method", route === "method")}
          {link("#/practice", "Practice", route === "practice")}
          {link("#/result", "Readings", route === "result")}
          <Button href="#/read" size="md" className="!h-9 !px-5 !text-[13px]">
            Begin
          </Button>
        </nav>
      </div>
    </motion.header>
  );
}

export function Footer() {
  const col = "flex flex-col gap-3 text-[14px] text-foam/65";
  const a = "w-fit transition-colors hover:text-foam";
  return (
    <footer className="relative border-t border-line bg-ink">
      <div className="mx-auto max-w-[1320px] px-5 pb-10 pt-16 sm:px-8">
        <div className="grid gap-12 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
          <div className="max-w-sm">
            <a href="#/" className="flex items-center gap-2.5">
              <Mark size={24} />
              <span className="display text-[28px] leading-none">Tideline</span>
            </a>
            <p className="mt-5 text-[14px] leading-relaxed text-foam/60">
              A breathing-pace reading from a fingertip and a phone camera. Entered in the Healthcare &amp; Environmental track at GenHacks 2026.
            </p>
          </div>
          <div>
            <p className="label mb-5">Tideline</p>
            <div className={col}>
              <a className={a} href="#/read">Begin a reading</a>
              <a className={a} href="#/practice">Practice</a>
              <a className={a} href="#/result">Saved readings</a>
            </div>
          </div>
          <div>
            <p className="label mb-5">About</p>
            <div className={col}>
              <a className={a} href="#/method">Method</a>
              <a className={a} href="#/method/limits">Accuracy and limits</a>
              <a className={a} href="#/method/privacy">Privacy</a>
              <a className={a} href="#/method/sources">Sources</a>
            </div>
          </div>
          <div>
            <p className="label mb-5">Project</p>
            <div className={col}>
              <span>GenHacks 2026</span>
              <span>Healthcare &amp; Environmental</span>
              <span>Runs entirely in your browser</span>
            </div>
          </div>
        </div>

        <div className="mt-14 flex flex-col gap-4 border-t border-line pt-6 text-[12.5px] leading-relaxed text-foam/45 md:flex-row md:items-start md:justify-between">
          <p>© 2026 Tideline. All rights reserved.</p>
          <p className="max-w-xl md:text-right">
            Tideline is a wellness tool, not a medical device. It does not diagnose, treat or monitor any condition. Readings are stored only on this device. If you have a heart condition, speak with your clinician before changing how you breathe.
          </p>
        </div>
      </div>
    </footer>
  );
}
