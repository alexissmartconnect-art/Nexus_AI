import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

export type NexusOrbState =
  | 'ambient'
  | 'idle'
  | 'listening'
  | 'processing'
  | 'thinking'
  | 'speaking'
  | 'error'
  | 'disconnected';

export interface NexusHolographicOrb3DProps {
  orbState?: NexusOrbState;
  state?: NexusOrbState;
  size?: number;
  audioLevel: number; // 0.0 to 1.0 (real-time live audio volume)
  getFrequencyData?: () => Uint8Array | null;
  onOrbClick?: () => void;
  className?: string;
  isInteractive?: boolean;
  isSuspended?: boolean;
}

// Ultra-refined fluid state color palettes (Core, Fluid Fresnel, Aura/Secondary, Ring/Veil, Particles, Inner Singularity)
const STATE_PALETTES: Record<
  NexusOrbState,
  {
    coreColor: THREE.Color;
    fresnelColor: THREE.Color;
    secondaryColor: THREE.Color;
    ringColor: THREE.Color;
    particleColor: THREE.Color;
    innerCoreColor: THREE.Color;
    speedMultiplier: number;
    distortionAmp: number;
    viscosity: number;
  }
> = {
  ambient: {
    coreColor: new THREE.Color(0x0284c7),       // Deep Electric Sky
    fresnelColor: new THREE.Color(0x22d3ee),    // Bright Cyan Neon
    secondaryColor: new THREE.Color(0x06b6d4),  // Aqua Teal
    ringColor: new THREE.Color(0x38bdf8),       // Celestial Blue
    particleColor: new THREE.Color(0xa5f3fc),   // Bright Cyan Liquid Drops
    innerCoreColor: new THREE.Color(0x0ea5e9),  // Pure Aqua Core
    speedMultiplier: 0.85,
    distortionAmp: 0.14,
    viscosity: 1.2,
  },
  idle: {
    coreColor: new THREE.Color(0x0369a1),       // Deep Sapphire
    fresnelColor: new THREE.Color(0x38bdf8),    // Cyan Pulse
    secondaryColor: new THREE.Color(0x0284c7),  // Azure Fluid
    ringColor: new THREE.Color(0x60a5fa),       // Electric Blue
    particleColor: new THREE.Color(0xbae6fd),   // Star White-Cyan
    innerCoreColor: new THREE.Color(0x0284c7),  // Core Fluid Singularity
    speedMultiplier: 0.95,
    distortionAmp: 0.16,
    viscosity: 1.0,
  },
  listening: {
    coreColor: new THREE.Color(0xb45309),       // Deep Amber Bronze
    fresnelColor: new THREE.Color(0xfbbf24),    // Radiant Gold
    secondaryColor: new THREE.Color(0xf59e0b),  // Molten Amber
    ringColor: new THREE.Color(0xfde047),       // Bright Solar Yellow
    particleColor: new THREE.Color(0xfef9c3),   // Gold Stardust
    innerCoreColor: new THREE.Color(0xf59e0b),  // Molten Gold Core
    speedMultiplier: 1.4,
    distortionAmp: 0.32,
    viscosity: 0.85,
  },
  processing: {
    coreColor: new THREE.Color(0x6b21a8),       // Deep Royal Purple
    fresnelColor: new THREE.Color(0xc084fc),    // Neon Lilac
    secondaryColor: new THREE.Color(0xa855f7),  // Electric Violet
    ringColor: new THREE.Color(0xe879f9),       // Electric Fuchsia
    particleColor: new THREE.Color(0xf5d0fe),   // Violet Plasma
    innerCoreColor: new THREE.Color(0x9333ea),  // Violet Singularity
    speedMultiplier: 1.9,
    distortionAmp: 0.26,
    viscosity: 0.9,
  },
  thinking: {
    coreColor: new THREE.Color(0x86198f),       // Deep Magenta
    fresnelColor: new THREE.Color(0xf43f5e),    // Laser Rose
    secondaryColor: new THREE.Color(0xec4899),  // Pink Liquid
    ringColor: new THREE.Color(0xfb7185),       // Bright Coral
    particleColor: new THREE.Color(0xfecdd3),   // Glowing Rosé Droplets
    innerCoreColor: new THREE.Color(0xec4899),  // Hot Pink Core
    speedMultiplier: 2.2,
    distortionAmp: 0.34,
    viscosity: 0.75,
  },
  speaking: {
    coreColor: new THREE.Color(0x0369a1),       // High-Voltage Cobalt
    fresnelColor: new THREE.Color(0x00f5ff),    // Hyper Cyan
    secondaryColor: new THREE.Color(0x0ea5e9),  // Ocean Blue Wave
    ringColor: new THREE.Color(0x67e8f9),       // Acoustic Cyan
    particleColor: new THREE.Color(0xe0f2fe),   // Pure Aqua Liquid Sparks
    innerCoreColor: new THREE.Color(0x38bdf8),  // Luminous Blue Core
    speedMultiplier: 1.8,
    distortionAmp: 0.42,
    viscosity: 0.7,
  },
  error: {
    coreColor: new THREE.Color(0x881337),       // Deep Dark Crimson
    fresnelColor: new THREE.Color(0xf43f5e),    // Carmine Warning
    secondaryColor: new THREE.Color(0xe11d48),  // Blood Orange Fluid
    ringColor: new THREE.Color(0xfb7185),       // Coral Flash
    particleColor: new THREE.Color(0xffe4e6),   // Spark Ruby
    innerCoreColor: new THREE.Color(0xe11d48),  // Red Alert Core
    speedMultiplier: 0.75,
    distortionAmp: 0.22,
    viscosity: 1.4,
  },
  disconnected: {
    coreColor: new THREE.Color(0x0f172a),       // Deep Obsidian
    fresnelColor: new THREE.Color(0x475569),    // Stealth Slate
    secondaryColor: new THREE.Color(0x334155),  // Dark Mist
    ringColor: new THREE.Color(0x64748b),       // Muted Steel
    particleColor: new THREE.Color(0x94a3b8),   // Dim Dust
    innerCoreColor: new THREE.Color(0x1e293b),  // Inert Singularity
    speedMultiplier: 0.35,
    distortionAmp: 0.08,
    viscosity: 2.0,
  },
};

