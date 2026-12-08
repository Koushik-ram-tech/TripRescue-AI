'use client';

interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  direction?: 'up' | 'down' | 'left' | 'right';
}

// Keep content visible without viewport observers or animation timing. The legacy
// props remain compatible with existing sections; calm travel pages need no reveal effect.
export function ScrollReveal({ children, className = '' }: ScrollRevealProps) {
  return <div className={className}>{children}</div>;
}
