import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  SPHERE_REFERENCE_URL,
  type SphereState,
  type SphereStyle,
} from '../types';

interface LiquidSphereProps {
  size?: number;
  state?: SphereState;
  primaryColor?: string;
  sphereStyle?: SphereStyle;
  scale?: number;
  animationSpeed?: number;
  animationsEnabled?: boolean;
  audioLevel?: number;
  className?: string;
}

const isSoftwareGl = (() => {
  if (typeof document === 'undefined') return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
})();

// Pre-allocated math helpers (zero GC inside animation loop)
const _dummy = new THREE.Object3D();
const _targetColor = new THREE.Color();
const _silverColor = new THREE.Color('#dce7e4');

export function LiquidSphere({
  size = 240,
  state = 'idle',
  primaryColor = '#10b981',
  sphereStyle = 'liquid-glass',
  scale = 1,
  animationSpeed = 1,
  animationsEnabled = true,
  audioLevel = 0,
  className = '',
}: LiquidSphereProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef({
    state,
    primaryColor,
    sphereStyle,
    scale,
    animationSpeed,
    animationsEnabled,
    audioLevel,
  });

  propsRef.current = {
    state,
    primaryColor,
    sphereStyle,
    scale,
    animationSpeed,
    animationsEnabled,
    audioLevel,
  };

  useEffect(() => {
    if (sphereStyle === 'reference-image') return;
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(size, size);
    renderer.setClearColor(0x000000, 0);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 40);
    camera.position.set(0, 0, 4.65);

    // Procedural studio reflection environment
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmremGenerator.dispose();

    // Balanced 3-point lighting rig
    const hemiLight = new THREE.HemisphereLight('#d9f9ee', '#071410', 1.15);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#ffffff', 2.4);
    keyLight.position.set(3.2, 3.8, 3.6);
    scene.add(keyLight);

    const accentLight = new THREE.PointLight(new THREE.Color(primaryColor), 12, 12);
    accentLight.position.set(-1.6, -1.8, 2.2);
    scene.add(accentLight);

    const rimLight = new THREE.DirectionalLight('#c4d8d4', 1.8);
    rimLight.position.set(-3.0, 1.5, -2.5);
    scene.add(rimLight);

    // Root composite group
    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // 1. Inner translucent liquid wave core with custom Fresnel GLSL displacement
    const coreUniforms = {
      uTime: { value: 0 },
      uAmp: { value: 0.11 },
      uColor: { value: new THREE.Color(primaryColor) },
      uSilver: { value: _silverColor.clone() },
      uGlow: { value: 0.85 },
    };

    const coreGeo = new THREE.IcosahedronGeometry(0.98, 5);
    const coreMat = new THREE.ShaderMaterial({
      uniforms: coreUniforms,
      transparent: true,
      depthWrite: true,
      vertexShader: `
        uniform float uTime;
        uniform float uAmp;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        varying float vWave;

        float waveFn(vec3 p, float t) {
          float w = sin(p.x * 3.1 + t * 1.4) * cos(p.y * 2.8 - t * 1.1);
          w += 0.55 * sin(p.z * 4.2 + t * 1.8 + p.x * 1.7);
          w += 0.35 * cos(p.y * 5.6 + t * 2.2 - p.z * 2.1);
          return w;
        }

        void main() {
          float w = waveFn(normal, uTime);
          vWave = w;
          vec3 displaced = position + normal * (w * uAmp);
          vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
          vViewPos = mvPosition.xyz;
          vNormal = normalize(normalMatrix * normalize(normal + vec3(w * 0.16, -w * 0.12, w * 0.14)));
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform vec3 uSilver;
        uniform float uGlow;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        varying float vWave;

        void main() {
          vec3 viewDir = normalize(-vViewPos);
          float ndotv = clamp(dot(viewDir, normalize(vNormal)), 0.0, 1.0);
          float fresnel = pow(1.0 - ndotv, 2.3);
          float crest = smoothstep(-0.35, 1.15, vWave);

          vec3 deepBase = uColor * 0.14;
          vec3 liquidMid = mix(deepBase, uColor * 1.15, crest * 0.72 + 0.15);
          vec3 highlight = mix(liquidMid, uSilver, pow(crest, 3.0) * 0.55 + fresnel * 0.78);

          // Crisp caustic rim band
          float caustic = pow(max(0.0, dot(reflect(-viewDir, normalize(vNormal)), normalize(vec3(0.45, 0.72, 0.52)))), 14.0);
          vec3 finalColor = highlight + uSilver * caustic * 0.9 + uColor * fresnel * (0.65 * uGlow);

          float alpha = clamp(0.42 + fresnel * 0.52 + crest * 0.16, 0.0, 0.94);
          gl_FragColor = vec4(finalColor, alpha);
        }
      `,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    rootGroup.add(coreMesh);

    // 2. Sculpted inner silver fluid ribbons (TubeGeometry)
    const ribbonMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#d8e6e2'),
      emissive: new THREE.Color(primaryColor),
      emissiveIntensity: 0.35,
      metalness: 0.88,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.72,
    });

    const createRibbonCurve = (phase: number, tilt: number, rBase: number) => {
      const pts: THREE.Vector3[] = [];
      const steps = 40;
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const r = rBase + Math.sin(a * 3 + phase) * 0.12;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const y = Math.sin(a * 2 + phase) * tilt + Math.cos(a * 3 - phase) * 0.08;
        pts.push(new THREE.Vector3(x, y, z));
      }
      return new THREE.CatmullRomCurve3(pts, true);
    };

    const ribbonGroup = new THREE.Group();
    const ribbon1Geo = new THREE.TubeGeometry(createRibbonCurve(0, 0.28, 1.06), 72, 0.026, 8, true);
    const ribbon2Geo = new THREE.TubeGeometry(createRibbonCurve(1.9, -0.34, 0.92), 72, 0.02, 8, true);
    const ribbon1 = new THREE.Mesh(ribbon1Geo, ribbonMat);
    const ribbon2 = new THREE.Mesh(ribbon2Geo, ribbonMat);
    ribbon2.rotation.x = Math.PI * 0.34;
    ribbon2.rotation.y = Math.PI * 0.22;
    ribbonGroup.add(ribbon1, ribbon2);
    rootGroup.add(ribbonGroup);

    // 3. Micro-bubbles suspended inside fluid (InstancedMesh)
    const bubbleCount = 26;
    const bubbleGeo = new THREE.SphereGeometry(0.036, 12, 12);
    const bubbleMat = new THREE.MeshPhysicalMaterial({
      color: '#ecfdf5',
      metalness: 0.15,
      roughness: 0.06,
      transparent: true,
      opacity: 0.72,
      emissive: new THREE.Color(primaryColor),
      emissiveIntensity: 0.3,
    });
    const bubbles = new THREE.InstancedMesh(bubbleGeo, bubbleMat, bubbleCount);
    const bubbleSeeds = Array.from({ length: bubbleCount }, (_, i) => ({
      angle: (i / bubbleCount) * Math.PI * 2 + Math.sin(i * 7.1) * 0.6,
      radius: 0.35 + ((i * 19) % 100) / 145,
      yOff: (((i * 31) % 100) / 100 - 0.5) * 1.4,
      speed: 0.35 + ((i * 13) % 100) / 160,
      scale: 0.45 + ((i * 17) % 100) / 110,
    }));
    bubbles.frustumCulled = false;
    rootGroup.add(bubbles);

    // 4. Outer optical glass shell
    const shellGeo = new THREE.SphereGeometry(1.24, 48, 48);
    const shellMat = new THREE.MeshPhysicalMaterial({
      color: '#eef7f4',
      metalness: 0.05,
      roughness: 0.05,
      transmission: isSoftwareGl ? 0 : 0.92,
      ior: 1.48,
      thickness: 0.85,
      attenuationColor: new THREE.Color(primaryColor),
      attenuationDistance: 2.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: isSoftwareGl ? 0.24 : 0.96,
      depthWrite: false,
      envMapIntensity: 1.65,
    });
    const shellMesh = new THREE.Mesh(shellGeo, shellMat);
    shellMesh.renderOrder = 3;
    rootGroup.add(shellMesh);

    // 5. Outer specular halo ring (subtle in idle, expressive in listening/speaking)
    const haloGeo = new THREE.TorusGeometry(1.42, 0.012, 12, 96);
    const haloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(primaryColor),
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.renderOrder = 4;
    rootGroup.add(haloMesh);

    const halo2Geo = new THREE.TorusGeometry(1.56, 0.008, 8, 96);
    const halo2Mat = new THREE.MeshBasicMaterial({
      color: '#cbd5e1',
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    const halo2Mesh = new THREE.Mesh(halo2Geo, halo2Mat);
    halo2Mesh.rotation.x = Math.PI * 0.18;
    halo2Mesh.renderOrder = 4;
    rootGroup.add(halo2Mesh);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    let elapsed = 0;
    let lastTs = performance.now();
    let curAmp = 0.11;
    let curScale = 1.0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const st = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function updateScene(dt: number) {
      const p = propsRef.current;
      const speed = p.animationsEnabled ? Math.max(0.15, p.animationSpeed) : 0;

      const stateMult =
        p.state === 'thinking'
          ? 2.2
          : p.state === 'speaking'
          ? 1.8
          : p.state === 'listening'
          ? 1.55
          : 1.0;

      elapsed += dt * speed * stateMult;

      // Smooth color transition
      _targetColor.set(p.primaryColor || '#10b981');
      if (p.sphereStyle === 'silver-orb') {
        _targetColor.lerp(_silverColor, 0.72);
      }
      coreUniforms.uColor.value.lerp(_targetColor, Math.min(1, dt * 4));
      accentLight.color.lerp(_targetColor, Math.min(1, dt * 4));
      ribbonMat.emissive.lerp(_targetColor, Math.min(1, dt * 4));
      bubbleMat.emissive.lerp(_targetColor, Math.min(1, dt * 4));
      haloMat.color.lerp(_targetColor, Math.min(1, dt * 4));
      shellMat.attenuationColor.lerp(_targetColor, Math.min(1, dt * 4));

      // Reactivity amplitude
      const audioBoost = Math.min(0.16, p.audioLevel * 0.16);
      const targetAmp =
        p.state === 'listening'
          ? 0.17 + audioBoost
          : p.state === 'speaking'
          ? 0.16 + Math.abs(Math.sin(elapsed * 4.5)) * 0.08
          : p.state === 'thinking'
          ? 0.15
          : 0.085;
      curAmp = THREE.MathUtils.damp(curAmp, targetAmp, 5.5, dt);

      coreUniforms.uTime.value = elapsed;
      coreUniforms.uAmp.value = curAmp;
      coreUniforms.uGlow.value =
        p.state === 'idle' ? 0.85 : p.state === 'thinking' ? 1.35 : 1.55;

      // Scale & style presentation
      const pulse =
        p.animationsEnabled && p.state !== 'idle'
          ? Math.sin(elapsed * 2.8) * 0.04 + audioBoost * 0.35
          : p.animationsEnabled
          ? Math.sin(elapsed * 1.1) * 0.015
          : 0;
      const targetScale = (p.scale || 1) * (1 + pulse);
      curScale = THREE.MathUtils.damp(curScale, targetScale, 6, dt);
      rootGroup.scale.setScalar(curScale);

      // Show/hide ribbons & halos per style
      const showRing =
        p.sphereStyle === 'pulse-ring' ||
        p.state === 'listening' ||
        p.state === 'speaking';
      ribbonGroup.visible = p.sphereStyle !== 'pulse-ring';
      haloMesh.visible = true;
      haloMat.opacity = showRing
        ? 0.42 + Math.sin(elapsed * 2.6) * 0.18
        : p.sphereStyle === 'silver-orb'
        ? 0.25
        : 0.14;
      halo2Mat.opacity = showRing ? 0.26 : 0.09;

      // Smooth rotations
      coreMesh.rotation.y = elapsed * 0.28;
      coreMesh.rotation.x = Math.sin(elapsed * 0.18) * 0.22;

      ribbon1.rotation.y = elapsed * 0.45;
      ribbon1.rotation.z = Math.sin(elapsed * 0.32) * 0.35;
      ribbon2.rotation.y = -elapsed * 0.38;
      ribbon2.rotation.x = Math.PI * 0.34 + Math.cos(elapsed * 0.25) * 0.24;

      haloMesh.rotation.z = elapsed * 0.22;
      haloMesh.rotation.x = Math.sin(elapsed * 0.35) * 0.45;
      halo2Mesh.rotation.y = -elapsed * 0.3;

      // Update floating micro-bubbles
      for (let i = 0; i < bubbleCount; i++) {
        const b = bubbleSeeds[i];
        const a = b.angle + elapsed * b.speed * 0.55;
        const r = b.radius * (0.95 + Math.sin(elapsed * 0.9 + i) * 0.06);
        _dummy.position.set(
          Math.cos(a) * r,
          b.yOff * 0.8 + Math.sin(elapsed * b.speed + i * 1.4) * 0.16,
          Math.sin(a) * r
        );
        _dummy.scale.setScalar(b.scale * (0.9 + Math.sin(elapsed * 1.8 + i) * 0.15));
        _dummy.updateMatrix();
        bubbles.setMatrixAt(i, _dummy.matrix);
      }
      bubbles.instanceMatrix.needsUpdate = true;
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      updateScene(dt);
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    updateScene(0.016);
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      envRT.dispose();
      coreGeo.dispose();
      coreMat.dispose();
      ribbon1Geo.dispose();
      ribbon2Geo.dispose();
      ribbonMat.dispose();
      bubbleGeo.dispose();
      bubbleMat.dispose();
      shellGeo.dispose();
      shellMat.dispose();
      haloGeo.dispose();
      haloMat.dispose();
      halo2Geo.dispose();
      halo2Mat.dispose();
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [size, sphereStyle]);

  // Reference image fallback / selectable mode (uses the user's attached high-detail sphere)
  if (sphereStyle === 'reference-image') {
    const isActive = state !== 'idle';
    return (
      <div
        className={`relative flex items-center justify-center select-none ${className}`}
        style={{ width: size, height: size }}
      >
        <div
          className={`absolute inset-0 rounded-full pointer-events-none ${
            animationsEnabled && isActive ? 'pear-ripple-ring' : ''
          }`}
          style={{
            background: `radial-gradient(circle, ${primaryColor}38 0%, transparent 68%)`,
            transform: `scale(${scale * (isActive ? 1.12 : 1)})`,
            transition: 'transform 200ms ease-out',
          }}
        />
        <img
          src={SPHERE_REFERENCE_URL}
          alt="Esfera líquida PEAR AI"
          referrerPolicy="no-referrer"
          className="relative w-full h-full object-contain rounded-full mix-blend-screen"
          style={{
            transform: `scale(${scale * (state === 'listening' ? 1.05 : 1)})`,
            transition: 'transform 300ms ease-out',
            filter:
              state === 'thinking'
                ? `drop-shadow(0 0 24px ${primaryColor}88)`
                : `drop-shadow(0 0 14px ${primaryColor}55)`,
          }}
        />
      </div>
    );
  }

  return (
    <div
      className={`relative flex items-center justify-center select-none ${className}`}
      style={{ width: size, height: size }}
    >
      <div
        className="absolute inset-0 rounded-full pointer-events-none"
        style={{
          background: `radial-gradient(circle, ${primaryColor}2b 0%, transparent 66%)`,
          transform: `scale(${scale * (state !== 'idle' ? 1.14 : 1)})`,
          transition: 'transform 240ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      />
      <div ref={mountRef} className="relative w-full h-full" />
    </div>
  );
}
