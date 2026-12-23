import React, { useEffect, useMemo, useRef } from "react";

const LENGTH = 6;

export default function OtpInput({
  value = "",
  onChange,
  onComplete,
  disabled = false,
  invalid = false,
  autoFocus = false,
  ariaLabel = "Six-digit email verification code",
}) {
  const inputs = useRef([]);
  const submitted = useRef("");

  const digits = useMemo(() => {
    return Array.from({ length: LENGTH }, (_, index) => value[index] ?? "");
  }, [value]);

  useEffect(() => {
    if (autoFocus) inputs.current[0]?.focus();
  }, [autoFocus]);

  useEffect(() => {
    if (!value) {
      submitted.current = "";
      inputs.current[0]?.focus();
    }
  }, [value]);

  function focusAt(index) {
    const target = Math.max(0, Math.min(LENGTH - 1, index));
    inputs.current[target]?.focus();
  }

  function setValue(next) {
    const clean = next.replace(/\D/g, "").slice(0, LENGTH);
    if (clean !== value) onChange?.(clean);
    if (clean.length === LENGTH && clean !== submitted.current) {
      submitted.current = clean;
      onComplete?.(clean);
    } else if (clean.length < LENGTH) {
      submitted.current = "";
    }
  }

  function handleChange(index, raw) {
    const numeric = raw.replace(/\D/g, "");
    if (!numeric) {
      setValue(value.slice(0, index) + value.slice(index + 1));
      if (value.length > index) focusAt(index);
      else focusAt(index - 1);
      return;
    }

    if (numeric.length > 1) {
      const joined = (value.slice(0, index) + numeric).slice(0, LENGTH);
      setValue(joined);
      focusAt(Math.min(joined.length, LENGTH - 1));
      return;
    }

    const joined = (value.slice(0, index) + numeric + value.slice(index + 1)).slice(
      0,
      LENGTH,
    );
    setValue(joined);
    if (index + 1 < LENGTH && joined.length > index) focusAt(index + 1);
  }

  function handleKeyDown(index, event) {
    if (event.key === "Backspace") {
      event.preventDefault();
      if (!digits[index] && index > 0) {
        setValue(value.slice(0, index - 1));
        focusAt(index - 1);
      } else {
        setValue(value.slice(0, index) + value.slice(index + 1));
        focusAt(index);
      }
      return;
    }
    if (event.key === "Delete") {
      event.preventDefault();
      setValue(value.slice(0, index) + value.slice(index + 1));
      focusAt(index);
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusAt(index - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      focusAt(index + 1);
    }
  }

  function handlePaste(index, event) {
    event.preventDefault();
    const pasted = event.clipboardData?.getData("text")?.replace(/\D/g, "") ?? "";
    if (!pasted) return;
    const joined = (value.slice(0, index) + pasted).slice(0, LENGTH);
    setValue(joined);
    focusAt(Math.min(joined.length, LENGTH - 1));
  }

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="grid grid-cols-6 gap-2"
    >
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(element) => {
            inputs.current[index] = element;
          }}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          maxLength={1}
          value={digit}
          disabled={disabled}
          aria-label={`${ariaLabel} digit ${index + 1}`}
          aria-invalid={invalid || undefined}
          onChange={(event) => handleChange(index, event.target.value)}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={(event) => handlePaste(index, event)}
          className={`h-12 w-full min-w-0 rounded-xl border bg-black/20 text-center text-lg font-black tracking-widest text-white outline-none transition-colors focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-wait disabled:opacity-50 ${
            invalid
              ? "border-red-500/60 text-red-200"
              : digit
                ? "border-indigo-400/40"
                : "border-white/10"
          }`}
        />
      ))}
    </div>
  );
}
