import React, { useEffect, useRef } from 'react';
import NumberFlow from '@number-flow/react';
import { normalizeTargetNumber } from '../../utils/animatedNumberUtils.ts';

export const MOTION_COUNTER_EASE = [0.22, 1, 0.36, 1] as const;

export interface AnimatedNumberProps {
  value: number | string | null | undefined;
  prefix?: string;
  suffix?: string;
  formatter?: (val: number) => string;
  decimals?: number;
  className?: string;
  testId?: string;
}

function inferPrefixSuffix(formatter?: (val: number) => string): {
  prefix: string;
  suffix: string;
} {
  if (!formatter) return { prefix: '', suffix: '' };
  try {
    const sample = formatter(0);
    const match = sample.match(/^([^0-9-]*)-?0(?:\.0+)?(.*)$/);
    if (match) {
      return {
        prefix: match[1] || '',
        suffix: match[2] || '',
      };
    }
  } catch {
    // Fallback to empty affixes
  }
  return { prefix: '', suffix: '' };
}

export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  prefix,
  suffix,
  formatter,
  decimals = 0,
  className = '',
  testId,
}) => {
  const target = normalizeTargetNumber(value);
  const prevRef = useRef<number | null>(null);
  const trend: 1 | -1 | 0 =
    prevRef.current === null
      ? 0
      : target > prevRef.current
      ? 1
      : target < prevRef.current
      ? -1
      : 0;

  useEffect(() => {
    prevRef.current = target;
  }, [target]);

  const inferred = prefix === undefined && suffix === undefined ? inferPrefixSuffix(formatter) : null;
  const resolvedPrefix = prefix !== undefined ? prefix : inferred?.prefix || '';
  const resolvedSuffix = suffix !== undefined ? suffix : inferred?.suffix || '';

  return (
    <span
      data-testid={testId}
      data-target-value={target}
      className={`inline-flex items-baseline tabular-nums ${className}`}
    >
      <NumberFlow
        value={target}
        prefix={resolvedPrefix || undefined}
        suffix={resolvedSuffix || undefined}
        trend={trend}
        format={{
          maximumFractionDigits: decimals,
          minimumFractionDigits: decimals,
        }}
        transformTiming={{ duration: 540, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
        spinTiming={{ duration: 540, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
        opacityTiming={{ duration: 280, easing: 'ease-out' }}
        respectMotionPreference
        willChange
      />
    </span>
  );
};
