'use client';

import { useEffect, useRef, useState } from 'react';

// Draws the invoice with pdf.js (already a dependency, used server-side for
// extraction) instead of an <iframe>: the browser's built-in PDF viewer
// decides by itself whether to show its thumbnail sidebar, what zoom to use
// and where to scroll, so it looked different from one load to the next.
// Here every page is drawn at the panel's full width, starting at page 1.
export default function PdfPreview({ src }: { src: string }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const pagesRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [error, setError] = useState(false);

  // Re-draw at the new width when the panel is resized.
  useEffect(() => {
    const el = pagesRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const pages = pagesRef.current;
    if (!width || !pages) return;
    let cancelled = false;
    let destroy: (() => void) | undefined;

    async function draw(target: HTMLDivElement) {
      try {
        const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
          import.meta.url
        ).toString();
        const task = pdfjs.getDocument({ url: src });
        destroy = () => void task.destroy();
        const pdf = await task.promise;
        const canvases: HTMLCanvasElement[] = [];
        for (let n = 1; n <= pdf.numPages; n++) {
          const page = await pdf.getPage(n);
          const scale = (width / page.getViewport({ scale: 1 }).width) * window.devicePixelRatio;
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          canvas.style.width = `${width}px`;
          await page.render({ canvas, viewport }).promise;
          if (cancelled) return;
          canvases.push(canvas);
        }
        target.replaceChildren(...canvases);
        frameRef.current?.scrollTo({ top: 0 });
        setError(false);
      } catch (err) {
        if (cancelled) return;
        console.error('PDF preview failed', err);
        setError(true);
      }
    }

    draw(pages);
    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [src, width]);

  return (
    <div className="pdf-frame" ref={frameRef}>
      {error && <div className="empty-state">The preview couldn’t be shown — open the PDF in a new tab.</div>}
      <div className="pdf-pages" ref={pagesRef} />
    </div>
  );
}
