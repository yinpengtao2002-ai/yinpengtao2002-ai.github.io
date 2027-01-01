"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import SiteBar from "@/components/layout/SiteBar";
import { createWheelSteps } from "@/lib/site/wheelSteps";
import Sky from "./Sky";
import styles from "./Sea.module.css";

type Base = {
  /** 地址里 # 后面那段：打开过哪个，返回时就停在哪个 */
  id: string;
  name: string;
  href: string;
  line: string;
  action: string;
};

/** 能打开用的是一块亮着的屏幕，文章是一本摊开的书。 */
export type Exhibit = Base & (
  | { kind: "screen"; picture: string; alt: string; standalone?: boolean }
  | { kind: "book"; date: string; credit: string; opening: string[] }
);

export type ExhibitGroup = { id: string; label?: string; items: Exhibit[] };

type SeaProps = {
  /** 当前页的地址，用来标出导航里的这一项 */
  path: string;
  title: string;
  intro: string;
  groups: ExhibitGroup[];
};

const onHashChange = (notify: () => void) => {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
};

/** 只在标点后面换行。不用 word-break: keep-all，Safari 会连标点后面也不换，把字挤出屏幕。 */
const clauses = (text: string) =>
  text.match(/[^，。、]+[，。、]?/g)!.map((part, i) => <span key={i} className={styles.clause}>{part}</span>);

function ExhibitLink({ item, children, ...rest }: {
  item: Exhibit;
  children: ReactNode;
  className?: string;
  tabIndex?: number;
  draggable?: boolean;
  "aria-current"?: "true";
  onClick: (event: MouseEvent) => void;
  onFocus?: (event: { currentTarget: HTMLElement }) => void;
}) {
  // 独立页面是整份 HTML，用 Next 的 Link 会把它当路由数据提前下载。
  return item.kind === "screen" && item.standalone
    ? <a href={`${item.href}/`} {...rest}>{children}</a>
    : <Link href={item.href} {...rest}>{children}</Link>;
}

function Screen({ item, first, mirror }: { item: Extract<Exhibit, { kind: "screen" }>; first: boolean; mirror?: boolean }) {
  return (
    <picture className={styles.screen}>
      <img src={item.picture} alt={mirror ? "" : item.alt} draggable={false} fetchPriority={first ? "high" : "low"} />
    </picture>
  );
}

function Book({ item }: { item: Extract<Exhibit, { kind: "book" }> }) {
  return (
    <div className={styles.book}>
      <div className={styles.cover}>
        <strong>{clauses(item.name)}</strong>
        <span>{item.credit}</span>
        <time dateTime={item.date}>{item.date.replaceAll("-", ".")}</time>
      </div>
      <div className={styles.text}><div>{item.opening.map((text, i) => <p key={i}>{text}</p>)}</div></div>
    </div>
  );
}

/** 一屏放得下、不用往下滚的时候，滚轮才归切换用 */
const oneScreen = () => document.documentElement.scrollHeight <= window.innerHeight + 1;

/**
 * 一片海，一次亮一样东西；换下一个时，旧的沉进水里，新的升上来，倒影跟着动。
 * 滚轮、方向键、手指划动都能换，到头接着从第一个开始。名字点一下换到它，再点一下打开。
 */
