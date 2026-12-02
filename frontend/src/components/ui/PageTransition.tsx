import { motion, type Variants } from 'motion/react';
import type { ReactNode } from 'react';

/* Shared choreography for the whole console.
   Pages mount inside <PageTransition>; grids use <Stagger>/<StaggerItem>. */

export const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const pageVariants: Variants = {
  initial: { opacity: 0, y: 14 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.45, ease: EASE_OUT, staggerChildren: 0.05, delayChildren: 0.06 },
  },
  exit: { opacity: 0, y: -8, transition: { duration: 0.18, ease: 'easeIn' } },
};

export const itemVariants: Variants = {
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE_OUT } },
};

/** Route-level wrapper — gives every page the same entrance choreography. */
export default function PageTransition({ routeKey, children }: { routeKey: string; children: ReactNode }) {
  return (
    <motion.div
      key={routeKey}
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
    >
      {children}
    </motion.div>
  );
}