// Pure Organic Fluid Plasma Vertex Shader with 3D Simplex Domain Warping & Smooth Normals
const FLUID_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uAudioLevel;
  uniform float uDistortion;
  uniform float uShockwave;
  uniform float uViscosity;
  
  varying vec3 vNormal;
  varying vec3 vPosition;
  varying vec3 vViewPosition;
  varying float vDisplacement;
  varying float vFluidEnergy;

  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 permute(vec4 x) { return mod289(((x*34.0)+1.0)*x); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

  float snoise(vec3 v) {
    const vec2 C = vec2(1.0/6.0, 1.0/3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

    vec3 i  = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);

    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);

    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;

    i = mod289(i);
    vec4 p = permute(permute(permute(
              i.z + vec4(0.0, i1.z, i2.z, 1.0))
            + i.y + vec4(0.0, i1.y, i2.y, 1.0))
            + i.x + vec4(0.0, i1.x, i2.x, 1.0));

    float n_ = 0.142857142857;
    vec3 ns = n_ * D.wyz - D.xzx;

    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);

    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);

    vec4 x = x_ *ns.x + ns.yyyy;
    vec4 y = y_ *ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);

    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);

    vec4 s0 = floor(b0)*2.0 + 1.0;
    vec4 s1 = floor(b1)*2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));

    vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;

    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);

    vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2, p2), dot(p3,p3)));
    p0 *= norm.x;
    p1 *= norm.y;
    p2 *= norm.z;
    p3 *= norm.w;

    vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
  }

  // Smooth multi-octave 3D fluid displacement with organic swirling domain warping
  float getFluidWave(vec3 p) {
    float t = uTime * 0.35;
    
    // Smooth 3D domain warp simulates fluid convection & eddies
    vec3 warp = vec3(
      snoise(p * 1.05 + vec3(t * 0.32, 0.0, 0.0)),
      snoise(p * 1.05 + vec3(0.0, t * 0.32, 0.0)),
      snoise(p * 1.05 + vec3(0.0, 0.0, t * 0.32))
    );

    vec3 fluidPos = p + warp * 0.30;
    float n1 = snoise(fluidPos * 1.20 + vec3(t * 0.40));
    float n2 = snoise(fluidPos * 2.10 - vec3(t * 0.58)) * 0.38;
    float n3 = snoise(fluidPos * 3.60 + vec3(t * 0.85)) * 0.16;
    
    // Ripple effect from shockwave
    float ripple = sin(length(p) * 12.0 - uTime * 6.0) * uShockwave * 0.18;
    
    return (n1 + n2 + n3) / 1.54 + ripple;
  }

  void main() {
    vPosition = position;
    
    // Compute smooth fluid wave
    float fluidWave = getFluidWave(position);
    vFluidEnergy = fluidWave;

    // Organic fluid swelling modulated by audio level & interaction
    float fluidAmp = (uDistortion + uAudioLevel * 0.32 + uShockwave * 0.15);
    float displacement = fluidWave * fluidAmp;

    vDisplacement = displacement;

    // Displace vertex along normal smoothly
    vec3 newPosition = position + normal * displacement;

    // Recompute smooth analytical fluid normal using finite differences
    float eps = 0.030;
    vec3 tangent1 = normalize(vec3(-position.y, position.x, 0.0));
    if (length(tangent1) < 0.001) tangent1 = vec3(1.0, 0.0, 0.0);
    vec3 tangent2 = normalize(cross(normal, tangent1));

    vec3 p1 = (position + tangent1 * eps);
    vec3 p2 = (position + tangent2 * eps);
    p1 = p1 + normalize(p1) * (getFluidWave(p1) * fluidAmp);
    p2 = p2 + normalize(p2) * (getFluidWave(p2) * fluidAmp);

    vec3 displacedNormal = normalize(cross(p1 - newPosition, p2 - newPosition));
    if (dot(displacedNormal, normal) < 0.0) displacedNormal = -displacedNormal;
    
    vNormal = normalize(normalMatrix * mix(normal, displacedNormal, 0.80));

    vec4 mvPosition = modelViewMatrix * vec4(newPosition, 1.0);
    vViewPosition = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

// Pure Molten Plasma & Bioluminescent Fluid Liquid Fragment Shader
const FLUID_FRAGMENT_SHADER = `
  uniform vec3 uCoreColor;
  uniform vec3 uFresnelColor;
  uniform vec3 uSecondaryColor;
  uniform float uTime;
  uniform float uAudioLevel;
  uniform float uAlpha;

  varying vec3 vNormal;
  varying vec3 vPosition;
  varying vec3 vViewPosition;
  varying float vDisplacement;
  varying float vFluidEnergy;

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPosition);

    // Ultra-Smooth Multi-Band Chromatic Dispersion Fresnel on the Liquid Rim
    float NdotV = max(dot(normal, viewDir), 0.0);
    float fresnel = 1.0 - NdotV;
    
    // Chromatic dispersion offsets for subtle spectral halo
    float fresnelR = pow(fresnel, 2.3);
    float fresnelG = pow(fresnel, 1.9);
    float fresnelB = pow(fresnel, 1.6);
    float fresnelSoft = pow(fresnel, 1.12);

    // Liquid Specular Sheen (Dual-light metallic reflection & specular gloss)
    vec3 lightDir1 = normalize(vec3(0.60, 0.70, 1.0));
    vec3 lightDir2 = normalize(vec3(-0.70, -0.40, 0.85));
    vec3 half1 = normalize(lightDir1 + viewDir);
    vec3 half2 = normalize(lightDir2 + viewDir);

    float spec1 = pow(max(dot(normal, half1), 0.0), 40.0);
    float spec2 = pow(max(dot(normal, half2), 0.0), 20.0);

    // Deep Subsurface Bioluminescent Fluid Core
    float coreGlow = 0.52 + uAudioLevel * 0.55 + vDisplacement * 0.80;
    vec3 innerFluid = mix(uCoreColor, uSecondaryColor, clamp(vFluidEnergy * 0.5 + 0.5, 0.0, 1.0));
    vec3 baseCore = innerFluid * coreGlow;

    // Chromatic Iridescence on Liquid Rim
    vec3 rimColor = vec3(
      mix(uFresnelColor.r, 1.0, fresnelR * 0.40),
      mix(uFresnelColor.g, 1.0, fresnelG * 0.40),
      mix(uFresnelColor.b, 1.0, fresnelB * 0.40)
    );
    vec3 liquidColor = mix(baseCore, rimColor, fresnelG * 1.30);

    // Additive Soft Plasma Radiance & High-End Specular Glint
    liquidColor += uFresnelColor * (fresnelSoft * 0.75);
    liquidColor += (vec3(1.0, 1.0, 1.0) * spec1 * 0.95) + (uFresnelColor * spec2 * 0.55);

    // Ultra-soft volumetric opacity without hard cutoff
    float alpha = clamp((fresnelG * 1.35 + coreGlow * 0.48) * uAlpha, 0.0, 1.0);
    gl_FragColor = vec4(liquidColor, alpha);
  }
`;

// Translucent Outer Fluid Membrane / Caustics Halo Shader
const MEMBRANE_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uAudioLevel;
  uniform float uDistortion;
  
  varying vec3 vNormal;
  varying vec3 vViewPosition;

  void main() {
    vNormal = normalize(normalMatrix * normal);
    
    // Gentle counter-pulsing fluid envelope
    float pulse = sin(position.y * 3.2 + uTime * 1.6) * cos(position.x * 3.2 - uTime * 1.4) * 0.038;
    vec3 newPos = position + normal * (pulse * (1.0 + uAudioLevel * 0.55));
    
    vec4 mvPosition = modelViewMatrix * vec4(newPos, 1.0);
    vViewPosition = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const MEMBRANE_FRAGMENT_SHADER = `
  uniform vec3 uFresnelColor;
  uniform vec3 uSecondaryColor;
  uniform float uAudioLevel;
  uniform float uAlpha;

  varying vec3 vNormal;
  varying vec3 vViewPosition;

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPosition);

    float fresnel = 1.0 - max(dot(normal, viewDir), 0.0);
    float glow = pow(fresnel, 2.8);
    
    vec3 color = mix(uSecondaryColor, uFresnelColor, fresnel);
    float alpha = glow * (0.42 + uAudioLevel * 0.45) * uAlpha;

    gl_FragColor = vec4(color, alpha);
  }
`;

export const NexusHolographicOrb3D: React.FC<NexusHolographicOrb3DProps> = ({
  orbState,
  state,
  size,
  audioLevel,
  onOrbClick,
  className = '',
  isInteractive = true,
  isSuspended = false,
}) => {
  const effectiveOrbState = orbState || state || 'ambient';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const audioLevelRef = useRef<number>(audioLevel);
  const orbStateRef = useRef<NexusOrbState>(effectiveOrbState);
  const isSuspendedRef = useRef<boolean>(Boolean(isSuspended));
  const resumeLoopRef = useRef<(() => void) | null>(null);
  const pauseLoopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    audioLevelRef.current = audioLevel;
  }, [audioLevel]);

  useEffect(() => {
    orbStateRef.current = effectiveOrbState;
  }, [effectiveOrbState]);

  useEffect(() => {
    isSuspendedRef.current = Boolean(isSuspended);
    if (isSuspended) {
      pauseLoopRef.current?.();
    } else {
      resumeLoopRef.current?.();
    }
  }, [isSuspended]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let animId: number | null = null;
    let width = container.clientWidth || 360;
    let height = container.clientHeight || 360;

    // 1. Three.js Scene & Fixed Central Camera Setup (EXACT ZERO PARALLAX - Pure Steady Symmetry)
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    // Camera is permanently locked dead-center at distance 4.4 to ensure all elements fit smoothly inside frustum
    camera.position.set(0, 0, 4.4);
    camera.lookAt(0, 0, 0);

    // 2. High-Precision WebGL Renderer with High-DPI Antialiasing & ACES Tone Mapping
    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
      precision: 'highp',
    });
    const maxDpr = Math.min(window.devicePixelRatio || 1, 2.5);
    renderer.setPixelRatio(maxDpr);
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.55;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.maxWidth = '100%';
    renderer.domElement.style.maxHeight = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.pointerEvents = 'none';
    renderer.domElement.style.background = 'transparent';
    container.appendChild(renderer.domElement);

    const initialPalette = STATE_PALETTES[orbStateRef.current] || STATE_PALETTES.idle;

    const currentCoreColor = initialPalette.coreColor.clone();
    const currentFresnelColor = initialPalette.fresnelColor.clone();
    const currentSecondaryColor = initialPalette.secondaryColor.clone();
    const currentRingColor = initialPalette.ringColor.clone();
    const currentParticleColor = initialPalette.particleColor.clone();
    const currentInnerCoreColor = initialPalette.innerCoreColor.clone();

    // 3. Central Inner Liquid Singularity (Glowing Nucleus)
    const singularityGeo = new THREE.SphereGeometry(0.38, 48, 48);
    const singularityMat = new THREE.MeshBasicMaterial({
      color: currentInnerCoreColor,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
    });
    const singularityMesh = new THREE.Mesh(singularityGeo, singularityMat);
    scene.add(singularityMesh);

    // 4. Main High-Density Fluid Liquid Plasma Sphere (Silky Smooth, 144x144 Segments)
    const fluidSphereGeo = new THREE.SphereGeometry(1.0, 144, 144);
    const fluidMaterial = new THREE.ShaderMaterial({
      vertexShader: FLUID_VERTEX_SHADER,
      fragmentShader: FLUID_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0.0 },
        uAudioLevel: { value: 0.0 },
        uDistortion: { value: initialPalette.distortionAmp },
        uShockwave: { value: 0.0 },
        uViscosity: { value: initialPalette.viscosity },
        uCoreColor: { value: currentCoreColor },
        uFresnelColor: { value: currentFresnelColor },
        uSecondaryColor: { value: currentSecondaryColor },
        uAlpha: { value: 0.96 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const fluidSphere = new THREE.Mesh(fluidSphereGeo, fluidMaterial);
    scene.add(fluidSphere);

    // 5. Outer Translucent Liquid Membrane (Secondary Fluid Envelope, 96x96 Segments)
    const membraneGeo = new THREE.SphereGeometry(1.08, 96, 96);
    const membraneMaterial = new THREE.ShaderMaterial({
      vertexShader: MEMBRANE_VERTEX_SHADER,
      fragmentShader: MEMBRANE_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0.0 },
        uAudioLevel: { value: 0.0 },
        uDistortion: { value: initialPalette.distortionAmp },
        uFresnelColor: { value: currentFresnelColor },
        uSecondaryColor: { value: currentSecondaryColor },
        uAlpha: { value: 0.88 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const membraneMesh = new THREE.Mesh(membraneGeo, membraneMaterial);
    scene.add(membraneMesh);

    // 6. Ethereal Fluid Veil (Soft Atmospheric Shield)
    const fluidVeilGeo = new THREE.SphereGeometry(1.22, 64, 64);
    const fluidVeilMat = new THREE.MeshBasicMaterial({
      color: currentRingColor,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      wireframe: false,
      depthWrite: false,
    });
    const fluidVeilMesh = new THREE.Mesh(fluidVeilGeo, fluidVeilMat);
    scene.add(fluidVeilMesh);

    // 7. Refined Celestial Gyro Rings (High-Tech Holographic Orbit Rings)
    const ringGroup = new THREE.Group();
    
    // Equatorial primary harmonic ring
    const ring1Geo = new THREE.TorusGeometry(1.30, 0.008, 16, 120);
    const ring1Mat = new THREE.MeshBasicMaterial({
      color: currentRingColor,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring1Mesh = new THREE.Mesh(ring1Geo, ring1Mat);
    ring1Mesh.rotation.x = Math.PI / 2.3;
    ringGroup.add(ring1Mesh);

    // Tilted harmonic secondary ring
    const ring2Geo = new THREE.TorusGeometry(1.40, 0.006, 16, 120);
    const ring2Mat = new THREE.MeshBasicMaterial({
      color: currentFresnelColor,
      transparent: true,
      opacity: 0.40,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring2Mesh = new THREE.Mesh(ring2Geo, ring2Mat);
    ring2Mesh.rotation.x = -Math.PI / 3.0;
    ring2Mesh.rotation.y = Math.PI / 6.0;
    ringGroup.add(ring2Mesh);

    scene.add(ringGroup);

    // 8. Dynamic Orbital Fluid Droplets (Liquid Satellites with Light Beacons)
    const orbitalNodes: { mesh: THREE.Mesh; speed: number; orbitRadius: number; angle: number; phase: number }[] = [];
    for (let k = 0; k < 5; k++) {
      const nodeGeo = new THREE.SphereGeometry(0.036, 24, 24);
      const nodeMat = new THREE.MeshBasicMaterial({
        color: currentFresnelColor,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
      });
      const nodeMesh = new THREE.Mesh(nodeGeo, nodeMat);
      scene.add(nodeMesh);
      orbitalNodes.push({
        mesh: nodeMesh,
        speed: 1.0 + k * 0.28,
        orbitRadius: 1.25 + k * 0.06,
        angle: (k * Math.PI * 2) / 5,
        phase: k * 1.4,
      });
    }

    // 9. Surrounding Bioluminescent Liquid Droplets Cloud (Strictly Contained Inside View Frustum)
    const particleCount = 380;
    const particleGeometry = new THREE.BufferGeometry();
    const particlePositions = new Float32Array(particleCount * 3);
    const particleSpeeds = new Float32Array(particleCount);
    const particleBaseDistances = new Float32Array(particleCount);

    for (let i = 0; i < particleCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 2 - 1);
      // Confine all particles well within radius 1.50 (frustum limit is > 1.82)
      const distance = 1.10 + Math.random() * 0.38;

      particlePositions[i * 3] = distance * Math.sin(phi) * Math.cos(theta);
      particlePositions[i * 3 + 1] = distance * Math.sin(phi) * Math.sin(theta);
      particlePositions[i * 3 + 2] = distance * Math.cos(phi);

      particleSpeeds[i] = 0.003 + Math.random() * 0.008;
      particleBaseDistances[i] = distance;
    }

    particleGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));

    const createDropletTexture = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, 64, 64);
        const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 26);
        grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
        grad.addColorStop(0.3, 'rgba(230, 250, 255, 0.85)');
        grad.addColorStop(0.65, 'rgba(56, 189, 248, 0.25)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 64, 64);
      }
      return new THREE.CanvasTexture(canvas);
    };

    const dropletTexture = createDropletTexture();
    const dropletMaterial = new THREE.PointsMaterial({
      size: 0.052,
      map: dropletTexture,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      color: currentParticleColor,
    });

    const particles = new THREE.Points(particleGeometry, dropletMaterial);
    scene.add(particles);

    // 10. Volumetric Ethereal Halo Atmosphere (Smooth Radial Fade, Zero Frustum Clipping)
    const glowGeo = new THREE.PlaneGeometry(2.8, 2.8);
    const createHaloTexture = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, 256, 256);
        const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 100);
        grad.addColorStop(0, 'rgba(255, 255, 255, 0.65)');
        grad.addColorStop(0.25, 'rgba(120, 225, 255, 0.32)');
        grad.addColorStop(0.55, 'rgba(6, 182, 212, 0.08)');
        grad.addColorStop(0.80, 'rgba(6, 182, 212, 0.012)');
        grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 256, 256);
      }
      return new THREE.CanvasTexture(canvas);
    };

    const haloTexture = createHaloTexture();
    const haloMat = new THREE.MeshBasicMaterial({
      map: haloTexture,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      color: currentFresnelColor,
      opacity: 0.45,
    });
    const haloMesh = new THREE.Mesh(glowGeo, haloMat);
    scene.add(haloMesh);

    // 11. Shockwave Ripple Impulse (Without Parallax)
    let smoothedAudio = 0;
    let tactileRipple = 0;
    let shockwaveIntensity = 0;
    const clock = new THREE.Clock();

    const handlePointerDown = () => {
      tactileRipple = 0.55;
      shockwaveIntensity = 1.0;
    };

    container.addEventListener('pointerdown', handlePointerDown);

    // 12. Main 60 FPS Render Loop (Rock-Solid Camera Position, Zero Parallax Tilt)
    const render = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        animId = null;
        return;
      }
      if (isSuspendedRef.current) {
        animId = null;
        return;
      }

      const delta = clock.getDelta();
      const elapsedTime = clock.getElapsedTime();

      // Smooth decay of interactive impulses
      tactileRipple *= 0.91;
      shockwaveIntensity *= 0.88;

      const targetAudio = Math.min(1.0, Math.max(0.0, audioLevelRef.current));
      smoothedAudio += (targetAudio - smoothedAudio) * 0.22;
      const effectiveAudio = Math.max(smoothedAudio, tactileRipple);

      const activeState = orbStateRef.current;
      const palette = STATE_PALETTES[activeState] || STATE_PALETTES.idle;

      // CAMERA IS FIXED: ABSOLUTELY ZERO PARALLAX TILT OR OFFSET
      camera.position.set(0, 0, 4.1);
      camera.lookAt(0, 0, 0);

      // Smooth color transitions
      currentCoreColor.lerp(palette.coreColor, 0.12);
      currentFresnelColor.lerp(palette.fresnelColor, 0.12);
      currentSecondaryColor.lerp(palette.secondaryColor, 0.12);
      currentRingColor.lerp(palette.ringColor, 0.12);
      currentParticleColor.lerp(palette.particleColor, 0.12);
      currentInnerCoreColor.lerp(palette.innerCoreColor, 0.12);

      // Core Fluid Uniform updates
      fluidMaterial.uniforms.uTime.value = elapsedTime * palette.speedMultiplier;
      fluidMaterial.uniforms.uAudioLevel.value = effectiveAudio;
      fluidMaterial.uniforms.uDistortion.value = palette.distortionAmp;
      fluidMaterial.uniforms.uShockwave.value = shockwaveIntensity;
      fluidMaterial.uniforms.uViscosity.value = palette.viscosity;
      fluidMaterial.uniforms.uCoreColor.value = currentCoreColor;
      fluidMaterial.uniforms.uFresnelColor.value = currentFresnelColor;
      fluidMaterial.uniforms.uSecondaryColor.value = currentSecondaryColor;

      // Membrane Uniform updates
      membraneMaterial.uniforms.uTime.value = elapsedTime * palette.speedMultiplier;
      membraneMaterial.uniforms.uAudioLevel.value = effectiveAudio;
      membraneMaterial.uniforms.uDistortion.value = palette.distortionAmp;
      membraneMaterial.uniforms.uFresnelColor.value = currentFresnelColor;
      membraneMaterial.uniforms.uSecondaryColor.value = currentSecondaryColor;

      // Update materials
      singularityMat.color.copy(currentInnerCoreColor);
      dropletMaterial.color.copy(currentParticleColor);
      haloMat.color.copy(currentFresnelColor);
      haloMat.opacity = 0.40 + effectiveAudio * 0.48 + shockwaveIntensity * 0.30;
      ring1Mat.color.copy(currentRingColor);
      ring2Mat.color.copy(currentFresnelColor);

      // Singularity liquid pulse
      const singScale = 1.0 + Math.sin(elapsedTime * 3.0) * 0.08 + effectiveAudio * 0.40;
      singularityMesh.scale.set(singScale, singScale, singScale);

      // Fluid sphere rotation & organic breathing scale
      const baseRotSpeed = 0.28 * palette.speedMultiplier;
      fluidSphere.rotation.y += baseRotSpeed * delta;
      fluidSphere.rotation.x += baseRotSpeed * 0.38 * delta;

      const thinkingPulse = activeState === 'thinking' ? Math.sin(elapsedTime * 6.0) * 0.05 : 0;
      const coreScale = 1.0 + effectiveAudio * 0.16 + thinkingPulse;
      fluidSphere.scale.set(coreScale, coreScale, coreScale);

      // Counter-rotate outer membrane smoothly
      membraneMesh.rotation.y -= (baseRotSpeed * 0.55) * delta;
      membraneMesh.rotation.z += (baseRotSpeed * 0.25) * delta;
      const membraneScale = 1.0 + effectiveAudio * 0.13;
      membraneMesh.scale.set(membraneScale, membraneScale, membraneScale);

      // Animate ethereal fluid veil smoothly
      fluidVeilMesh.rotation.y += (baseRotSpeed * 0.40) * delta;
      fluidVeilMesh.rotation.x -= (baseRotSpeed * 0.20) * delta;
      fluidVeilMat.color.copy(currentRingColor);
      const veilScale = 1.0 + Math.sin(elapsedTime * 1.6) * 0.035 + effectiveAudio * 0.16;
      fluidVeilMesh.scale.set(veilScale, veilScale, veilScale);
      fluidVeilMat.opacity = 0.14 + effectiveAudio * 0.16;

      // Animate gyro rings (harmonic precession)
      ringGroup.rotation.y += (baseRotSpeed * 0.5) * delta;
      ringGroup.rotation.z += (baseRotSpeed * 0.25) * delta;
      const ringScale = 1.0 + effectiveAudio * 0.12;
      ringGroup.scale.set(ringScale, ringScale, ringScale);

      // Animate orbital fluid droplets
      orbitalNodes.forEach((node) => {
        node.angle += node.speed * palette.speedMultiplier * delta;
        const x = Math.cos(node.angle) * node.orbitRadius;
        const y = Math.sin(node.angle * 1.1 + node.phase) * (node.orbitRadius * 0.45);
        const z = Math.sin(node.angle) * node.orbitRadius;
        node.mesh.position.set(x, y, z);
        (node.mesh.material as THREE.MeshBasicMaterial).color.copy(currentFresnelColor);
      });

      // Rotate liquid droplet cloud with fluid motion
      particles.rotation.y += 0.06 * palette.speedMultiplier * delta;
      particles.rotation.x += 0.03 * palette.speedMultiplier * delta;

      // Halo scale with audio & pulse
      const haloScale = 1.0 + effectiveAudio * 0.15;
      haloMesh.scale.set(haloScale, haloScale, haloScale);

      renderer.render(scene, camera);
      animId = requestAnimationFrame(render);
    };

    const stopLoop = () => {
      if (animId !== null) {
        cancelAnimationFrame(animId);
        animId = null;
      }
    };

    const startLoop = () => {
      const isHidden = typeof document !== 'undefined' ? document.hidden : false;
      if (animId === null && !isHidden && !isSuspendedRef.current) {
        clock.getDelta();
        animId = requestAnimationFrame(render);
      }
    };

    resumeLoopRef.current = startLoop;
    pauseLoopRef.current = stopLoop;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    if (!document.hidden && !isSuspendedRef.current) {
      animId = requestAnimationFrame(render);
    }

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const newWidth = Math.round(entry.contentRect.width);
        const newHeight = Math.round(entry.contentRect.height);
        if (newWidth > 0 && newHeight > 0) {
          camera.aspect = newWidth / newHeight;
          camera.updateProjectionMatrix();
          renderer.setSize(newWidth, newHeight, false);
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      stopLoop();
      resumeLoopRef.current = null;
      pauseLoopRef.current = null;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      resizeObserver.disconnect();

      container.removeEventListener('pointerdown', handlePointerDown);

      singularityGeo.dispose();
      singularityMat.dispose();
      fluidSphereGeo.dispose();
      fluidMaterial.dispose();
      membraneGeo.dispose();
      membraneMaterial.dispose();
      fluidVeilGeo.dispose();
      fluidVeilMat.dispose();
      ring1Geo.dispose();
      ring1Mat.dispose();
      ring2Geo.dispose();
      ring2Mat.dispose();
      orbitalNodes.forEach((n) => {
        n.mesh.geometry.dispose();
        (n.mesh.material as THREE.Material).dispose();
      });
      particleGeometry.dispose();
      dropletMaterial.dispose();
      dropletTexture.dispose();
      glowGeo.dispose();
      haloMat.dispose();
      haloTexture.dispose();

      renderer.dispose();
      renderer.forceContextLoss();

      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      onClick={isInteractive ? onOrbClick : undefined}
      className={`relative flex items-center justify-center cursor-pointer select-none touch-none ${className}`}
      style={{
        width: size ? `${size}px` : '100%',
        height: size ? `${size}px` : '100%',
        maxWidth: '100%',
        maxHeight: '100%',
        WebkitTapHighlightColor: 'transparent',
        maskImage: 'radial-gradient(circle at center, black 60%, rgba(0, 0, 0, 0.8) 78%, transparent 94%)',
        WebkitMaskImage: 'radial-gradient(circle at center, black 60%, rgba(0, 0, 0, 0.8) 78%, transparent 94%)',
      }}
      title="Nexus Fluid Holographic Orb - Vue centrale pure sans effet de parallaxe"
    />
  );
};
