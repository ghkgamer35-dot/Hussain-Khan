import React from 'react';
import { X, Shield, Wrench, BedDouble, HeartPulse, Crosshair } from 'lucide-react';
import { BuildingKind, WEAPONS, WeaponId } from '../game/types';

interface BuildingModalProps {
  kind: BuildingKind;
  cash: number;
  unlockedWeapons: WeaponId[];
  ammo: Record<WeaponId, number>;
  inVehicle: boolean;
  onBuyWeapon: (w: WeaponId) => void;
  onBuyArmor: () => void;
  onServiceVehicle: (colorHex?: number) => void;
  onPenthouseAction: (action: 'heal' | 'sleep') => void;
  onClose: () => void;
}

const RESPRAY_SWATCHES = [
  { name: 'Sunset Coral', hex: 0xf43f5e, css: '#f43f5e' },
  { name: 'Vice Cyan', hex: 0x06b6d4, css: '#06b6d4' },
  { name: 'Midnight Gold', hex: 0xf59e0b, css: '#f59e0b' },
  { name: 'Obsidian Metallic', hex: 0x1e293b, css: '#1e293b' },
  { name: 'Emerald Pearl', hex: 0x10b981, css: '#10b981' },
  { name: 'Neon Violet', hex: 0xa855f7, css: '#a855f7' },
];

export const BuildingModal: React.FC<BuildingModalProps> = ({
  kind,
  cash,
  unlockedWeapons,
  ammo,
  inVehicle,
  onBuyWeapon,
  onBuyArmor,
  onServiceVehicle,
  onPenthouseAction,
  onClose,
}) => {
  const gunList: WeaponId[] = ['pistol', 'smg', 'rifle'];

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(6, 8, 14, 0.78)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-white/15 p-6 text-white shadow-2xl"
        style={{ backgroundColor: '#101521' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight">
              {kind === 'ammunation'
                ? 'Ammu-Nation Tactical'
                : kind === 'customs'
                  ? 'Vice Customs Garage'
                  : 'Ocean View Penthouse'}
            </h2>
            <p className="text-sm text-slate-400 mt-0.5 font-mono-hud">
              Available Cash: <span className="text-emerald-400 font-bold">${cash.toLocaleString()}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-10 w-10 rounded-lg border border-white/15 flex items-center justify-center text-slate-300 hover:bg-white/10 transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {kind === 'ammunation' && (
          <div className="mt-5 space-y-3">
            {gunList.map((wid) => {
              const spec = WEAPONS[wid];
              const owned = unlockedWeapons.includes(wid);
              return (
                <div
                  key={wid}
                  className="flex items-center justify-between rounded-xl border border-white/10 p-3.5"
                  style={{ backgroundColor: '#161d2d' }}
                >
                  <div className="flex items-center gap-3">
                    <Crosshair className="w-5 h-5 text-rose-400" />
                    <div>
                      <div className="font-semibold text-sm">{spec.name}</div>
                      <div className="text-xs text-slate-400 font-mono-hud">
                        {owned ? `Ammo: ${ammo[wid]} · +${spec.ammoPack} rds` : `Unlock + ${spec.ammoPack} rds`}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={cash < spec.price}
                    onClick={() => onBuyWeapon(wid)}
                    className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-display font-bold tracking-wider uppercase whitespace-nowrap shrink-0 transition-colors"
                  >
                    ${spec.price}
                  </button>
                </div>
              );
            })}

            <div
              className="flex items-center justify-between rounded-xl border border-white/10 p-3.5"
              style={{ backgroundColor: '#161d2d' }}
            >
              <div className="flex items-center gap-3">
                <Shield className="w-5 h-5 text-cyan-400" />
                <div>
                  <div className="font-semibold text-sm">Heavy Kevlar Vest</div>
                  <div className="text-xs text-slate-400">Restores 100% tactical armor</div>
                </div>
              </div>
              <button
                type="button"
                disabled={cash < 300}
                onClick={onBuyArmor}
                className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-xs font-display font-bold tracking-wider uppercase whitespace-nowrap shrink-0 transition-colors"
              >
                $300
              </button>
            </div>
          </div>
        )}

        {kind === 'customs' && (
          <div className="mt-5 space-y-4">
            <p className="text-sm text-slate-300">
              {inVehicle
                ? 'Choose a metallic clearcoat respray to repair your vehicle, refill Nitro, and clear your Wanted Level ($250).'
                : 'Drive a car or motorcycle onto the garage pad to respray, or clear your heat right now ($250).'}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {RESPRAY_SWATCHES.map((sw) => (
                <button
                  key={sw.name}
                  type="button"
                  disabled={cash < 250}
                  onClick={() => onServiceVehicle(sw.hex)}
                  className="flex items-center gap-2.5 rounded-xl border border-white/15 p-3 hover:border-amber-400/70 disabled:opacity-40 transition-colors text-left"
                  style={{ backgroundColor: '#161d2d' }}
                >
                  <span className="h-5 w-5 rounded-full shrink-0 border border-white/30" style={{ backgroundColor: sw.css }} />
                  <span className="text-xs font-medium truncate">{sw.name}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={cash < 250}
              onClick={() => onServiceVehicle()}
              className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-40 font-display text-sm font-bold tracking-wider uppercase flex items-center justify-center gap-2"
            >
              <Wrench className="w-4 h-4" />
              Repair & Refill Nitro ($250)
            </button>
          </div>
        )}

        {kind === 'penthouse' && (
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onPenthouseAction('heal')}
              className="flex flex-col items-start gap-2 rounded-xl border border-white/15 p-4 hover:border-cyan-400/70 transition-colors text-left"
              style={{ backgroundColor: '#161d2d' }}
            >
              <HeartPulse className="w-6 h-6 text-emerald-400" />
              <div className="font-semibold text-sm">Medical Kit & Lay Low</div>
              <div className="text-xs text-slate-400">Restore 100% HP and clear Wanted stars.</div>
            </button>
            <button
              type="button"
              onClick={() => onPenthouseAction('sleep')}
              className="flex flex-col items-start gap-2 rounded-xl border border-white/15 p-4 hover:border-cyan-400/70 transition-colors text-left"
              style={{ backgroundColor: '#161d2d' }}
            >
              <BedDouble className="w-6 h-6 text-cyan-400" />
              <div className="font-semibold text-sm">Rest (+6 Hours)</div>
              <div className="text-xs text-slate-400">Advance day/night cycle, heal, and clear heat.</div>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
