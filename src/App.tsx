import { useEffect, useRef, useState } from 'react';
import {
  Volume2,
  VolumeX,
  Pause,
  Play,
  Gamepad2,
  Star,
  Sun,
  Sunset,
  Moon,
  Sunrise,
  CloudRain,
  CloudLightning,
  Sparkles,
  ChevronDown,
  ChevronUp,
  RotateCcw,
} from 'lucide-react';
import { BuildingModal } from './components/BuildingModal';
import { MobileControls } from './components/MobileControls';
import { RadarMap } from './components/RadarMap';
import { GameEngine } from './game/GameEngine';
import { HudSnapshot, TimePreset, WEAPONS, WeaponId, WeatherMode } from './game/types';

function formatClock(hours24: number): string {
  const h = Math.floor(hours24) % 24;
  const m = Math.floor((hours24 - Math.floor(hours24)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [muted, setMuted] = useState(false);
  const [showEnvDock, setShowEnvDock] = useState(false);
  const [touchVisible, setTouchVisible] = useState(() =>
    typeof window !== 'undefined' ? 'ontouchstart' in window || navigator.maxTouchPoints > 0 : false,
  );

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    const engine = new GameEngine(container, (snap) => {
      setHud(snap);
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleToggleMute = () => {
    if (!engineRef.current) return;
    setMuted(engineRef.current.toggleMute());
  };

  const weaponOrder: WeaponId[] = ['fists', 'pistol', 'smg', 'rifle'];
  const weatherOptions: { id: WeatherMode; label: string }[] = [
    { id: 'clear', label: 'Clear' },
    { id: 'golden', label: 'Golden' },
    { id: 'rain', label: 'Rain' },
    { id: 'storm', label: 'Storm' },
  ];
  const timeOptions: { id: TimePreset; label: string }[] = [
    { id: 'dawn', label: 'Dawn' },
    { id: 'noon', label: 'Noon' },
    { id: 'sunset', label: 'Sunset' },
    { id: 'night', label: 'Night' },
  ];

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#08090d]">
      {/* Isolated WebGL Viewport Container */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full" />

      {/* TITLE SCREEN OVERLAY */}
      {hud?.screen === 'title' && (
        <div
          className="fixed inset-0 z-30 flex flex-col justify-between p-6 sm:p-12"
          style={{
            background:
              'linear-gradient(90deg, rgba(7, 9, 15, 0.86) 0%, rgba(7, 9, 15, 0.45) 48%, rgba(7, 9, 15, 0.12) 100%)',
          }}
        >
          <div className="flex items-center justify-between">
            <span className="font-mono-hud text-xs tracking-widest uppercase text-amber-300/90">
              Vice Beach · Ocean Drive Sector
            </span>
            <button
              type="button"
              onClick={handleToggleMute}
              className="h-10 w-10 rounded-lg border border-white/20 flex items-center justify-center text-white/85 hover:bg-white/10 transition-colors"
              style={{ backgroundColor: 'rgba(12, 16, 26, 0.72)' }}
              aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>

          <div className="max-w-xl my-auto">
            {/* Bespoke Inline SVG Vice Emblem & Title Lockup */}
            <svg width="88" height="36" viewBox="0 0 88 36" fill="none" className="mb-4" aria-hidden="true">
              <path d="M4 30L18 6H36L22 30H4Z" fill="#F43F5E" />
              <path d="M26 30L40 6H58L44 30H26Z" fill="#06B6D4" />
              <path d="M48 30L62 6H84L70 30H48Z" fill="#F59E0B" />
            </svg>

            <h1 className="font-display text-5xl sm:text-7xl font-bold tracking-tight text-white leading-[0.95] text-balance">
              GTA 6 REAL LIFE
            </h1>
            <p className="mt-4 text-base sm:text-lg text-slate-200/90 max-w-md leading-relaxed">
              Roam the Vice City skyline, Ocean Drive boardwalk, and coastal highways with real-time weather, supercars, police chases, and street contracts.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => engineRef.current?.startGame()}
                className="px-7 py-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-display font-bold text-base uppercase tracking-wider shadow-lg transition-colors flex items-center gap-2.5"
              >
                <Play className="w-4 h-4 fill-current" />
                Enter Vice City
              </button>
              <button
                type="button"
                onClick={() => {
                  setTouchVisible((v) => !v);
                  engineRef.current?.startGame();
                }}
                className="px-5 py-3.5 rounded-xl border border-white/25 text-white/90 hover:bg-white/10 font-display font-semibold text-sm uppercase tracking-wider transition-colors flex items-center gap-2"
                style={{ backgroundColor: 'rgba(15, 20, 32, 0.72)' }}
              >
                <Gamepad2 className="w-4 h-4" />
                {touchVisible ? 'Touch Ready' : 'Enable Touch Pad'}
              </button>
            </div>
          </div>

          <div className="text-xs sm:text-sm text-slate-300/90 font-mono-hud tracking-tight">
            WASD Move · Mouse Drag 360° Camera · E Drive / Enter · Shift Sprint / Nitro · Space Jump · Click Fire · Esc Pause
          </div>
        </div>
      )}

      {/* IN-GAME HUD (Low-Occlusion, Pointer-Events-None Wrapper) */}
      {hud && hud.screen === 'playing' && (
        <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-5">
          {/* Top Row: Radar & Mission (Left) | Stats, Wanted & Utility Icons (Right) */}
          <div className="flex items-start justify-between gap-4">
            {/* Top-Left: Radar + Active Mission */}
            <div className="flex items-start gap-3">
              <RadarMap playerPos={hud.playerPos} blips={hud.radarBlips} />

              {hud.mission && (
                <div
                  className="hidden sm:block max-w-xs rounded-xl border border-white/15 px-3.5 py-2.5 text-white"
                  style={{ backgroundColor: 'rgba(11, 15, 24, 0.82)' }}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-display text-xs font-bold uppercase tracking-wider text-amber-400">
                      {hud.mission.title}
                    </span>
                    <span className="font-mono-hud text-xs text-slate-300">
                      {hud.mission.distanceMeters}m
                    </span>
                  </div>
                  <p className="text-xs text-slate-200 mt-1 leading-snug">{hud.mission.objective}</p>
                </div>
              )}
            </div>

            {/* Top-Right: Cash, Wanted Stars, Vitals, Weapons & Quick Controls */}
            <div className="flex flex-col items-end gap-2">
              <div className="flex items-center gap-2">
                {/* Clock & Weather Readout */}
                <div
                  className="px-3 py-1.5 rounded-lg border border-white/15 font-mono-hud text-xs text-slate-200 flex items-center gap-2"
                  style={{ backgroundColor: 'rgba(11, 15, 24, 0.82)' }}
                >
                  <span>{formatClock(hud.timeOfDay)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{hud.weather}</span>
                </div>

                <button
                  type="button"
                  onClick={() => setTouchVisible((v) => !v)}
                  className={`pointer-events-auto h-9 w-9 rounded-lg border flex items-center justify-center transition-colors ${
                    touchVisible ? 'border-cyan-400/60 text-cyan-300' : 'border-white/15 text-slate-300 hover:text-white'
                  }`}
                  style={{ backgroundColor: 'rgba(11, 15, 24, 0.82)' }}
                  title="Toggle On-Screen Touch Controls"
                  aria-label="Toggle On-Screen Touch Controls"
                >
                  <Gamepad2 className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={handleToggleMute}
                  className="pointer-events-auto h-9 w-9 rounded-lg border border-white/15 flex items-center justify-center text-slate-300 hover:text-white transition-colors"
                  style={{ backgroundColor: 'rgba(11, 15, 24, 0.82)' }}
                  aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>

                <button
                  type="button"
                  onClick={() => engineRef.current?.setScreen('paused')}
                  className="pointer-events-auto h-9 w-9 rounded-lg border border-white/15 flex items-center justify-center text-slate-300 hover:text-white transition-colors"
                  style={{ backgroundColor: 'rgba(11, 15, 24, 0.82)' }}
                  aria-label="Pause Game"
                >
                  <Pause className="w-4 h-4" />
                </button>
              </div>

              {/* Cash & Wanted Stars */}
              <div
                className="rounded-xl border border-white/15 px-3.5 py-2.5 flex flex-col items-end gap-1.5 min-w-[184px]"
                style={{ backgroundColor: 'rgba(11, 15, 24, 0.84)' }}
              >
                <div className="flex items-center justify-between w-full gap-4">
                  <div className="flex items-center gap-0.5" aria-label={`Wanted level ${hud.wantedLevel} of 5`}>
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`w-3.5 h-3.5 ${
                          s <= hud.wantedLevel ? 'text-amber-400 fill-amber-400' : 'text-slate-600'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="font-mono-hud text-base font-bold text-emerald-400">
                    ${hud.cash.toLocaleString()}
                  </span>
                </div>

                {/* Health & Armor Bars */}
                <div className="w-full space-y-1">
                  <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-150"
                      style={{ width: `${Math.max(0, Math.min(100, (hud.health / hud.maxHealth) * 100))}%` }}
                    />
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-cyan-400 transition-all duration-150"
                      style={{ width: `${Math.max(0, Math.min(100, hud.armor))}%` }}
                    />
                  </div>
                </div>

                {/* Weapon Switcher */}
                {!hud.inVehicle && (
                  <div className="pointer-events-auto flex items-center gap-1 pt-1">
                    {weaponOrder.map((wid, idx) => {
                      const unlocked = hud.unlockedWeapons.includes(wid);
                      const active = hud.weapon === wid;
                      return (
                        <button
                          key={wid}
                          type="button"
                          disabled={!unlocked}
                          onClick={() => engineRef.current?.selectWeapon(wid)}
                          className={`px-2 py-1 rounded text-[11px] font-mono-hud transition-colors ${
                            active
                              ? 'bg-rose-600 text-white font-bold'
                              : unlocked
                                ? 'bg-slate-800/90 text-slate-300 hover:text-white'
                                : 'bg-slate-900/60 text-slate-600 cursor-not-allowed'
                          }`}
                        >
                          {idx + 1}:{WEAPONS[wid].name.split(' ')[0]}
                          {wid !== 'fists' && unlocked ? ` (${hud.ammo[wid]})` : ''}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Center-Top Toast & Mobile Mission Strip */}
          <div className="flex flex-col items-center gap-2">
            {hud.toast && (
              <div
                key={hud.toast.id}
                className="px-4 py-2 rounded-lg border border-amber-400/40 text-xs sm:text-sm font-display font-semibold tracking-wide text-amber-200 shadow-lg"
                style={{ backgroundColor: 'rgba(12, 16, 26, 0.9)' }}
              >
                {hud.toast.text}
              </div>
            )}
          </div>

          {/* Bottom-Center: Nearby Action Prompt, Vehicle Speedometer & Collapsible Atmosphere Dock */}
          <div className="flex flex-col items-center gap-2.5">
            {hud.nearbyPrompt && (
              <button
                type="button"
                onClick={() => engineRef.current?.triggerInteract()}
                className="pointer-events-auto px-4 py-2 rounded-xl border border-cyan-400/50 text-white font-display text-xs sm:text-sm font-bold tracking-wider uppercase shadow-lg hover:brightness-110 transition-all"
                style={{ backgroundColor: 'rgba(10, 22, 34, 0.9)' }}
              >
                [E] {hud.nearbyPrompt.label}
              </button>
            )}

            {hud.inVehicle && (
              <div
                className="rounded-xl border border-white/15 px-5 py-2.5 flex items-center gap-5"
                style={{ backgroundColor: 'rgba(10, 14, 22, 0.88)' }}
              >
                <div>
                  <div className="text-[11px] font-display uppercase tracking-wider text-slate-400">
                    {hud.vehicleName}
                  </div>
                  <div className="font-mono-hud text-2xl font-bold text-white leading-none mt-0.5">
                    {hud.speedMph} <span className="text-xs font-normal text-slate-400">MPH</span>
                  </div>
                </div>
                <div className="w-24">
                  <div className="flex justify-between text-[10px] font-mono-hud text-cyan-300 mb-1">
                    <span>NITRO</span>
                    <span>{hud.nitro}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div className="h-full bg-cyan-400" style={{ width: `${hud.nitro}%` }} />
                  </div>
                </div>
              </div>
            )}

            {/* Collapsible Atmosphere & Weather Bottom Dock */}
            <div className="pointer-events-auto flex flex-col items-center">
              <button
                type="button"
                onClick={() => setShowEnvDock((v) => !v)}
                className="px-3 py-1 rounded-t-lg border border-b-0 border-white/15 text-[11px] font-display font-semibold uppercase tracking-wider text-slate-300 hover:text-white flex items-center gap-1"
                style={{ backgroundColor: 'rgba(11, 15, 24, 0.85)' }}
              >
                {showEnvDock ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                {showEnvDock ? 'Hide Atmosphere' : 'Time & Weather'}
              </button>

              {showEnvDock && (
                <div
                  className="rounded-xl border border-white/15 px-3 py-2 flex flex-wrap items-center justify-center gap-2 shadow-xl"
                  style={{ backgroundColor: 'rgba(11, 15, 24, 0.92)' }}
                >
                  <div className="flex items-center gap-1 pr-2 border-r border-white/10">
                    {timeOptions.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => engineRef.current?.setTimePreset(t.id)}
                        className="px-2.5 py-1 rounded-md text-xs font-medium text-slate-200 hover:bg-white/10 flex items-center gap-1 whitespace-nowrap"
                      >
                        {t.id === 'dawn' && <Sunrise className="w-3.5 h-3.5 text-amber-300" />}
                        {t.id === 'noon' && <Sun className="w-3.5 h-3.5 text-yellow-300" />}
                        {t.id === 'sunset' && <Sunset className="w-3.5 h-3.5 text-rose-400" />}
                        {t.id === 'night' && <Moon className="w-3.5 h-3.5 text-cyan-300" />}
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1">
                    {weatherOptions.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => engineRef.current?.setWeather(w.id)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1 whitespace-nowrap transition-colors ${
                          hud.weather === w.id ? 'bg-cyan-600 text-white' : 'text-slate-200 hover:bg-white/10'
                        }`}
                      >
                        {w.id === 'clear' && <Sun className="w-3.5 h-3.5" />}
                        {w.id === 'golden' && <Sparkles className="w-3.5 h-3.5" />}
                        {w.id === 'rain' && <CloudRain className="w-3.5 h-3.5" />}
                        {w.id === 'storm' && <CloudLightning className="w-3.5 h-3.5" />}
                        {w.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MOBILE / TOUCH CONTROLS */}
      {hud && hud.screen === 'playing' && !hud.activeBuilding && touchVisible && (
        <MobileControls
          inVehicle={hud.inVehicle}
          hasNearbyAction={Boolean(hud.nearbyPrompt)}
          onTouchPatch={(patch) => engineRef.current?.setTouchControls(patch)}
          onJump={() => engineRef.current?.triggerJump()}
          onInteract={() => engineRef.current?.triggerInteract()}
          onFire={(active) => engineRef.current?.triggerFire(active)}
        />
      )}

      {/* INTERACTIVE BUILDING SERVICE MODAL */}
      {hud && hud.screen === 'playing' && hud.activeBuilding && (
        <BuildingModal
          kind={hud.activeBuilding}
          cash={hud.cash}
          unlockedWeapons={hud.unlockedWeapons}
          ammo={hud.ammo}
          inVehicle={hud.inVehicle}
          onBuyWeapon={(w) => engineRef.current?.buyWeaponOrAmmo(w)}
          onBuyArmor={() => engineRef.current?.buyArmor()}
          onServiceVehicle={(c) => engineRef.current?.serviceVehicle(c)}
          onPenthouseAction={(a) => engineRef.current?.usePenthouseService(a)}
          onClose={() => engineRef.current?.closeBuilding()}
        />
      )}

      {/* PAUSE MODAL */}
      {hud?.screen === 'paused' && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(6, 8, 14, 0.82)' }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/15 p-6 text-white shadow-2xl space-y-5"
            style={{ backgroundColor: '#101521' }}
          >
            <div>
              <h2 className="font-display text-3xl font-bold tracking-tight">Game Paused</h2>
              <p className="text-sm text-slate-400 mt-1 font-mono-hud">
                Missions Completed: {hud.missionsCompleted} · Cash: ${hud.cash.toLocaleString()}
              </p>
            </div>

            <div className="space-y-2 text-xs text-slate-300 border-y border-white/10 py-4">
              <div><strong className="text-white">On Foot:</strong> WASD / Joystick Move · Shift Sprint · Space Jump · Click/F Fire</div>
              <div><strong className="text-white">Vehicles:</strong> E Enter/Exit · W/S Gas & Brake · A/D Steer · Shift Nitro</div>
              <div><strong className="text-white">Camera:</strong> Drag anywhere (or Touch) for 360° view · Wheel Zoom</div>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.setScreen('playing')}
                className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 font-display font-bold uppercase tracking-wider text-sm transition-colors"
              >
                Resume Vice City
              </button>
              <button
                type="button"
                onClick={() => setTouchVisible((v) => !v)}
                className="w-full py-2.5 rounded-xl border border-white/15 hover:bg-white/10 font-display font-semibold uppercase tracking-wider text-xs transition-colors"
              >
                {touchVisible ? 'Hide Mobile Controls' : 'Show Mobile Controls'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WASTED MODAL */}
      {hud?.screen === 'wasted' && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(20, 4, 8, 0.85)' }}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-rose-500/40 p-7 text-center text-white shadow-2xl"
            style={{ backgroundColor: '#130b10' }}
          >
            <h2 className="font-display text-5xl font-bold tracking-tight text-rose-500">WASTED</h2>
            <p className="mt-2 text-sm text-slate-300">
              Vice Medical Center patched you up. Hospital fee: $250.
            </p>
            <button
              type="button"
              onClick={() => engineRef.current?.respawnPlayer()}
              className="mt-6 w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 font-display font-bold uppercase tracking-wider text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Respawn on Ocean Drive
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
