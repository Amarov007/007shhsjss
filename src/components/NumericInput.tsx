import React, { useEffect, useState } from 'react';

interface NumericInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: number | null | undefined;
  onValueChange: (val: number) => void;
  fallbackValue?: number;
  min?: number;
  max?: number;
  integer?: boolean;
  allowNegative?: boolean;
}

/**
 * Controlled numeric input that keeps raw string state while typing so clearing
 * the field does NOT snap back to 0; parses & clamps cleanly on blur.
 */
export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onValueChange,
  fallbackValue = 0,
  min,
  max,
  integer = false,
  allowNegative = false,
  onBlur,
  ...rest
}) => {
  const [raw, setRaw] = useState<string>(
    value !== undefined && value !== null && Number.isFinite(value) ? String(value) : ''
  );
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setRaw(
        value !== undefined && value !== null && Number.isFinite(value) ? String(value) : ''
      );
    }
  }, [value, isFocused]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    const pattern = allowNegative
      ? integer
        ? /^-?\d*$/
        : /^-?\d*\.?\d*$/
      : integer
      ? /^\d*$/
      : /^\d*\.?\d*$/;

    if (next === '' || pattern.test(next)) {
      setRaw(next);
      if (next !== '' && next !== '-' && next !== '.' && next !== '-.') {
        const parsed = integer ? parseInt(next, 10) : parseFloat(next);
        if (Number.isFinite(parsed)) {
          onValueChange(parsed);
        }
      }
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    setIsFocused(false);
    let parsed = integer ? parseInt(raw, 10) : parseFloat(raw);
    if (!Number.isFinite(parsed)) {
      parsed = fallbackValue;
    }
    if (min !== undefined && parsed < min) parsed = min;
    if (max !== undefined && parsed > max) parsed = max;
    if (integer) parsed = Math.trunc(parsed);

    setRaw(String(parsed));
    onValueChange(parsed);
    onBlur?.(e);
  };

  return (
    <input
      {...rest}
      type="text"
      inputMode={integer && !allowNegative ? 'numeric' : 'decimal'}
      dir="ltr"
      value={raw}
      onFocus={(e) => {
        setIsFocused(true);
        rest.onFocus?.(e);
      }}
      onChange={handleChange}
      onBlur={handleBlur}
    />
  );
};
