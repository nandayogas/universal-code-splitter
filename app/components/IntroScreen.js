'use client';
import { useEffect, useRef, useState } from 'react';

const SEEN_KEY = 'ucs-intro-seen';
const DURATION_MS = 5500;
const FADE_MS = 700;

// Palet Obsidian Green untuk seluruh adegan (menggantikan biru dan ungu dari desain awal).
const C = {
  bg: 0x080b09,
  forestDeep: 0x183d20,
  forest: 0x2f7a3a,
  forestMid: 0x25602f,
  lime: 0x8bff45,
  text: 0xf2f5f0,
};

// Membangun adegan Three.js. Mengembalikan fungsi pembersih, atau null jika WebGL tidak tersedia.
function startScene(THREE, host) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(C.bg);
  scene.fog = new THREE.FogExp2(C.bg, 0.035);

  const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 1000);
  camera.position.set(0, 0, 13);

  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);

  scene.add(new THREE.AmbientLight(C.forestDeep, 1.2));
  const light = new THREE.PointLight(C.lime, 25, 35);
  light.position.set(2, 4, 5);
  scene.add(light);
  const light2 = new THREE.PointLight(C.forest, 25, 30);
  light2.position.set(-5, -3, -4);
  scene.add(light2);

  const core = new THREE.Group();
  scene.add(core);

  const sphere = new THREE.Mesh(
    new THREE.IcosahedronGeometry(2, 1),
    new THREE.MeshStandardMaterial({ color: C.forestDeep, metalness: 0.9, roughness: 0.2, wireframe: true })
  );
  core.add(sphere);

  const inner = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.3, 2),
    new THREE.MeshStandardMaterial({ color: C.forest, metalness: 0.8, roughness: 0.25, transparent: true, opacity: 0.4 })
  );
  core.add(inner);

  const rings = [];
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.8 + i * 0.4, 0.012, 8, 120),
      new THREE.MeshBasicMaterial({ color: i === 1 ? C.lime : C.forest, transparent: true, opacity: 0.6 })
    );
    ring.rotation.set(i * 0.8, i * 0.5, 0);
    core.add(ring);
    rings.push(ring);
  }

  const count = 1300;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 35;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 22;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 30;
  }
  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const particles = new THREE.Points(
    particleGeo,
    new THREE.PointsMaterial({ color: C.lime, size: 0.035, transparent: true, opacity: 0.45 })
  );
  scene.add(particles);

  const panels = [];
  const panelGroup = new THREE.Group();
  scene.add(panelGroup);
  const panelColors = [C.forestDeep, C.forestMid, C.forest];
  for (let i = 0; i < 12; i++) {
    const group = new THREE.Group();
    const w = 2 + Math.random() * 1.5;
    const h = 1 + Math.random() * 1.2;
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, 0.04),
      new THREE.MeshStandardMaterial({ color: panelColors[i % 3], metalness: 0.6, roughness: 0.3, transparent: true, opacity: 0.65 })
    );
    group.add(panel);
    for (let j = 0; j < 5; j++) {
      const line = new THREE.Mesh(
        new THREE.BoxGeometry(Math.random() * w * 0.65 + 0.2, 0.018, 0.015),
        new THREE.MeshBasicMaterial({ color: j % 2 ? C.lime : C.text })
      );
      line.position.set(-w * 0.25 + Math.random() * 0.2, h * 0.3 - j * 0.13, 0.04);
      group.add(line);
    }
    group.position.set((Math.random() - 0.5) * 17, (Math.random() - 0.5) * 10, -3 - Math.random() * 12);
    group.rotation.set(Math.random() * 0.4, Math.random() * 0.8, (Math.random() - 0.5) * 0.3);
    panelGroup.add(group);
    panels.push({ mesh: group, speed: 0.002 + Math.random() * 0.004, offset: Math.random() * 10 });
  }

  const glow = new THREE.Mesh(
    new THREE.TorusGeometry(3.5, 0.035, 12, 120),
    new THREE.MeshBasicMaterial({ color: C.lime, transparent: true, opacity: 0.5 })
  );
  glow.position.z = -0.5;
  scene.add(glow);

  const clock = new THREE.Clock();
  let raf = 0;
  function animate() {
    raf = requestAnimationFrame(animate);
    const t = clock.getElapsedTime();
    core.rotation.y = t * 0.15;
    core.rotation.x = Math.sin(t * 0.3) * 0.12;
    sphere.rotation.y = -t * 0.2;
    inner.rotation.x = t * 0.22;
    rings.forEach((r, i) => {
      r.rotation.z = t * (0.12 + i * 0.08);
      r.rotation.x = t * (0.08 + i * 0.03);
    });
    particles.rotation.y = t * 0.008;
    particles.rotation.x = Math.sin(t * 0.1) * 0.05;
    panels.forEach((p) => {
      p.mesh.position.y += Math.sin(t + p.offset) * 0.0015;
      p.mesh.rotation.y += p.speed;
    });
    camera.position.z = 13 - Math.min(t * 0.22, 3);
    camera.position.x = Math.sin(t * 0.12) * 0.25;
    camera.lookAt(0, 0, 0);
    glow.rotation.z = -t * 0.12;
    glow.material.opacity = 0.35 + Math.sin(t * 1.5) * 0.12;
    renderer.render(scene, camera);
  }
  animate();

  const onResize = () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  };
  addEventListener('resize', onResize);

  return () => {
    cancelAnimationFrame(raf);
    removeEventListener('resize', onResize);
    scene.traverse((o) => {
      o.geometry?.dispose?.();
      o.material?.dispose?.();
    });
    renderer.dispose();
    renderer.domElement.remove();
  };
}

