import React from 'react';
import { motion, useReducedMotion, Variants } from 'motion/react';

const GROUP: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.1 } },
};

/** Entrance bertahap untuk momen yang jarang (muat pertama halaman). Jangan dipakai di interaksi rutin. */
export function RevealGroup({ children, className }: { children: React.ReactNode; className?: string }): JSX.Element {
  return (
    <motion.div className={className} initial="hidden" animate="visible" variants={GROUP}>
      {children}
    </motion.div>
  );
}

export function RevealItem({ children, className }: { children: React.ReactNode; className?: string }): JSX.Element {
  const reduceMotion = useReducedMotion();
  // Blur tidak ikut dimatikan oleh MotionConfig, jadi cabangkan manual saat reduced motion.
  const variants: Variants = reduceMotion
    ? { hidden: { opacity: 0 }, visible: { opacity: 1, transition: { duration: 0.3, ease: 'easeOut' } } }
    : {
        hidden: { opacity: 0, y: 12, filter: 'blur(4px)' },
        visible: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.3, ease: 'easeOut' } },
      };
  return (
    <motion.div className={className} variants={variants}>
      {children}
    </motion.div>
  );
}
