import type { PageTheme } from '../lib/usePageTheme';

interface PageToggleProps {
  value: PageTheme;
  onChange: (theme: PageTheme) => void;
}

const OPTIONS: { value: PageTheme; label: string }[] = [
  { value: 'paper', label: 'Paper' },
  { value: 'night', label: 'Night' },
];

// The Paper / Night switch in the editor bar
export function PageToggle({ value, onChange }: PageToggleProps) {
  return (
    <div className="segmented" role="group" aria-label="Page colour">
      {OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => {
            onChange(option.value);
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
