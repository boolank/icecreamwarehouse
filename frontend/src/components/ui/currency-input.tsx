"use client";

import React, { useState, useEffect } from "react";

interface CurrencyInputProps {
  value: number;
  onChange: (value: number) => void;
  prefix?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  min?: number;
  max?: number;
  allowDecimals?: boolean;
  id?: string;
  name?: string;
}

export function CurrencyInput({
  value,
  onChange,
  prefix = "Rp",
  placeholder = "0",
  disabled = false,
  required = false,
  className = "",
  min = 0,
  max,
  allowDecimals = false,
  id,
  name,
}: CurrencyInputProps) {
  // Format numeric value to Indonesian currency string (e.g. 59460 -> "59.460")
  const formatNumber = (num: number | undefined | null): string => {
    if (num === undefined || num === null || isNaN(num) || num === 0) return "";
    return new Intl.NumberFormat("id-ID", {
      maximumFractionDigits: allowDecimals ? 2 : 0,
    }).format(num);
  };

  const [displayValue, setDisplayValue] = useState<string>(formatNumber(value));

  // Sync external value changes
  useEffect(() => {
    setDisplayValue(formatNumber(value));
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (!raw.trim()) {
      setDisplayValue("");
      onChange(0);
      return;
    }

    if (allowDecimals) {
      // Support comma or dot as decimal separator
      const normalized = raw.replace(/\./g, "").replace(",", ".");
      const clean = normalized.replace(/[^0-9.]/g, "");
      const parsed = parseFloat(clean);
      if (isNaN(parsed)) {
        setDisplayValue("");
        onChange(0);
        return;
      }
      let finalVal = parsed;
      if (max !== undefined && finalVal > max) finalVal = max;
      if (min !== undefined && finalVal < min) finalVal = min;
      setDisplayValue(clean);
      onChange(finalVal);
    } else {
      // Strictly integer Rupiah
      const cleanDigits = raw.replace(/\D/g, "");
      if (!cleanDigits) {
        setDisplayValue("");
        onChange(0);
        return;
      }
      let numericVal = parseInt(cleanDigits, 10);
      if (max !== undefined && numericVal > max) numericVal = max;
      if (min !== undefined && numericVal < min) numericVal = min;

      setDisplayValue(new Intl.NumberFormat("id-ID").format(numericVal));
      onChange(numericVal);
    }
  };

  const handleBlur = () => {
    setDisplayValue(formatNumber(value));
  };

  return (
    <div className="relative flex items-center w-full">
      {prefix && (
        <span className="absolute left-2.5 text-xs font-semibold text-slate-400 select-none pointer-events-none">
          {prefix}
        </span>
      )}
      <input
        type="text"
        inputMode={allowDecimals ? "decimal" : "numeric"}
        id={id}
        name={name}
        disabled={disabled}
        required={required}
        value={displayValue}
        onChange={handleChange}
        onBlur={handleBlur}
        placeholder={placeholder}
        className={`w-full ${prefix ? "pl-9" : "pl-3"} pr-3 py-1.5 text-xs font-mono font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/50 ${
          disabled ? "opacity-50 cursor-not-allowed bg-slate-100 dark:bg-slate-900" : ""
        } ${className}`}
      />
    </div>
  );
}
