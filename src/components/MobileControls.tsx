import React, { useRef, useState } from 'react';
import { CarFront, Crosshair, ArrowUp, ShieldAlert } from 'lucide-react';
import { TouchControlState } from '../game/types';

interface MobileControlsProps {
  inVehicle: boolean;
  hasNearbyAction: boolean;
  onTouchPatch: (patch: Partial<TouchControlState>) => void;
  onJump: () => void;
  onInteract: () => void;
  onFire: (active: boolean) => void;
}

export const MobileControls: React.FC<MobileControlsProps> = ({
  inVehicle,
  hasNearbyAction,
  onTouchPatch,
  onJump,
  onInteract,
  onFire,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [sprintLocked, setSprintLocked] = useState(false);

  const updateStick = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.38;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnob({ x: dx, y: dy });
    onTouchPatch({
      moveX: dx / maxR,
      moveY: -dy / maxR,
    });
  };

  const resetStick = () => {
    setKnob({ x: 0, y: 0 });
    onTouchPatch({ moveX: 0, moveY: 0 });
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between p-4 sm:p-6">
      {/* Left: Virtual Analog Joystick */}
      <div
        ref={padRef}
        onPointerDown={(e) => {
          e.stopPropagation();
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          updateStick(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (e.buttons > 0 || e.pressure > 0) {
            e.stopPropagation();
            updateStick(e.clientX, e.clientY);
          }
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          resetStick();
        }}
        onPointerCancel={resetStick}
        className="pointer-events-auto relative h-32 w-32 rounded-full border-2 border-white/25 flex items-center justify-center touch-none"
        style={{ backgroundColor: 'rgba(12, 16, 24, 0.58)' }}
      >
        <div className="absolute inset-3 rounded-full border border-white/10" />
        <div
          className="h-12 w-12 rounded-full border border-white/50 shadow-md transition-transform duration-75"
          style={{
            backgroundColor: 'rgba(244, 63, 94, 0.85)',
            transform: `translate(${knob.x}px, ${knob.y}px)`,
          }}
        />
      </div>

      {/* Right: Action Buttons (Drive, Sprint/Nitro, Jump, Fire or Gas/Brake) */}
      <div className="pointer-events-auto flex flex-col items-end gap-3">
        <div className="flex items-center gap-2.5">
          {(hasNearbyAction || inVehicle) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onInteract();
              }}
              className="h-12 px-4 rounded-xl border border-cyan-400/50 text-white font-display font-bold text-xs tracking-wider uppercase flex items-center gap-1.5 active:scale-95 transition-transform"
              style={{ backgroundColor: 'rgba(8, 145, 178, 0.85)' }}
            >
              <CarFront className="w-4 h-4" />
              {inVehicle ? 'Exit' : 'Drive'}
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              const next = !sprintLocked;
              setSprintLocked(next);
              onTouchPatch({ sprint: next });
            }}
            className={`h-12 px-3.5 rounded-xl border text-xs font-display font-bold uppercase tracking-wider active:scale-95 transition-transform ${
              sprintLocked ? 'border-amber-400 text-amber-200' : 'border-white/25 text-white/90'
            }`}
            style={{ backgroundColor: sprintLocked ? 'rgba(217, 119, 6, 0.82)' : 'rgba(15, 23, 42, 0.72)' }}
          >
            {inVehicle ? 'Nitro' : 'Run'}
          </button>
        </div>

        {inVehicle ? (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onTouchPatch({ brake: true });
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                onTouchPatch({ brake: false });
              }}
              onPointerLeave={() => onTouchPatch({ brake: false })}
              className="h-14 w-16 rounded-xl border border-red-400/50 text-white font-display font-bold text-xs uppercase active:scale-95"
              style={{ backgroundColor: 'rgba(185, 28, 28, 0.78)' }}
            >
              Brake
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onTouchPatch({ accelerate: true });
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                onTouchPatch({ accelerate: false });
              }}
              onPointerLeave={() => onTouchPatch({ accelerate: false })}
              className="h-16 w-20 rounded-xl border border-emerald-400/60 text-white font-display font-bold text-xs uppercase active:scale-95"
              style={{ backgroundColor: 'rgba(16, 185, 129, 0.82)' }}
            >
              Gas
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onJump();
              }}
              className="h-14 w-14 rounded-full border border-white/30 text-white flex items-center justify-center active:scale-95"
              style={{ backgroundColor: 'rgba(15, 23, 42, 0.75)' }}
              aria-label="Jump"
            >
              <ArrowUp className="w-6 h-6" />
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onFire(true);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                onFire(false);
              }}
              onPointerLeave={() => onFire(false)}
              className="h-16 w-16 rounded-full border-2 border-rose-400/70 text-white flex items-center justify-center active:scale-95"
              style={{ backgroundColor: 'rgba(225, 29, 72, 0.85)' }}
              aria-label="Fire Weapon"
            >
              {hasNearbyAction ? <ShieldAlert className="w-6 h-6" /> : <Crosshair className="w-6 h-6" />}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
