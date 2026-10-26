import React, { useEffect, useRef, useState } from 'react';
import { SLIDE_H, SLIDE_W, type Primitive, type SlideRender } from '../../lib/deck/types';
import { chartShapes } from '../../lib/deck/chart';
import { isSerif } from '../../lib/deck/text';

const PX = 100; // 1 pouce = 100 px dans le repère interne, puis mise à l'échelle CSS
const px = (inch: number) => inch * PX;
const hex = (c?: string) => (c ? `#${c}` : undefined);

function fontStack(font?: string): string {
  return isSerif(font || '') ? 'Georgia, "Times New Roman", "Noto Serif", serif' : 'Calibri, Carlito, "Segoe UI", "Helvetica Neue", Arial, sans-serif';
}

function Prim({ p }: { p: Primitive }): React.ReactElement | null {
  switch (p.kind) {
    case 'rect':
      return (
        <div
          style={{
            position: 'absolute', left: px(p.x), top: px(p.y), width: px(p.w), height: px(p.h),
            background: hex(p.fill), border: p.line ? `${Math.max(1, (p.lineW ?? 0.75) * (PX / 72))}px solid ${hex(p.line)}` : undefined,
            borderRadius: p.radius ? px(p.radius) : undefined, opacity: p.alpha, boxSizing: 'border-box',
          }}
        />
      );
    case 'ellipse':
      return (
        <div
          style={{
            position: 'absolute', left: px(p.x), top: px(p.y), width: px(p.w), height: px(p.h), borderRadius: '50%',
            background: hex(p.fill), border: p.line ? `${Math.max(1, (p.lineW ?? 0.75) * (PX / 72))}px solid ${hex(p.line)}` : undefined,
            opacity: p.alpha, boxSizing: 'border-box',
          }}
        />
      );
    case 'line':
      return (
        <svg style={{ position: 'absolute', left: 0, top: 0, width: px(SLIDE_W), height: px(SLIDE_H), overflow: 'visible', pointerEvents: 'none' }}>
          <line x1={px(p.x1)} y1={px(p.y1)} x2={px(p.x2)} y2={px(p.y2)} stroke={hex(p.color)} strokeWidth={(p.width ?? 1) * (PX / 72)} opacity={p.alpha} />
        </svg>
      );
    case 'poly':
      return (
        <svg style={{ position: 'absolute', left: 0, top: 0, width: px(SLIDE_W), height: px(SLIDE_H), overflow: 'visible', pointerEvents: 'none' }}>
          <polygon points={p.points.map(([x, y]) => `${px(x)},${px(y)}`).join(' ')} fill={hex(p.fill)} opacity={p.alpha} />
        </svg>
      );
    case 'text':
      return (
        <div
          style={{
            position: 'absolute', left: px(p.x), top: px(p.y), width: px(p.w), height: px(p.h), overflow: 'hidden',
            display: 'flex', flexDirection: 'column', justifyContent: p.valign === 'middle' ? 'center' : p.valign === 'bottom' ? 'flex-end' : 'flex-start',
          }}
        >
          {p.paras.map((para, i) => (
            <div
              key={i}
              style={{
                fontSize: para.size * (PX / 72), lineHeight: 1.2, color: hex(para.color), fontWeight: para.bold ? 700 : 400,
                fontStyle: para.italic ? 'italic' : 'normal', fontFamily: fontStack(para.font), textAlign: para.align || 'left',
                marginBottom: ((para.after ?? 0) * PX) / 72, paddingLeft: para.bullet ? px(0.28) : 0, textIndent: para.bullet ? -px(0.28) : 0,
                whiteSpace: 'pre-wrap', wordBreak: 'break-word',
              }}
            >
              {para.bullet ? '•\u00A0\u00A0' : ''}
              {para.text}
            </div>
          ))}
        </div>
      );
    case 'image':
      return <img src={p.data} alt={p.alt || ''} draggable={false} style={{ position: 'absolute', left: px(p.x), top: px(p.y), width: px(p.w), height: px(p.h), objectFit: 'cover' }} />;
    case 'chart':
      return (
        <>
          {chartShapes(p).map((s, i) => (
            <Prim key={i} p={s} />
          ))}
        </>
      );
    default:
      return null;
  }
}

/** Aperçu fidèle d'une slide : mêmes primitives que l'export PPTX/PDF, mises à l'échelle du conteneur. */
export const SlideCanvas: React.FC<{ render: SlideRender; className?: string }> = ({ render, className }) => {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const update = () => setScale(el.clientWidth / px(SLIDE_W));
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className={className} style={{ position: 'relative', width: '100%', aspectRatio: `${SLIDE_W} / ${SLIDE_H}`, overflow: 'hidden', background: hex(render.background) }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: px(SLIDE_W), height: px(SLIDE_H), transform: `scale(${scale})`, transformOrigin: 'top left' }}>
        {render.primitives.map((p, i) => (
          <Prim key={i} p={p} />
        ))}
      </div>
    </div>
  );
};
