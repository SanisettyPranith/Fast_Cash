import React from 'react';

export const formatIndianNumberString = (rawVal) => {
  const s = String(rawVal ?? '').replace(/,/g, '').replace(/[^\d.]/g, '');
  if (!s) return '';
  const dotIdx = s.indexOf('.');
  let intPart = dotIdx >= 0 ? s.slice(0, dotIdx) : s;
  const decPart = dotIdx >= 0 ? `.${s.slice(dotIdx + 1).replace(/\./g, '')}` : '';
  if (intPart.length > 1) {
    intPart = intPart.replace(/^0+(?=\d)/, '');
  }
  if (!intPart) {
    return decPart ? `0${decPart}` : '';
  }
  if (intPart.length <= 3) {
    return `${intPart}${decPart}`;
  }
  const lastThree = intPart.slice(-3);
  const leading = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${leading},${lastThree}${decPart}`;
};

export const parseCleanAmountString = (rawVal) => {
  const cleaned = String(rawVal ?? '').replace(/,/g, '').replace(/[^\d.]/g, '');
  if (!cleaned) return '';
  const parts = cleaned.split('.');
  if (parts.length <= 1) return parts[0];
  return `${parts[0]}.${parts.slice(1).join('')}`;
};

export default function AmountInput({
  value = '',
  onChange,
  id,
  ariaLabel,
  placeholder = '',
  className = '',
  required = false,
  disabled = false,
  readOnly = false,
  ...rest
}) {
  const displayValue = formatIndianNumberString(value);

  return (
    <input
      {...rest}
      id={id}
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      value={displayValue}
      onChange={(e) => {
        const clean = parseCleanAmountString(e.target.value);
        if (typeof onChange === 'function') {
          onChange(clean);
        }
      }}
      onWheel={(e) => e.currentTarget.blur()}
      placeholder={placeholder}
      className={className}
      required={required}
      disabled={disabled}
      readOnly={readOnly}
    />
  );
}
