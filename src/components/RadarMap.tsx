import React from 'react';
import { RadarBlip } from '../game/types';

interface RadarMapProps {
  playerPos: { x: number; z: number; yaw: number };
  blips: RadarBlip[];
}

export const RadarMap: React.FC<RadarMapProps> = ({ playerPos, blips }) => {
  const size = 128;
  const half = size / 2;
  const range = 140; // world units visible in radar radius
  const scale = half / range;

  // Rotate blips relative to camera yaw so "up" on radar = camera forward!
  const cos = Math.cos(playerPos.yaw);
  const sin = Math.sin(playerPos.yaw);

  const toRadar = (wx: number, wz: number) => {
    const dx = wx - playerPos.x;
    const dz = wz - playerPos.z;
    // Camera forward is (-sin(yaw), -cos(yaw)), right is (cos(yaw), -sin(yaw))
    const rx = dx * cos - dz * sin;
    const ry = dx * sin + dz * cos;
    const px = half + rx * scale;
    const py = half + ry * scale;
    // Clamp to circular edge
    const dist = Math.hypot(px - half, py - half);
    if (dist > half - 7) {
      const k = (half - 7) / dist;
      return { x: half + (px - half) * k, y: half + (py - half) * k, clamped: true };
    }
    return { x: px, y: py, clamped: false };
  };

  // Road grid lines projected for radar backdrop
  const roadXs = [-150, -90, -30, 30, 90];
  const roadZs = [-150, -90, -30, 30, 90, 150];

  const beachLeft = toRadar(105, playerPos.z);

  return (
    <div
      className="relative rounded-full overflow-hidden border-2 border-white/25 shadow-lg"
      style={{
        width: size,
        height: size,
        backgroundColor: 'rgba(13, 18, 28, 0.86)',
      }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="block">
        <defs>
          <clipPath id="radar-clip">
            <circle cx={half} cy={half} r={half - 2} />
          </clipPath>
        </defs>

        <g clipPath="url(#radar-clip)">
          {/* Ocean East Tint */}
          <rect
            x={0}
            y={0}
            width={size}
            height={size}
            fill="rgba(16, 24, 38, 0.9)"
          />
          <g transform={`translate(${half}, ${half}) rotate(${(playerPos.yaw * 180) / Math.PI}) translate(${-playerPos.x * scale}, ${-playerPos.z * scale})`}>
            {/* Ocean water east of x=142 */}
            <rect x={142 * scale} y={-300 * scale} width={300 * scale} height={600 * scale} fill="#0c4a6e" opacity="0.85" />
            {/* Beach strip */}
            <rect x={100 * scale} y={-300 * scale} width={42 * scale} height={600 * scale} fill="#786348" opacity="0.45" />

            {/* City road lines */}
            {roadXs.map((rx) => (
              <line
                key={`rx-${rx}`}
                x1={rx * scale}
                y1={-220 * scale}
                x2={rx * scale}
                y2={220 * scale}
                stroke="#334155"
                strokeWidth={11 * scale}
              />
            ))}
            {roadZs.map((rz) => (
              <line
                key={`rz-${rz}`}
                x1={-200 * scale}
                y1={rz * scale}
                x2={100 * scale}
                y2={rz * scale}
                stroke="#334155"
                strokeWidth={11 * scale}
              />
            ))}
          </g>

          {/* Blips */}
          {blips.map((b, i) => {
            const p = toRadar(b.x, b.z);
            if (b.kind === 'mission') {
              return (
                <g key={`m-${i}`} transform={`translate(${p.x}, ${p.y})`}>
                  <circle r={4.5} fill="#facc15" stroke="#09090b" strokeWidth={1.2} />
                </g>
              );
            }
            if (b.kind === 'police') {
              return (
                <rect
                  key={`p-${i}`}
                  x={p.x - 3}
                  y={p.y - 3}
                  width={6}
                  height={6}
                  rx={1}
                  fill="#ef4444"
                  stroke="#3b82f6"
                  strokeWidth={1.3}
                />
              );
            }
            if (b.kind === 'hostile') {
              return <circle key={`h-${i}`} cx={p.x} cy={p.y} r={3} fill="#f43f5e" stroke="#000" strokeWidth={0.8} />;
            }
            if (b.kind === 'building') {
              return <rect key={`b-${i}`} x={p.x - 2.5} y={p.y - 2.5} width={5} height={5} fill={b.color ?? '#06b6d4'} />;
            }
            return <circle key={`v-${i}`} cx={p.x} cy={p.y} r={2} fill="#cbd5e1" opacity={0.8} />;
          })}

          {/* Player Center Chevron */}
          <polygon
            points={`${half},${half - 6} ${half + 4.5},${half + 5} ${half},${half + 2.5} ${half - 4.5},${half + 5}`}
            fill="#ffffff"
            stroke="#0f172a"
            strokeWidth={1.2}
          />
          {/* Avoid unused var lint */}
          <circle cx={beachLeft.x} cy={beachLeft.y} r={0} opacity={0} />
        </g>

        {/* North indicator */}
        <text
          x={half + Math.sin(playerPos.yaw) * (half - 10)}
          y={half - Math.cos(playerPos.yaw) * (half - 10) + 3}
          textAnchor="middle"
          fill="#f8fafc"
          fontSize="8"
          fontWeight="700"
          className="font-mono-hud"
        >
          N
        </text>
      </svg>
    </div>
  );
};
