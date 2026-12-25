// Interactive abstract object for the Studio Ledger hero. Lightweight on phones, still when motion is reduced.
(() => {
  const canvas = document.getElementById("obj");
  if (!canvas || !window.THREE) return;
  let r; try { r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true }); } catch { return; }
  const small = innerWidth < 700, still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(40, 1, 0.1, 50); cam.position.z = 6;
  const mesh = new THREE.Mesh(new THREE.TorusKnotGeometry(1.1, 0.38, small ? 80 : 180, small ? 12 : 28), new THREE.MeshStandardMaterial({ color: 0x8b5cff, metalness: 0.7, roughness: 0.25 }));
  scene.add(mesh, new THREE.AmbientLight(0xffffff, 0.5));
  const l1 = new THREE.PointLight(0xffffff, 2, 30); l1.position.set(3, 3, 5); const l2 = new THREE.PointLight(0x8b5cff, 3, 30); l2.position.set(-4, -2, 3); scene.add(l1, l2);
  let px = 0, py = 0, vis = true;
  const size = () => { r.setPixelRatio(Math.min(devicePixelRatio, small ? 1 : 1.5)); r.setSize(canvas.clientWidth, canvas.clientHeight, false); cam.aspect = canvas.clientWidth / canvas.clientHeight; cam.updateProjectionMatrix(); };
  const draw = t => { mesh.rotation.x = t * 0.25 + py; mesh.rotation.y = t * 0.35 + px; r.render(scene, cam); };
  addEventListener("resize", size); size(); draw(0.8);
  if (still) return;
  addEventListener("pointermove", e => { px = (e.clientX / innerWidth - 0.5) * 1.5; py = (e.clientY / innerHeight - 0.5) * 1.5; });
  new IntersectionObserver(e => vis = e[0].isIntersecting).observe(canvas);
  const t0 = performance.now(); (function loop() { if (vis && !document.hidden) draw((performance.now() - t0) / 1000); requestAnimationFrame(loop); })();
})();
