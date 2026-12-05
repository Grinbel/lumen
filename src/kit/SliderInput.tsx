import { useId, type ReactNode } from 'react';
import { formatNumber } from './scale';

export interface SliderInputProps {
  label: ReactNode;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (v: number) => void;
  /** Called when the learner releases the slider (pointer up or key up). Check answers here. */
  onCommit?: (v: number) => void;
  /** Formats the displayed value (default: French number format). */
  format?: (v: number) => string;
}

/** A native range input with a visible label and the current value. */
export function SliderInput({ label, min, max, step = 0.01, value, onChange, onCommit, format = formatNumber }: SliderInputProps) {
  const id = useId();
  const commit = (e: { currentTarget: HTMLInputElement }) => onCommit?.(Number(e.currentTarget.value));
  return (
    <div className="kit-slider">
      <label className="kit-slider-label" htmlFor={id}>
        <span>{label}</span>
        <output className="kit-slider-value" htmlFor={id}>
          {format(value)}
        </output>
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.currentTarget.value))}
        onPointerUp={commit}
        onKeyUp={commit}
      />
    </div>
  );
}
