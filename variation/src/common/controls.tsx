"use client";

import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "motion/react";
import {
  KeyboardEvent,
  PointerEvent,
  ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Faces } from "./Faces";
import { SettledFlash } from "./SettledFlash";
import { CARRIAGE, CELL, GRAB, HEIGHT, INSTANT } from "./motion";

export type Preset<T> = { label: string; value: T; hint?: string };

const SEGMENT = {
  md: "px-1.5 py-[5px] text-center text-[12.5px] font-medium leading-4 whitespace-nowrap",
  lg: "px-2 py-[7px] text-center text-[13px] font-semibold uppercase leading-4 tracking-[0.04em] whitespace-nowrap",
} as const;

export function FieldLabel({
  id,
  children,
  className = "",
}: {
  id?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      id={id}
      className={`text-[11px] font-semibold uppercase tracking-[0.08em] text-muted ${className}`}
    >
      {children}
    </span>
  );
}

type Cell = { left: number; top: number; width: number; height: number };

function sameCells(a: Cell[], b: Cell[]) {
  return (
    a.length === b.length &&
    a.every(
      (c, i) =>
        c.left === b[i].left &&
        c.top === b[i].top &&
        c.width === b[i].width &&
        c.height === b[i].height,
    )
  );
}

export function Segmented<T>({
  label,
  options,
  value,
  onChange,
  disabled,
  size = "md",
  showLabel = true,
  renderLabel,
  minCellWidth,
}: {
  label: string;
  options: Preset<T>[];
  value: T;
  onChange: (v: T) => void;
  disabled?: boolean;
  size?: keyof typeof SEGMENT;
  showLabel?: boolean;
  renderLabel?: (option: Preset<T>, index: number) => ReactNode;
  minCellWidth?: number;
}) {
  const segment = SEGMENT[size];
  const count = Math.max(1, options.length);
  const template = minCellWidth
    ? `repeat(auto-fit, minmax(${minCellWidth}px, 1fr))`
    : `repeat(${count}, 1fr)`;
  const index = options.findIndex((o) => o.value === value);
  const hasThumb = index >= 0;

  const grid = useRef<HTMLDivElement>(null);
  const labels = useRef<(HTMLSpanElement | null)[]>([]);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const [cells, setCells] = useState<Cell[]>([]);
  const [gridWidth, setGridWidth] = useState(0);
  const [hovered, setHovered] = useState(-1);
  const reduced = useReducedMotion();

  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const w = useMotionValue(0);
  const h = useMotionValue(0);
  const maskX = useTransform(x, (v) => -v);
  const maskY = useTransform(y, (v) => -v);
  const lastIndex = useRef(-1);

  useLayoutEffect(() => {
    const el = grid.current;
    if (!el) return;
    const measure = () => {
      setGridWidth(el.clientWidth);
      const next = labels.current.slice(0, options.length).map((n) => ({
        left: n?.offsetLeft ?? 0,
        top: n?.offsetTop ?? 0,
        width: n?.offsetWidth ?? 0,
        height: n?.offsetHeight ?? 0,
      }));
      setCells((prev) => (sameCells(prev, next) ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    labels.current.forEach((n) => n && observer.observe(n));
    return () => observer.disconnect();
  }, [options.length]);

  useEffect(() => {
    const cell = cells[index];
    if (!cell) return;
    const moved = lastIndex.current !== -1 && lastIndex.current !== index;
    lastIndex.current = index;
    if (!moved || reduced) {
      x.jump(cell.left);
      y.jump(cell.top);
      w.jump(cell.width);
      h.jump(cell.height);
      return;
    }
    const animations = [
      animate(x, cell.left, CELL),
      animate(y, cell.top, CELL),
      animate(w, cell.width, CELL),
      animate(h, cell.height, CELL),
    ];
    return () => animations.forEach((a) => a.stop());
  }, [cells, index, reduced, x, y, w, h]);

  const ready = hasThumb && cells.length === options.length;

  const go = useCallback(
    (i: number) => {
      const option = options[i];
      if (!option || disabled) return;
      buttons.current[i]?.focus();
      if (option.value !== value) onChange(option.value);
    },
    [options, disabled, value, onChange],
  );

  const onKeyDown = (e: KeyboardEvent, i: number) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      go((i + 1) % count);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      go((i - 1 + count) % count);
    } else if (e.key === "Home") {
      e.preventDefault();
      go(0);
    } else if (e.key === "End") {
      e.preventDefault();
      go(count - 1);
    }
  };

  return (
    <div className="flex flex-col gap-1">
      {showLabel && <FieldLabel>{label}</FieldLabel>}
      <div
        role="radiogroup"
        aria-label={label}
        aria-disabled={disabled || undefined}
        className={[
          "fl-well relative select-none p-[3px] transition-opacity duration-300",
          disabled ? "opacity-40" : "",
        ].join(" ")}
      >
        <div
          ref={grid}
          className="relative grid"
          style={{ gridTemplateColumns: template, touchAction: "manipulation" }}
        >
          {options.map((o, i) => (
            <span
              key={o.label}
              ref={(node) => {
                labels.current[i] = node;
              }}
              aria-hidden
              className={[
                segment,
                "pointer-events-none transition-colors duration-150",
                hovered === i && i !== index ? "text-foreground" : "text-muted",
              ].join(" ")}
            >
              {renderLabel ? renderLabel(o, i) : o.label}
            </span>
          ))}

          <motion.div
            aria-hidden
            className="fl-lit pointer-events-none absolute left-0 top-0 overflow-hidden rounded-[2px]"
            style={{ width: w, height: h, x, y }}
            initial={false}
            animate={{ opacity: ready ? 1 : 0 }}
            transition={reduced ? INSTANT : CELL}
          >
            <motion.div
              className="absolute left-0 top-0 grid"
              style={{
                x: maskX,
                y: maskY,
                width: gridWidth,
                gridTemplateColumns: template,
              }}
              initial={false}
            >
              {options.map((o, i) => (
                <span key={o.label} className={`${segment} text-accent-ink`}>
                  {renderLabel ? renderLabel(o, i) : o.label}
                </span>
              ))}
            </motion.div>
          </motion.div>

          <div
            className="absolute inset-0 grid"
            style={{ gridTemplateColumns: template }}
            onPointerLeave={() => setHovered(-1)}
          >
            {options.map((o, i) => (
              <button
                key={o.label}
                ref={(node) => {
                  buttons.current[i] = node;
                }}
                type="button"
                role="radio"
                aria-checked={i === index}
                disabled={disabled}
                tabIndex={i === index || (!hasThumb && i === 0) ? 0 : -1}
                onClick={() => go(i)}
                onKeyDown={(e) => onKeyDown(e, i)}
                onPointerEnter={() => setHovered(i)}
                className={[
                  "rounded-[2px] outline-none focus-visible:shadow-[inset_0_0_0_1px_var(--accent)]",
                  disabled ? "cursor-not-allowed" : "cursor-pointer",
                ].join(" ")}
              >
                <span className="sr-only">{o.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function MorphLabel({
  simple,
  detailed,
  advanced,
}: {
  simple: ReactNode;
  detailed: ReactNode;
  advanced: boolean;
}) {
  return (
    <Faces
      active={advanced ? "detailed" : "simple"}
      className="justify-items-center"
      faces={[
        { key: "simple", node: simple },
        { key: "detailed", node: detailed },
      ]}
    />
  );
}

export function AdvancedToggle({
  open,
  onToggle,
  disabled,
}: {
  open: boolean;
  onToggle: (open: boolean) => void;
  disabled?: boolean;
}) {
  const reduced = useReducedMotion();
  return (
    <button
      type="button"
      aria-expanded={open}
      disabled={disabled}
      onClick={() => onToggle(!open)}
      className={[
        "fl-btn flex h-8 w-full items-center gap-2 px-3 text-left text-[12.5px] font-semibold uppercase tracking-[0.05em] text-foreground outline-none focus-visible:shadow-[inset_0_0_0_1px_var(--accent)]",
        disabled ? "cursor-not-allowed opacity-40" : "cursor-pointer",
      ].join(" ")}
    >
      <motion.svg
        aria-hidden
        viewBox="0 0 12 12"
        className="size-3 shrink-0 fill-current"
        initial={false}
        animate={{ rotate: open ? 90 : 0 }}
        transition={reduced ? INSTANT : CELL}
      >
        <path d="M4 1.5 8.5 6 4 10.5z" />
      </motion.svg>
      <span>Advanced settings</span>
      <span
        aria-hidden
        className={["fl-led ml-auto", open ? "fl-led-orange" : ""].join(" ")}
      />
    </button>
  );
}

export function Collapsible({
  open,
  children,
  className = "-mt-3.5",
  innerClassName = "flex flex-col gap-3.5 pt-3.5",
}: {
  open: boolean;
  children: ReactNode;
  className?: string;
  innerClassName?: string;
}) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    setHeight(el.offsetHeight);
    const observer = new ResizeObserver(() => setHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <motion.div
      initial={false}
      animate={{ height: open ? height : 0 }}
      transition={reduced ? INSTANT : HEIGHT}
      inert={!open}
      aria-hidden={!open}
      className={`overflow-hidden ${className}`}
    >
      <div ref={inner} className={innerClassName}>
        {children}
      </div>
    </motion.div>
  );
}

const KNOB_SIZE = 40;
const KNOB_SWEEP = 270;
const KNOB_TRAVEL_PX = 160;

function polar(deg: number, r: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return {
    x: KNOB_SIZE / 2 + r * Math.cos(rad),
    y: KNOB_SIZE / 2 + r * Math.sin(rad),
  };
}

function arcPath(fromDeg: number, toDeg: number, r: number) {
  const a = polar(fromDeg, r);
  const b = polar(toDeg, r);
  const large = toDeg - fromDeg > 180 ? 1 : 0;
  return `M ${a.x} ${a.y} A ${r} ${r} 0 ${large} 1 ${b.x} ${b.y}`;
}

export function KnobRow({
  label,
  value,
  min,
  max,
  onChange,
  disabled,
  format = (v) => String(v),
}: {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  disabled?: boolean;
  format?: (v: number) => string;
}) {
  const labelId = useId();
  const faceId = `${labelId}-face`;
  const reduced = useReducedMotion();
  const held = useRef<{ y: number; start: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const span = Math.max(1, max - min);
  const ratio = Math.min(1, Math.max(0, (value - min) / span));
  const start = -KNOB_SWEEP / 2;
  const angle = useSpring(start + ratio * KNOB_SWEEP, CARRIAGE);
  const arc = useTransform(angle, (a) =>
    arcPath(start, Math.max(start + 0.01, a), 17),
  );
  const pointerX1 = useTransform(angle, (a) => polar(a, 13).x);
  const pointerY1 = useTransform(angle, (a) => polar(a, 13).y);
  const pointerX2 = useTransform(angle, (a) => polar(a, 7).x);
  const pointerY2 = useTransform(angle, (a) => polar(a, 7).y);

  useEffect(() => {
    const target = start + ratio * KNOB_SWEEP;
    if (reduced) angle.jump(target);
    else angle.set(target);
  }, [angle, ratio, reduced, start]);

  const commit = useCallback(
    (next: number) => {
      const settled = Math.min(max, Math.max(min, Math.round(next)));
      if (settled !== value) onChange(settled);
    },
    [max, min, onChange, value],
  );

  const release = useCallback(() => {
    if (!held.current) return;
    held.current = null;
    setDragging(false);
  }, []);

  useEffect(() => {
    window.addEventListener("blur", release);
    return () => window.removeEventListener("blur", release);
  }, [release]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    e.currentTarget.focus({ preventScroll: true });
    held.current = { y: e.clientY, start: value };
    setDragging(true);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!held.current) return;
    const delta = (held.current.y - e.clientY) / KNOB_TRAVEL_PX;
    commit(held.current.start + delta * span);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") commit(value + 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") commit(value - 1);
    else if (e.key === "Home") commit(min);
    else if (e.key === "End") commit(max);
    else return;
    e.preventDefault();
  };

  return (
    <div
      className={[
        "flex items-center gap-3 transition-opacity duration-300",
        disabled ? "opacity-40" : "",
      ].join(" ")}
    >
      <FieldLabel id={labelId} className="flex-1">
        {label}
      </FieldLabel>
      <span className="fl-lcd w-11 px-1.5 py-[3px] text-right font-mono text-xs tabular-nums">
        {format(value)}
      </span>
      <motion.div
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-labelledby={labelId}
        aria-orientation="vertical"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={format(value)}
        aria-disabled={disabled || undefined}
        style={{ touchAction: "none", width: KNOB_SIZE, height: KNOB_SIZE }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onKeyDown={onKeyDown}
        onDoubleClick={() => !disabled && commit(min + span / 2)}
        initial={false}
        animate={{ scale: dragging ? 1.06 : 1 }}
        transition={reduced ? INSTANT : GRAB}
        className={[
          "relative shrink-0 select-none rounded-full outline-none focus-visible:shadow-[0_0_0_2px_var(--accent)]",
          disabled
            ? "pointer-events-none"
            : dragging
              ? "cursor-ns-resize"
              : "cursor-ns-resize",
        ].join(" ")}
      >
        <svg
          viewBox={`0 0 ${KNOB_SIZE} ${KNOB_SIZE}`}
          width={KNOB_SIZE}
          height={KNOB_SIZE}
          aria-hidden
          className="block"
        >
          <path
            d={arcPath(start, start + KNOB_SWEEP, 17)}
            fill="none"
            stroke="rgba(0,0,0,0.55)"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <motion.path
            d={arc}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="3"
            strokeLinecap="round"
            style={{ filter: "drop-shadow(0 0 3px rgba(245,160,42,0.6))" }}
          />
          <circle
            cx={KNOB_SIZE / 2}
            cy={KNOB_SIZE / 2}
            r="13.5"
            fill="#141b1f"
          />
          <circle
            cx={KNOB_SIZE / 2}
            cy={KNOB_SIZE / 2}
            r="12"
            fill={`url(#${faceId})`}
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="1"
          />
          <motion.line
            x1={pointerX1}
            y1={pointerY1}
            x2={pointerX2}
            y2={pointerY2}
            stroke="var(--foreground)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <defs>
            <radialGradient id={faceId} cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#4a5860" />
              <stop offset="100%" stopColor="#242e33" />
            </radialGradient>
          </defs>
        </svg>
      </motion.div>
    </div>
  );
}

type PanelStatus = "applying" | "applied";

export function Panel({
  title,
  applying,
  appliedTick,
  children,
}: {
  title: string;
  applying: boolean;
  appliedTick: number;
  children: ReactNode;
}) {
  const [hiddenTick, setHiddenTick] = useState(0);

  useEffect(() => {
    if (appliedTick === 0) return;
    const id = setTimeout(() => setHiddenTick(appliedTick), 1300);
    return () => clearTimeout(id);
  }, [appliedTick]);

  const showApplied = appliedTick > 0 && hiddenTick !== appliedTick;
  const status: PanelStatus | null = applying
    ? "applying"
    : showApplied
      ? "applied"
      : null;

  return (
    <section className="fl-panel relative overflow-hidden">
      <header className="fl-titlebar flex h-7 items-center justify-between px-3">
        <h2 className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-foreground/90">
          {title}
        </h2>
        <span className="flex items-center gap-2">
          <Faces
            active={status}
            className="justify-items-end"
            faces={[
              {
                key: "applying",
                node: (
                  <span className="text-[10.5px] uppercase tracking-[0.06em] text-muted">
                    applying
                  </span>
                ),
              },
              {
                key: "applied",
                node: (
                  <span className="text-[10.5px] uppercase tracking-[0.06em] text-led">
                    applied
                  </span>
                ),
              },
            ]}
          />
          <span
            aria-hidden
            className={[
              "fl-led",
              status === "applying"
                ? "fl-led-orange fl-led-blink"
                : status === "applied"
                  ? "fl-led-green"
                  : "",
            ].join(" ")}
          />
        </span>
      </header>
      <div className="flex flex-col gap-3.5 p-3">{children}</div>
      <SettledFlash tick={appliedTick} busy={applying} />
    </section>
  );
}
