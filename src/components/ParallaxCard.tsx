import React, { useRef, useState, useCallback } from 'react';

export interface ParallaxCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  className?: string;
  maxTilt?: number; // Maximum rotation in degrees (default: 10)
  scale?: number; // Scale on hover (default: 1.02)
  glare?: boolean; // Show light glare reflection (default: true)
  glareOpacity?: number; // Maximum glare opacity (default: 0.2)
  perspective?: number; // CSS 3D perspective in px (default: 1000)
  glowColor?: string; // Custom glow tint (e.g. 'rgba(6, 182, 212, 0.35)')
  isOrb?: boolean; // Special floating aura for orb sphere
}

export const ParallaxCard: React.FC<ParallaxCardProps> = ({
  children,
  className = '',
  maxTilt = 10,
  scale = 1.02,
  glare = true,
  glareOpacity = 0.2,
  perspective = 1000,
  glowColor = 'rgba(6, 182, 212, 0.25)',
  isOrb = false,
  style,
  onMouseMove,
  onMouseEnter,
  onMouseLeave,
  ...restProps
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const [transform, setTransform] = useState<{
    rotateX: number;
    rotateY: number;
    scale: number;
    glareX: number;
    glareY: number;
    isHovered: boolean;
  }>({
    rotateX: 0,
    rotateY: 0,
    scale: 1,
    glareX: 50,
    glareY: 50,
    isHovered: false,
  });

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!cardRef.current) return;
      const rect = cardRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      const centerX = rect.width / 2;
      const centerY = rect.height / 2;

      // Calculate tilt angles normalized (-maxTilt to +maxTilt)
      const rotateX = -((y - centerY) / centerY) * maxTilt;
      const rotateY = ((x - centerX) / centerX) * maxTilt;

      // Percentage for glare reflection
      const glareX = (x / rect.width) * 100;
      const glareY = (y / rect.height) * 100;

      setTransform({
        rotateX,
        rotateY,
        scale,
        glareX,
        glareY,
        isHovered: true,
      });

      if (onMouseMove) onMouseMove(e);
    },
    [maxTilt, scale, onMouseMove]
  );

  const handleMouseEnter = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      setTransform((prev) => ({ ...prev, isHovered: true, scale }));
      if (onMouseEnter) onMouseEnter(e);
    },
    [scale, onMouseEnter]
  );

  const handleMouseLeave = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      setTransform({
        rotateX: 0,
        rotateY: 0,
        scale: 1,
        glareX: 50,
        glareY: 50,
        isHovered: false,
      });
      if (onMouseLeave) onMouseLeave(e);
    },
    [onMouseLeave]
  );

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      style={{
        perspective: `${perspective}px`,
        transformStyle: 'preserve-3d',
        ...style,
      }}
      className={`relative ${className}`}
      {...restProps}
    >
      <div
        style={{
          transform: `rotateX(${transform.rotateX.toFixed(2)}deg) rotateY(${transform.rotateY.toFixed(2)}deg) scale3d(${
            transform.scale
          }, ${transform.scale}, ${transform.scale})`,
          transformStyle: 'preserve-3d',
          transition: transform.isHovered
            ? 'transform 100ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 200ms ease'
            : 'transform 500ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 500ms ease',
          boxShadow: transform.isHovered && isOrb
            ? `0 20px 45px -10px ${glowColor}, 0 0 35px -5px ${glowColor}`
            : undefined,
        }}
        className="w-full h-full relative"
      >
        {children}

        {/* Dynamic Holographic Glare Sheen */}
        {glare && (
          <div
            className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300 z-20"
            style={{
              opacity: transform.isHovered ? glareOpacity : 0,
              background: `radial-gradient(circle at ${transform.glareX}% ${transform.glareY}%, rgba(255, 255, 255, 0.6) 0%, rgba(255, 255, 255, 0.1) 40%, transparent 80%)`,
              mixBlendMode: 'overlay',
            }}
          />
        )}
      </div>
    </div>
  );
};
