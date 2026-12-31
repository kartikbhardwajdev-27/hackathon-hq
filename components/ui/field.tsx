import {
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useId,
} from "react";
import { cx } from "./cx";

const CONTROL =
  "w-full rounded-control border border-line bg-surface px-3 text-base text-ink placeholder:text-muted disabled:opacity-60";

type Shared = { label: string; hint?: ReactNode; wide?: boolean };

function Wrapper({
  id,
  label,
  hint,
  wide,
  children,
}: Shared & { id: string; children: ReactNode }) {
  return (
    <div className={cx("flex flex-col gap-1.5", wide && "sm:col-span-2")}>
      <label htmlFor={id} className="font-semibold text-sm">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="text-muted text-sm">
          {hint}
        </p>
      )}
    </div>
  );
}

export function TextField({
  label,
  hint,
  wide,
  ...rest
}: Shared & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <Wrapper id={id} label={label} hint={hint} wide={wide}>
      <input
        id={id}
        className={cx(CONTROL, "h-11")}
        aria-describedby={hint ? `${id}-hint` : undefined}
        {...rest}
      />
    </Wrapper>
  );
}

export function TextArea({
  label,
  hint,
  wide,
  ...rest
}: Shared & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return (
    <Wrapper id={id} label={label} hint={hint} wide={wide}>
      <textarea
        id={id}
        className={cx(CONTROL, "min-h-24 py-2.5")}
        aria-describedby={hint ? `${id}-hint` : undefined}
        {...rest}
      />
    </Wrapper>
  );
}

export function SelectField({
  label,
  hint,
  wide,
  children,
  ...rest
}: Shared & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <Wrapper id={id} label={label} hint={hint} wide={wide}>
      <select
        id={id}
        className={cx(CONTROL, "h-11")}
        aria-describedby={hint ? `${id}-hint` : undefined}
        {...rest}
      >
        {children}
      </select>
    </Wrapper>
  );
}

/** Two or more choices shown side by side, for one-tap switching. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="flex w-full rounded-control border border-line bg-sunk p-1">
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className="flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded-[4px] px-3 font-semibold text-muted text-sm has-[:checked]:bg-surface has-[:checked]:text-ink has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-marigold"
        >
          <input
            type="radio"
            name={name}
            className="sr-only"
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}
