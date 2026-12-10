interface BrandLogoProps {
  paused?: boolean;
  size?: number;
  className?: string;
}

export function BrandLogo({
  paused = false,
  size = 32,
  className = '',
}: BrandLogoProps) {
  return (
    <img
      src="/icon/logo.svg"
      alt=""
      width={size}
      height={size}
      draggable={false}
      className={`shrink-0 select-none transition-all ${
        paused ? 'grayscale opacity-55' : ''
      } ${className}`}
    />
  );
}