export default function Sea({ path, title, intro, groups }: SeaProps) {
  const items = groups.flatMap((group) => group.items);
  const count = items.length;
  const page = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number }>(undefined);
  const [picked, setPicked] = useState<number>();
  const [stepped, setStepped] = useState(false);
  const hash = useSyncExternalStore(onHashChange, () => window.location.hash.slice(1), () => "");
  const start = items.findIndex(({ id }) => id === hash);
  const group = groups.find(({ id }) => id === hash);
  const on = picked ?? (start >= 0 ? start : group ? items.indexOf(group.items[0]) : 0);

  const step = (by: number) => {
    setPicked((on + by + count) % count);
    setStepped(true);
  };
  const latestStep = useRef(step);
  useEffect(() => { latestStep.current = step; });

  useEffect(() => {
    const element = page.current!;
    const steps = createWheelSteps();
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) || !oneScreen()) return;
      event.preventDefault();
      // 火狐按行计数，一行约 40 像素
      const by = steps(event.deltaY * (event.deltaMode === 1 ? 40 : 1), event.timeStamp);
      if (by) latestStep.current(by);
    };
    const key = (event: KeyboardEvent) => {
      if ((event.key !== "ArrowDown" && event.key !== "ArrowUp") || event.metaKey || event.ctrlKey || event.altKey || !oneScreen()) return;
      event.preventDefault();
      latestStep.current(event.key === "ArrowDown" ? 1 : -1);
    };
    element.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", key);
    return () => {
      element.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", key);
    };
  }, []);

  // 名字多到左边放不下时，整列跟着挪，亮着的那个始终看得见；放得下就不动。
  // 说明的展开收起还在动画里，所以按动画结束后的高度算。
  useEffect(() => {
    const box = list.current!;
    const names = box.firstElementChild as HTMLElement;
    const place = () => {
      const entries = [...names.querySelectorAll("li")];
      const more = entries.map((entry) => entry.lastElementChild as HTMLElement);
      const open = more[on].firstElementChild!.scrollHeight;
      const sum = (parts: HTMLElement[]) => parts.reduce((total, { offsetHeight }) => total + offsetHeight, 0);
      const top = entries[on].offsetTop - sum(more.slice(0, on));
      const end = names.offsetHeight - sum(more) + open - box.clientHeight;
      const middle = top + (entries[on].offsetHeight - more[on].offsetHeight + open - box.clientHeight) / 2;
      const shift = Math.round(Math.max(0, Math.min(middle, end)));
      names.style.setProperty("--shift", `${-shift}px`);
      box.toggleAttribute("data-above", shift > 1);
      box.toggleAttribute("data-below", shift < end - 1);
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(box);
    watch.observe(names);
    return () => watch.disconnect();
  }, [on]);

  const pointerDown = (event: PointerEvent) => {
    touch.current = event.pointerType === "touch" ? { x: event.clientX, y: event.clientY } : undefined;
  };
  const pointerUp = (event: PointerEvent) => {
    if (!touch.current) return;
    const x = touch.current.x - event.clientX;
    const y = touch.current.y - event.clientY;
    touch.current = undefined;
    const far = Math.abs(x) > Math.abs(y) ? x : oneScreen() ? y : 0;
    if (Math.abs(far) > 40) step(Math.sign(far));
  };

  const open = (event: MouseEvent, index: number) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    if (index !== on) {
      event.preventDefault();
      setPicked(index);
      return;
    }
    // 记进地址里，从模型或文章返回时还停在这个
    window.history.replaceState(window.history.state, "", `#${items[index].id}`);
  };

  return (
    <Sky
      className={styles.page}
      ref={page}
      style={{ "--rows": count + groups.filter(({ label }) => label).length } as CSSProperties}
      onPointerDown={pointerDown}
      onPointerUp={pointerUp}
      onPointerCancel={() => { touch.current = undefined; }}
    >
      <SiteBar current={path} />
      <div className={styles.head}>
        <h1>{title}</h1>
        <p>{clauses(intro)}</p>
      </div>

      <div className={styles.stage}>
        <div className={styles.above}>
          {items.map((item, index) => (
            <div key={item.id} className={styles.item} data-on={index === on || undefined}>
              <ExhibitLink item={item} tabIndex={-1} draggable={false} onClick={(event) => open(event, index)}>
                {item.kind === "screen" ? <Screen item={item} first={index === 0} /> : <Book item={item} />}
              </ExhibitLink>
            </div>
          ))}
        </div>
        <div className={styles.below} aria-hidden="true">
          {items.map((item, index) => (
            <div key={item.id} className={styles.item} data-on={index === on || undefined}>
              <div className={styles.mirror}>
                {item.kind === "screen" ? <Screen item={item} first={index === 0} mirror /> : <div className={`${styles.book} ${styles.blank}`}><i /><i /></div>}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className={styles.list} ref={list}>
        <div className={styles.names}>
          {groups.map(({ id, label, items: own }) => (
            <section key={id} aria-label={label}>
              {label && <h2 className={styles.label}>{label}</h2>}
              <ul>
                {own.map((item) => {
                  const index = items.indexOf(item);
                  return (
                    <li key={item.id} className={styles.entry} data-on={index === on || undefined}>
                      <ExhibitLink
                        item={item}
                        className={styles.name}
                        aria-current={index === on ? "true" : undefined}
                        onClick={(event) => open(event, index)}
                        // 键盘走到哪个就亮哪个；鼠标按下也会触发 focus，那一下留给 click
                        onFocus={({ currentTarget }) => { if (currentTarget.matches(":focus-visible")) setPicked(index); }}
                      >
                        {item.name}
                      </ExhibitLink>
                      <div className={styles.more}>
                        <div>
                          <p>{clauses(item.line)}</p>
                          <ExhibitLink item={item} className={styles.action} tabIndex={-1} onClick={(event) => open(event, index)}>
                            {item.action}
                            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 8h11M9 3.5 13.5 8 9 12.5" /></svg>
                          </ExhibitLink>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>
      <p className={styles.hint} data-done={stepped || undefined}>
        <svg viewBox="0 0 16 22" aria-hidden="true"><rect x="1.5" y="1.5" width="13" height="19" rx="6.5" /><path d="M8 6v3.5" /></svg>
        滚轮切换
      </p>
    </Sky>
  );
}
