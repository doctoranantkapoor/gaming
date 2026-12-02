import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { Avatar } from '../game/avatar';
import { CharacterView } from '../three/world';

/** A small spinning 3D stage showing your avatar exactly as it looks in games. Drag to turn it. */
export default function AvatarPreview3D({ avatar, name, size = 220 }: { avatar: Avatar; name: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const spin = useRef({ yaw: 0.5, drag: null as number | null, auto: true });
  useEffect(() => {
    const canvas = ref.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.setSize(size, size * 1.15, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(32, 1 / 1.15, 0.1, 50);
    cam.position.set(0, 1.35, 4.6);
    cam.lookAt(0, 0.95, 0);
    scene.add(new THREE.HemisphereLight('#ffffff', '#3a2f6b', 1.3));
    const key = new THREE.DirectionalLight('#ffffff', 2.4);
    key.position.set(2, 4, 3);
    key.castShadow = true;
    scene.add(key);
    const rim = new THREE.DirectionalLight('#7c5cff', 2);
    rim.position.set(-3, 2, -3);
    scene.add(rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.1, 40), new THREE.MeshStandardMaterial({ color: '#2a2460', roughness: 0.6 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.08, 1.16, 48), new THREE.MeshBasicMaterial({ color: '#22e3c4' }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    scene.add(ring);
    const ch = new CharacterView(avatar, name || 'You', true);
    scene.add(ch.group);
    let raf = 0;
    let last = performance.now();
    let t = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      if (spin.current.auto) spin.current.yaw += dt * 0.6;
      ch.update({ x: 0, y: 0, z: 0, yaw: spin.current.yaw, speed: 0, onGround: true, attacking: Math.sin(t * 1.3) > 0.97, stunned: false }, dt, t);
      renderer.render(scene, cam);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ch.dispose();
      renderer.dispose();
    };
  }, [avatar, name, size]);
  return (
    <canvas
      ref={ref}
      className="avatar-3d"
      style={{ width: size, height: size * 1.15 }}
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        spin.current.drag = e.clientX;
        spin.current.auto = false;
      }}
      onPointerMove={(e) => {
        if (spin.current.drag === null) return;
        spin.current.yaw += (e.clientX - spin.current.drag) * 0.02;
        spin.current.drag = e.clientX;
      }}
      onPointerUp={() => {
        spin.current.drag = null;
      }}
      aria-label="Your avatar in 3D — drag to turn"
    />
  );
}