// Intro pembuka. Muncul sekali per browser, bisa dilewati, dan dimatikan jika pengguna minta gerakan dikurangi.
export default function IntroScreen() {
  const [phase, setPhase] = useState('idle'); // idle | playing | fading | done
  const hostRef = useRef(null);
  const running = phase === 'playing' || phase === 'fading';

  useEffect(() => {
    let seen = false;
    try {
      seen = localStorage.getItem(SEEN_KEY) === '1';
    } catch {
      /* abaikan: intro tetap bisa tampil */
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!seen && !reduced) setPhase('playing');
  }, []);

  function finish() {
    setPhase((p) => (p === 'playing' ? 'fading' : p));
  }

  // Adegan 3D hanya berjalan saat intro aktif. Three.js dimuat terpisah agar halaman utama tetap ringan.
  useEffect(() => {
    if (!running) return undefined;
    let cancelled = false;
    let cleanup = null;
    const host = hostRef.current;
    import('three')
      .then((THREE) => {
        if (cancelled || !host) return;
        cleanup = startScene(THREE, host);
        if (!cleanup) finish();
      })
      .catch(() => finish());
    return () => {
      cancelled = true;
      if (cleanup) cleanup();
    };
  }, [running]);

  useEffect(() => {
    if (phase !== 'playing') return undefined;
    const t = setTimeout(finish, DURATION_MS);
    return () => clearTimeout(t);
  }, [phase]);

  useEffect(() => {
    if (!running) return undefined;
    function onKey(e) {
      if (e.key === 'Escape') finish();
    }
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [running]);

  useEffect(() => {
    if (phase !== 'fading') return undefined;
    try {
      localStorage.setItem(SEEN_KEY, '1');
    } catch {
      /* abaikan */
    }
    const t = setTimeout(() => setPhase('done'), FADE_MS);
    return () => clearTimeout(t);
  }, [phase]);

  if (!running) return null;

  return (
    <div className={'intro' + (phase === 'fading' ? ' out' : '')} role="dialog" aria-label="Pengenalan aplikasi">
      <div className="intro-canvas" ref={hostRef} />
      <div className="intro-overlay">
        <div className="intro-tag">NEXT GENERATION DEVELOPER TOOLS</div>
        <h1 className="intro-title">UNIVERSAL CODE SPLITTER</h1>
        <div className="intro-sub">UNIVERSAL DEVELOPMENT STUDIO</div>
        <div className="intro-line" />
      </div>
      <div className="intro-corner">SYSTEM INITIALIZING // 001</div>
      <button className="intro-skip" onClick={finish}>Lewati</button>
    </div>
  );
}
