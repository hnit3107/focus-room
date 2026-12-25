import { useCallback, useEffect, useRef, useState } from 'react';

export interface AnimatedListProps<T> {
  items: T[];
  getKey: (item: T, index: number) => string;
  renderItem: (item: T, index: number, isSelected: boolean) => React.ReactNode;
  onItemSelect?: (item: T, index: number) => void;
  showGradients?: boolean;
  enableArrowNavigation?: boolean;
  selectOnHover?: boolean;
  displayScrollbar?: boolean;
  animation?: 'pop' | 'slide' | 'fade' | 'none';
  maxHeightClassName?: string;
  listClassName?: string;
  gliderBorderRadius?: string;
  ariaLabel?: string;
  dataTestId?: string;
}

interface AnimatedItemProps {
  index: number;
  animation: 'pop' | 'slide' | 'fade' | 'none';
  rootRef: React.RefObject<HTMLDivElement | null>;
  isSelected: boolean;
  onMouseEnter: () => void;
  children: React.ReactNode;
}

function AnimatedItem({
  index,
  animation,
  rootRef,
  isSelected,
  onMouseEnter,
  children,
}: AnimatedItemProps) {
  const itemRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(animation === 'none');

  useEffect(() => {
    if (animation === 'none') {
      setVisible(true);
      return;
    }

    const node = itemRef.current;
    if (!node) return;

    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
        }
      },
      {
        root: rootRef.current ?? null,
        threshold: 0.08,
      },
    );

    observer.observe(node);
    const raf = window.requestAnimationFrame(() => setVisible(true));
    return () => {
      window.cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [animation, rootRef]);

  const hiddenTransform =
    animation === 'pop'
      ? 'scale(0.93) translateY(10px)'
      : animation === 'slide'
        ? 'translateX(-10px)'
        : 'none';

  return (
    <div
      ref={itemRef}
      data-index={index}
      data-selected={isSelected ? 'true' : 'false'}
      onMouseEnter={onMouseEnter}
      className="animated-list-item relative z-[1]"
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? 'scale(1) translate3d(0, 0, 0)' : hiddenTransform,
        transitionDelay: visible ? `${Math.min(index * 45, 220)}ms` : '0ms',
      }}
    >
      {children}
    </div>
  );
}

