import styles from "./NightSky.module.css";

/** 月亮、海面和水里的月光。#night-ripple 也给水里的倒影用。 */
export default function NightSky() {
  return (
    <div className={styles.sky} aria-hidden="true">
      <i className={styles.moon} />
      <i className={styles.sea} />
      <i className={styles.glint} />
      <i className={styles.glint} />
      <svg width="0" height="0">
        <filter id="night-ripple" x="-4%" width="108%">
          <feTurbulence type="fractalNoise" baseFrequency=".004 .09" numOctaves="2" seed="4" />
          <feDisplacementMap in="SourceGraphic" scale="26" xChannelSelector="R" yChannelSelector="A" />
        </filter>
      </svg>
    </div>
  );
}
