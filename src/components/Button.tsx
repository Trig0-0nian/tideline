import { motion, useMotionValue, useSpring } from "motion/react";
import { useRef, type ReactNode } from "react";
import { haptic } from "../lib/format";

interface Props {
  children: ReactNode;
  href?: string;
  onClick?: () => void;
  variant?: "solid" | "ghost" | "coral";
  size?: "md" | "lg";
  disabled?: boolean;
  className?: string;
  type?: "button" | "submit";
  ariaLabel?: string;
}

const base =
  "relative inline-flex select-none items-center justify-center gap-2 rounded-full font-medium tracking-[-0.005em] whitespace-nowrap will-change-transform transition-colors duration-300";

const variants = {
  solid: "bg-bone text-ink hover:bg-white",
  coral: "bg-coral text-ink hover:bg-[#ff8467]",
  ghost: "border border-white/20 text-foam hover:border-white/50 hover:bg-white/5",
};

/** Pulls toward the pointer with a spring, sinks on press. */
export default function Button({ children, href, onClick, variant = "solid", size = "md", disabled, className = "", type = "button", ariaLabel }: Props) {
  const ref = useRef<HTMLElement | null>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 220, damping: 14, mass: 0.5 });
  const sy = useSpring(y, { stiffness: 220, damping: 14, mass: 0.5 });
  const pad = size === "lg" ? "h-14 px-8 text-[15px]" : "h-11 px-6 text-sm";

  const move = (e: React.PointerEvent) => {
    if (disabled || e.pointerType === "touch") return;
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    x.set((e.clientX - (r.left + r.width / 2)) * 0.28);
    y.set((e.clientY - (r.top + r.height / 2)) * 0.36);
  };
  const leave = () => {
    x.set(0);
    y.set(0);
  };

  const cls = `${base} ${pad} ${variants[variant]} ${disabled ? "pointer-events-none opacity-40" : ""} ${className}`;
  const common = {
    style: { x: sx, y: sy },
    whileTap: { scale: 0.95 },
    onPointerMove: move,
    onPointerLeave: leave,
    onClick: () => {
      if (disabled) return;
      haptic(7);
      onClick?.();
    },
    className: cls,
    "aria-label": ariaLabel,
  };

  if (href) {
    return (
      <motion.a ref={ref as React.RefObject<HTMLAnchorElement>} href={href} {...common}>
        {children}
      </motion.a>
    );
  }
  return (
    <motion.button ref={ref as React.RefObject<HTMLButtonElement>} type={type} disabled={disabled} {...common}>
      {children}
    </motion.button>
  );
}
