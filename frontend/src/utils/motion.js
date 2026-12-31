/**
 * RoadWatch Precision Motion System (Civic Audit)
 * Authoritative, fast, GPU-composited transitions using transform & opacity only.
 */

export const EASE_AUDIT = [0.22, 1, 0.36, 1];

export const MOTION_DURATION = {
  click: 0.14,
  popover: 0.15,
  tab: 0.2,
  modal: 0.18,
  page: 0.19,
  drawer: 0.24,
  hud: 0.22,
};

export const tabIndicatorTransition = {
  type: 'tween',
  duration: MOTION_DURATION.tab,
  ease: EASE_AUDIT,
};

/** Standard content route entry (opacity + subtle 6px lift) */
export const pageTransition = {
  initial: { opacity: 0, y: 6 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: MOTION_DURATION.page, ease: EASE_AUDIT },
  },
};

/**
 * Leaflet-safe route entry: opacity ONLY.
 * Never apply CSS transform to an ancestor of the Leaflet map container.
 */
export const mapPageTransition = {
  initial: { opacity: 0 },
  animate: {
    opacity: 1,
    transition: { duration: MOTION_DURATION.page, ease: EASE_AUDIT },
  },
};

/** Right-docked slide-over drawers (RoadDetailDrawer, AuditAssistantDrawer) */
export const drawerRightVariants = {
  initial: { x: '100%' },
  animate: {
    x: 0,
    transition: { duration: MOTION_DURATION.drawer, ease: EASE_AUDIT },
  },
  exit: {
    x: '100%',
    transition: { duration: 0.2, ease: EASE_AUDIT },
  },
};

/** Left-docked floating panels (RoutePlannerPanel) */
export const drawerLeftVariants = {
  initial: { opacity: 0, x: -16 },
  animate: {
    opacity: 1,
    x: 0,
    transition: { duration: MOTION_DURATION.hud, ease: EASE_AUDIT },
  },
  exit: {
    opacity: 0,
    x: -14,
    transition: { duration: 0.16, ease: EASE_AUDIT },
  },
};

export const panelSlideVariants = drawerLeftVariants;

/** Top-docked floating HUD banner (DriveModeHUD) */
export const hudSlideVariants = {
  initial: { opacity: 0, y: -12 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: MOTION_DURATION.hud, ease: EASE_AUDIT },
  },
  exit: {
    opacity: 0,
    y: -10,
    transition: { duration: 0.16, ease: EASE_AUDIT },
  },
};

/** Crisp dropdown, tooltip, & formula popovers */
export const popoverVariants = {
  initial: { opacity: 0, scale: 0.96, y: -4 },
  animate: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: { duration: MOTION_DURATION.popover, ease: EASE_AUDIT },
  },
  exit: {
    opacity: 0,
    scale: 0.97,
    y: -3,
    transition: { duration: 0.12, ease: EASE_AUDIT },
  },
};

/** Centered modal dialog panel */
export const modalVariants = {
  initial: { opacity: 0, scale: 0.96, y: 6 },
  animate: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: { duration: MOTION_DURATION.modal, ease: EASE_AUDIT },
  },
  exit: {
    opacity: 0,
    scale: 0.97,
    y: 4,
    transition: { duration: 0.14, ease: EASE_AUDIT },
  },
};

/** Subtle overlay backdrop fade */
export const backdropVariants = {
  initial: { opacity: 0 },
  animate: {
    opacity: 1,
    transition: { duration: MOTION_DURATION.modal, ease: EASE_AUDIT },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.15, ease: EASE_AUDIT },
  },
};

/** Bottom-right toast stack items */
export const toastVariants = {
  initial: { opacity: 0, y: 16, scale: 0.98 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.2, ease: EASE_AUDIT },
  },
  exit: {
    opacity: 0,
    y: 12,
    scale: 0.98,
    transition: { duration: 0.15, ease: EASE_AUDIT },
  },
};

/** Tight Civic Audit stagger (35ms per item, fast total settle) */
export const staggerContainer = {
  initial: {},
  animate: {
    transition: {
      staggerChildren: 0.035,
      delayChildren: 0.02,
    },
  },
};

export const staggerItem = {
  initial: { opacity: 0, y: 6 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.18, ease: EASE_AUDIT },
  },
};

/** Mobile menu dropdown animation */
export const mobileMenuVariants = {
  initial: { opacity: 0, y: -8 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.18, ease: EASE_AUDIT },
  },
  exit: {
    opacity: 0,
    y: -6,
    transition: { duration: 0.14, ease: EASE_AUDIT },
  },
};

/** Step panel transition inside AI Inspector & Flowchart detail strip */
export const stepSwapVariants = {
  initial: { opacity: 0, y: 6 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.18, ease: EASE_AUDIT },
  },
  exit: {
    opacity: 0,
    y: -4,
    transition: { duration: 0.13, ease: EASE_AUDIT },
  },
};
