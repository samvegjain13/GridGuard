import { useEffect, useRef, useState } from 'react';
import { animate } from 'motion/react';

interface Props {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  duration?: number;
  style?: React.CSSProperties;
  className?: string;
}

/** Instrument-style counter — springs to new values as live data ticks in. */
export default function AnimatedNumber({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  duration = 0.7,
  style,
  className,
}: Props) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);
  const firstRef = useRef(true);

  useEffect(() => {
    if (firstRef.current) {
      firstRef.current = false;
      prevRef.current = value;
      setDisplay(value);
      return;
    }
    const from = prevRef.current;
    prevRef.current = value;
    if (from === value) return;

    const controls = animate(from, value, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setDisplay(v),
    });
    return () => controls.stop();
  }, [value, duration]);

  return (
    <span className={className} style={style}>
      {prefix}
      {display.toLocaleString(undefined, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}
      {suffix}
    </span>
  );
}
