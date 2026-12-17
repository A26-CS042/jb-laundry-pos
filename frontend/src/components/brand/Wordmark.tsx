import React from 'react';
import { cn } from '../../lib/utils';
import wordmarkSrc from '../../assets/brand/jb-wordmark.png';

/** Logo dari Figma Mockup 3 (node 452:142): potongan persis dari lembar merek, rasio 1355:298. */
export function Wordmark({ className }: { className?: string }): JSX.Element {
  return (
    <img
      src={wordmarkSrc}
      alt="JB Laundry — Java Brothers"
      width={157}
      height={35}
      decoding="async"
      className={cn('block h-[35px] w-auto shrink-0 object-contain', className)}
      draggable={false}
    />
  );
}

export default Wordmark;
