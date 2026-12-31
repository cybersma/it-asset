import { useEffect, useRef } from 'react';

/**
 * Hook tự động ẩn/hiện thanh cuộn.
 * - Khi người dùng đang cuộn → thêm class `is-scrolling` (thanh cuộn hiện ra).
 * - Sau khi ngừng cuộn một khoảng thời gian → gỡ class (thanh cuộn ẩn lại).
 *
 * Cách dùng:
 *   const ref = useAutoHideScrollbar<HTMLDivElement>();
 *   <div ref={ref} className="scrollbar-auto-hide overflow-y-auto">...</div>
 */
export function useAutoHideScrollbar<T extends HTMLElement = HTMLElement>(idleDelay = 900) {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let timer: ReturnType<typeof setTimeout> | null = null;

    const onScroll = () => {
      el.classList.add('is-scrolling');
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => el.classList.remove('is-scrolling'), idleDelay);
    };

    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      if (timer) clearTimeout(timer);
    };
  }, [idleDelay]);

  return ref;
}