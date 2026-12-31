import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

type Variant = "primary" | "secondary" | "danger" | "quiet";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-marigold text-[#172038] hover:brightness-95",
  secondary: "border border-line bg-surface text-ink hover:bg-sunk",
  danger: "bg-late text-surface hover:brightness-95",
  quiet: "text-ink underline-offset-4 hover:bg-sunk",
};

const SIZES = {
  small: "min-h-10 px-3 text-sm",
  normal: "min-h-11 px-4 text-base",
  large: "min-h-14 px-6 text-lg",
};

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: keyof typeof SIZES;
  busy?: boolean;
  icon?: ReactNode;
};

export function buttonClass(variant: Variant = "secondary", size: keyof typeof SIZES = "normal") {
  return cx(
    "inline-flex items-center justify-center gap-2 rounded-control font-semibold transition-[filter,background-color] disabled:opacity-50",
    VARIANTS[variant],
    SIZES[size],
  );
}

export function Button({
  variant,
  size,
  busy = false,
  icon,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(buttonClass(variant, size), className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {busy ? <Spinner /> : icon}
      {children}
    </button>
  );
}

export function Spinner() {
  return (
    <span
      aria-hidden
      className="size-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent"
    />
  );
}