function isInteractiveInput(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/**
 * React Bits-inspired AnimatedList with:
 *  - Spring-in visibility animation (pop / slide / fade)
 *  - Gliding selection/hover pill tracking cursor & keyboard selection smoothly
 *  - Dynamic top & bottom edge fade gradients matching --bg-surface
 *  - Arrow / Home / End / Enter keyboard navigation
 */
export function AnimatedList<T>({
  items,
  getKey,
  renderItem,
  onItemSelect,
  showGradients = true,
  enableArrowNavigation = true,
  selectOnHover = true,
  displayScrollbar = false,
  animation = 'pop',
  maxHeightClassName = '',
  listClassName = 'space-y-2.5',
  gliderBorderRadius = '16px',
  ariaLabel,
  dataTestId,
}: AnimatedListProps<T>) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const itemsWrapRef = useRef<HTMLDivElement>(null);
  const gliderRef = useRef<HTMLDivElement>(null);
  const wasVisibleRef = useRef(false);

  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [topGradientOpacity, setTopGradientOpacity] = useState(0);
  const [bottomGradientOpacity, setBottomGradientOpacity] = useState(0);

  const updateGradients = useCallback(() => {
    const el = scrollRef.current;
    if (!el || !showGradients) {
      setTopGradientOpacity(0);
      setBottomGradientOpacity(0);
      return;
    }
    const { scrollTop, scrollHeight, clientHeight } = el;
    setTopGradientOpacity(Math.min(scrollTop / 36, 1));
    const remaining = scrollHeight - (scrollTop + clientHeight);
    setBottomGradientOpacity(
      scrollHeight <= clientHeight + 2 ? 0 : Math.min(Math.max(0, remaining) / 36, 1),
    );
  }, [showGradients]);

  useEffect(() => {
    updateGradients();
  }, [items.length, updateGradients]);

  // Smooth gliding selection highlight tracking the active [data-index] item
  useEffect(() => {
    const glider = gliderRef.current;
    const wrap = itemsWrapRef.current;
    if (!glider || !wrap) return;

    if (selectedIndex < 0 || selectedIndex >= items.length) {
      glider.style.opacity = '0';
      wasVisibleRef.current = false;
      return;
    }

    const target = wrap.querySelector(`[data-index="${selectedIndex}"]`) as HTMLElement | null;
    if (!target) {
      glider.style.opacity = '0';
      wasVisibleRef.current = false;
      return;
    }

    const x = target.offsetLeft;
    const y = target.offsetTop;
    const w = target.offsetWidth;
    const h = target.offsetHeight;

    const shouldSnap = !wasVisibleRef.current;
    if (shouldSnap) {
      glider.style.transition = 'opacity 180ms ease';
    } else {
      glider.style.transition =
        'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), width 280ms cubic-bezier(0.22, 1, 0.36, 1), height 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease';
    }

    glider.style.width = `${w}px`;
    glider.style.height = `${h}px`;
    glider.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    glider.style.opacity = '1';
    wasVisibleRef.current = true;
  }, [selectedIndex, items.length]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!enableArrowNavigation || items.length === 0) return;
    if (isInteractiveInput(e.target)) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => {
        const next = Math.min(prev + 1, items.length - 1);
        const node = scrollRef.current?.querySelector(`[data-index="${next}"]`);
        node?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        return next;
      });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => {
        const next = prev <= 0 ? 0 : prev - 1;
        const node = scrollRef.current?.querySelector(`[data-index="${next}"]`);
        node?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        return next;
      });
    } else if (e.key === 'Home') {
      e.preventDefault();
      setSelectedIndex(0);
      scrollRef.current
        ?.querySelector('[data-index="0"]')
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } else if (e.key === 'End') {
      e.preventDefault();
      const last = items.length - 1;
      setSelectedIndex(last);
      scrollRef.current
        ?.querySelector(`[data-index="${last}"]`)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } else if (
      e.key === 'Enter' &&
      selectedIndex >= 0 &&
      selectedIndex < items.length &&
      onItemSelect
    ) {
      e.preventDefault();
      onItemSelect(items[selectedIndex], selectedIndex);
    }
  };

  return (
    <div
      className="relative"
      data-testid={dataTestId}
      onMouseLeave={() => {
        if (selectOnHover) setSelectedIndex(-1);
      }}
    >
      <div
        ref={scrollRef}
        tabIndex={enableArrowNavigation ? 0 : undefined}
        role="region"
        aria-label={ariaLabel}
        onScroll={updateGradients}
        onKeyDown={handleKeyDown}
        className={`${maxHeightClassName ? `${maxHeightClassName} overflow-y-auto` : ''} ${
          displayScrollbar ? '' : 'animated-list-no-scrollbar'
        } focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-primary)]/40 rounded-xl`}
      >
        <div ref={itemsWrapRef} className={`relative ${listClassName}`}>
          {/* Smooth gliding hover/selection highlight pill */}
          <div
            ref={gliderRef}
            data-testid="animated-list-glider"
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 z-10"
            style={{
              opacity: 0,
              borderRadius: gliderBorderRadius,
              backgroundColor: 'color-mix(in srgb, var(--accent-primary) 10%, transparent)',
              border: '1px solid color-mix(in srgb, var(--accent-primary) 38%, transparent)',
              boxShadow: '0 4px 16px color-mix(in srgb, var(--accent-primary) 12%, transparent)',
              willChange: 'transform, width, height, opacity',
            }}
          />

          {items.map((item, index) => {
            const isSelected = index === selectedIndex;
            return (
              <AnimatedItem
                key={getKey(item, index)}
                index={index}
                animation={animation}
                rootRef={scrollRef}
                isSelected={isSelected}
                onMouseEnter={() => {
                  if (selectOnHover) setSelectedIndex(index);
                }}
              >
                {renderItem(item, index, isSelected)}
              </AnimatedItem>
            );
          })}
        </div>
      </div>

      {showGradients && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-20 h-8 transition-opacity duration-200"
            style={{
              opacity: topGradientOpacity,
              background: 'linear-gradient(to bottom, var(--bg-surface) 0%, transparent 100%)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-10 transition-opacity duration-200"
            style={{
              opacity: bottomGradientOpacity,
              background: 'linear-gradient(to top, var(--bg-surface) 0%, transparent 100%)',
            }}
          />
        </>
      )}
    </div>
  );
}
