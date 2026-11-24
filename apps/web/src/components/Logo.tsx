interface LogoProps {
  /** 'lg' on the login page, 'sm' in the top bar. */
  size?: 'sm' | 'lg';
}

const SIZES = {
  sm: { mark: 60, text: 42 },
  lg: { mark: 88, text: 60 },
} as const;

/** The Inkwell mark plus the wordmark: "Ink" upright, "well" in italics. */
export function Logo({ size = 'sm' }: LogoProps) {
  const { mark, text } = SIZES[size];
  return (
    <span className="logo">
      <img src="/brand/mark.svg" alt="" width={mark} height={mark} />
      <span className="wordmark" style={{ fontSize: text }}>
        Ink<em>well</em>
      </span>
    </span>
  );
}
