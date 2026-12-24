interface SliderFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
  onChange: (value: number) => void;
}

export function SliderField({ label, value, format, onChange, ...range }: SliderFieldProps) {
  return (
    <label className="block">
      <span className="flex justify-between">
        {label}
        <span className="text-muted tabular-nums">{format(value)}</span>
      </span>
      <input
        type="range"
        value={value}
        {...range}
        aria-valuetext={format(value)}
        onChange={(event) => onChange(event.target.valueAsNumber)}
        className="mt-2 w-full cursor-pointer accent-signal"
      />
    </label>
  );
}
