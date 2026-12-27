export const SITE_MOBILE_BREAKPOINT_PX = 768;
export const SITE_MOBILE_QUERY = `(max-width: ${SITE_MOBILE_BREAKPOINT_PX}px)`;
export const TOUCH_POINTER_QUERY = "(pointer: coarse), (hover: none)";
export const TOUCH_OR_MOBILE_QUERY = `${TOUCH_POINTER_QUERY}, ${SITE_MOBILE_QUERY}`;
