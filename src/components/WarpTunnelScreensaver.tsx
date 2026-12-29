import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

export interface WarpTunnelScreensaverProps {
  onDismiss?: () => void;
}

const STREAK_COUNT = 400;
const TUNNEL_MIN_Z = -92;
const TUNNEL_MAX_Z = 18;
const BG_COLOR_HEX = 0x09090b;

// Pre-allocated color helpers (zero GC inside animation loop)
const COLOR_WHITE = new THREE.Color('#fafafa');
const COLOR_BLUE = new THREE.Color('#3b82f6');
const COLOR_HEAD_TEMP = new THREE.Color();
const COLOR_TAIL_TEMP = new THREE.Color();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Fullscreen Three.js Warp Tunnel idle screensaver.
 * Renders 400 additive-blended white-blue (#fafafa -> #3b82f6) streaks racing toward the camera
 * over a #09090b backdrop, with complete WebGL disposal on unmount.
 */
export const WarpTunnelScreensaver: React.FC<WarpTunnelScreensaverProps> = ({ onDismiss }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BG_COLOR_HEX);
    scene.fog = new THREE.Fog(BG_COLOR_HEX, 18, 96);

    const camera = new THREE.PerspectiveCamera(72, width / Math.max(height, 1), 0.1, 160);
    camera.position.set(0, 0, 12);
    camera.lookAt(0, 0, -40);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(BG_COLOR_HEX, 1);

    container.appendChild(renderer.domElement);

    // Allocate typed arrays for 400 line segments (2 vertices per streak)
    const positions = new Float32Array(STREAK_COUNT * 2 * 3);
    const colors = new Float32Array(STREAK_COUNT * 2 * 3);
    const baseX = new Float32Array(STREAK_COUNT);
    const baseY = new Float32Array(STREAK_COUNT);
    const zPos = new Float32Array(STREAK_COUNT);
    const speed = new Float32Array(STREAK_COUNT);
    const streakLength = new Float32Array(STREAK_COUNT);
    const blueMix = new Float32Array(STREAK_COUNT);

    const seedStreak = (i: number, randomZ: boolean) => {
      const angle = Math.random() * Math.PI * 2;
      // Leave a subtle clear corridor in the center for the brand title
      const radius = 1.75 + Math.pow(Math.random(), 0.72) * 20.5;
      baseX[i] = Math.cos(angle) * radius;
      baseY[i] = Math.sin(angle) * radius * 0.78;
      zPos[i] = randomZ
        ? TUNNEL_MIN_Z + Math.random() * (TUNNEL_MAX_Z - TUNNEL_MIN_Z)
        : TUNNEL_MIN_Z - Math.random() * 18;
      speed[i] = 32 + Math.random() * 44;
      streakLength[i] = 3.2 + Math.random() * 7.8;
      blueMix[i] = Math.random();
    };

    for (let i = 0; i < STREAK_COUNT; i += 1) {
      seedStreak(i, true);

      const x = baseX[i];
      const y = baseY[i];
      const zHead = zPos[i];
      const zTail = zHead - streakLength[i];

      const pIdx = i * 6;
      positions[pIdx] = x;
      positions[pIdx + 1] = y;
      positions[pIdx + 2] = zHead;
      positions[pIdx + 3] = x;
      positions[pIdx + 4] = y;
      positions[pIdx + 5] = zTail;

      // Head bright white-blue (#fafafa -> #3b82f6), tail deep blue glow fading into backdrop
      COLOR_HEAD_TEMP.copy(COLOR_WHITE).lerp(COLOR_BLUE, blueMix[i] * 0.52);
      COLOR_TAIL_TEMP.copy(COLOR_BLUE).multiplyScalar(0.18);

      colors[pIdx] = COLOR_HEAD_TEMP.r;
      colors[pIdx + 1] = COLOR_HEAD_TEMP.g;
      colors[pIdx + 2] = COLOR_HEAD_TEMP.b;
      colors[pIdx + 3] = COLOR_TAIL_TEMP.r;
      colors[pIdx + 4] = COLOR_TAIL_TEMP.g;
      colors[pIdx + 5] = COLOR_TAIL_TEMP.b;
    }

    const geometry = new THREE.BufferGeometry();
    const positionAttr = new THREE.BufferAttribute(positions, 3);
    positionAttr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', positionAttr);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const streaks = new THREE.LineSegments(geometry, material);
    streaks.frustumCulled = false;
    scene.add(streaks);

    const handleResize = () => {
      const nextWidth = container.clientWidth || window.innerWidth;
      const nextHeight = container.clientHeight || window.innerHeight;
      camera.aspect = nextWidth / Math.max(nextHeight, 1);
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(nextWidth, nextHeight);
    };

    window.addEventListener('resize', handleResize);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let rafId = 0;
    let timerId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        timerId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          timerId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          timerId = window.setTimeout(cb, 80);
        }
      };
      timerId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

      // Subtle tunnel roll for depth sensation
      streaks.rotation.z = elapsed * 0.08;

      for (let i = 0; i < STREAK_COUNT; i += 1) {
        let nextZ = zPos[i] + speed[i] * dt;
        if (nextZ - streakLength[i] > TUNNEL_MAX_Z) {
          seedStreak(i, false);
          nextZ = zPos[i];
        } else {
          zPos[i] = nextZ;
        }

        const pIdx = i * 6;
        const x = baseX[i];
        const y = baseY[i];
        // Slight velocity stretch as streaks approach camera
        const depthBoost = nextZ > -18 ? 1 + (nextZ + 18) * 0.025 : 1;
        const len = streakLength[i] * depthBoost;

        positions[pIdx] = x;
        positions[pIdx + 1] = y;
        positions[pIdx + 2] = nextZ;
        positions[pIdx + 3] = x;
        positions[pIdx + 4] = y;
        positions[pIdx + 5] = nextZ - len;
      }

      positionAttr.needsUpdate = true;
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      window.removeEventListener('resize', handleResize);
      scene.remove(streaks);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Screensaver OmniFlow Hub"
      onClick={() => onDismissRef.current?.()}
      className="fixed inset-0 z-50 bg-[#09090b] overflow-hidden select-none cursor-pointer flex items-center justify-center"
    >
      {/* Dedicated WebGL canvas container */}
      <div ref={mountRef} className="absolute inset-0 pointer-events-none" />

      {/* Subtle radial contrast veil (no backdrop-blur over WebGL) */}
      <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_center,rgba(9,9,11,0.72)_0%,rgba(9,9,11,0.28)_38%,transparent_70%)]" />

      {/* Centered identity & dismiss hint */}
      <div className="relative z-10 flex flex-col items-center text-center px-6 pointer-events-none max-w-xl">
        <div className="w-12 h-0.5 bg-gradient-to-r from-transparent via-[#3b82f6] to-transparent mb-5" />
        <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.28em] text-[#3b82f6] mb-2">
          Idle Mode
        </p>
        <h1 className="text-lg sm:text-2xl md:text-3xl font-bold tracking-tight text-[#fafafa]">
          PT CAKRAWALA HALILINTAR • OmniFlow Hub
        </h1>
        <p className="mt-4 text-xs sm:text-sm font-medium text-zinc-400 tracking-wide">
          Sentuh atau gerakkan kursor untuk melanjutkan
        </p>
      </div>
    </div>
  );
};

export default WarpTunnelScreensaver;
