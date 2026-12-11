import { motion } from "motion/react";
import { useId, type ReactNode } from "react";
import { haptic } from "../lib/format";

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string; hint?: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label={label} className="relative inline-flex rounded-full border border-line bg-white/[0.03] p-1">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            role="radio"
            aria-checked={on}
            onClick={() => {
              haptic(5);
              onChange(o.value);
            }}
            className={`relative z-10 rounded-full px-4 py-2 text-left text-[13px] transition-colors duration-300 ${on ? "text-ink" : "text-foam/70 hover:text-foam"}`}
          >
            {on && (
              <motion.span
                layoutId={`seg-${id}`}
                className="absolute inset-0 -z-10 rounded-full bg-bone"
                transition={{ type: "spring", stiffness: 380, damping: 30 }}
              />
            )}
            <span className="block font-medium">{o.label}</span>
            {o.hint && <span className={`num block text-[10.5px] ${on ? "text-ink/60" : "text-mute"}`}>{o.hint}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function OptionCard({
  selected,
  title,
  body,
  icon,
  onClick,
}: {
  selected: boolean;
  title: string;
  body: string;
  icon: ReactNode;
  onClick: () => void;
}) {
  return (
    <motion.button
      role="radio"
      aria-checked={selected}
      whileTap={{ scale: 0.985 }}
      onClick={() => {
        haptic(6);
        onClick();
      }}
      className={`group relative flex w-full items-start gap-4 rounded-2xl border p-5 text-left transition-colors duration-500 ${
        selected ? "border-tide/70 bg-tide/[0.08]" : "border-line bg-white/[0.02] hover:border-white/30 hover:bg-white/[0.04]"
      }`}
    >
      <span className={`mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-full border transition-colors duration-500 ${selected ? "border-tide/60 text-tide" : "border-line text-foam/60"}`}>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-medium">{title}</span>
        <span className="mt-1 block text-[13.5px] leading-relaxed text-foam/60">{body}</span>
      </span>
      <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full transition-all duration-500 ${selected ? "scale-100 bg-coral" : "scale-50 bg-white/20"}`} />
    </motion.button>
  );
}

export function IconButton({ label, on, onClick, children }: { label: string; on?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <motion.button
      whileTap={{ scale: 0.9 }}
      aria-label={label}
      aria-pressed={on}
      onClick={() => {
        haptic(5);
        onClick();
      }}
      className={`grid h-10 w-10 place-items-center rounded-full border backdrop-blur-md transition-colors duration-300 ${
        on ? "border-white/30 bg-white/10 text-foam" : "border-line bg-black/20 text-foam/40"
      }`}
    >
      {children}
    </motion.button>
  );
}

export const FingerIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10m0 0V4.5a1.5 1.5 0 0 1 3 0V10m0 0V6.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-.5a6 6 0 0 1-5-2.7L3.6 15a1.6 1.6 0 0 1 2.6-1.8L9 16" />
  </svg>
);
export const PulseIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 12h4l2.5-6 4 12 2.5-6H22" />
  </svg>
);
export const WaveIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
    <path d="M2 12c2.5-5 5-5 7.5 0s5 5 7.5 0c1.4-2.7 2.9-3.7 5-3.2M2 18c2.5-4 5-4 7.5 0s5 4 7.5 0" />
  </svg>
);
export const SoundIcon = ({ off }: { off?: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" />
    {off ? <path d="M16 9.5l5 5m0-5l-5 5" /> : <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />}
  </svg>
);
export const HandIcon = ({ off }: { off?: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="8" y="3" width="8" height="18" rx="2" />
    {off ? <path d="M3 3l18 18" /> : <path d="M4 8v8M20 8v8" />}
  </svg>
);
