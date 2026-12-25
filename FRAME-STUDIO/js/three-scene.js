// Floating glass objects behind the hero. Falls back silently (the mockup stack stays visible).
(() => {
  const canvas = document.getElementById("scene");
  if (!canvas || !window.THREE) return;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true }); } catch { return; }
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const light = innerWidth < 700 || (navigator.hardwareConcurrency || 4) <= 4;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, 0.1, 60), group = new THREE.Group();
  camera.position.z = 11; scene.add(group, new THREE.AmbientLight(0xffffff, 0.45));
  [[0x7c5cff, -5, 4, 5], [0xff796b, 5, -3, 4], [0x5267f5, 0, 5, -2]].forEach(([c, x, y, z]) => { const l = new THREE.PointLight(c, 2.2, 30); l.position.set(x, y, z); scene.add(l); });

  const shapes = [
    [new THREE.IcosahedronGeometry(1.3, 0), 0.6, 2.9, 0], [new THREE.TorusGeometry(1, 0.34, 24, 64), -0.4, -3.0, 1],
    [new THREE.BoxGeometry(1.6, 1.6, 0.3), 7.4, 3.2, -1], [new THREE.OctahedronGeometry(0.9), -6.6, 1.2, -2],
    [new THREE.SphereGeometry(0.7, 32, 32), 7.2, -3.4, 1],
  ].slice(0, light ? 3 : 5);
  const meshes = shapes.map(([geo, x, y, z], i) => {
    const m = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: 0xcfc8ff, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.42, clearcoat: 1, clearcoatRoughness: 0.1 }));
    m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.38 })));
    m.position.set(x, y, z); m.userData = { y, speed: 0.15 + i * 0.05 }; group.add(m); return m;
  });

  let px = 0, py = 0, visible = true;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, light ? 1 : 1.5));
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    group.scale.setScalar(w < 700 ? 0.6 : 1);
  }
  function draw(t) {
    meshes.forEach((m, i) => { m.rotation.x = t * m.userData.speed; m.rotation.y = t * m.userData.speed * 1.3; m.position.y = m.userData.y + Math.sin(t * 0.6 + i) * 0.25; });
    camera.position.x += (px * 1.2 - camera.position.x) * 0.05; camera.position.y += (-py * 0.8 - camera.position.y) * 0.05;
    camera.lookAt(0, 0, 0); renderer.render(scene, camera);
  }
  addEventListener("resize", resize);
  if (!still) addEventListener("pointermove", e => { px = e.clientX / innerWidth - 0.5; py = e.clientY / innerHeight - 0.5; });
  new IntersectionObserver(e => { visible = e[0].isIntersecting; }).observe(canvas);
  resize(); draw(1);
  if (!still) { const t0 = performance.now(); (function loop() { if (visible && !document.hidden) draw((performance.now() - t0) / 1000); requestAnimationFrame(loop); })(); }
})();
