// The dumbbell on the home page: a real model, turning slowly, leaning toward
// the pointer, and holding still for visitors who prefer reduced motion.
//
// Model: "Dumbbell" by tadeus, CC BY 4.0
// https://sketchfab.com/3d-models/dumbbell-2835f3bdc79a4e46aaf309cde977861c
// (credited on contact.html). The texture was converted from PNG to JPEG.
//
// three.js and its FBX loader come from jsDelivr through the import map in
// index.html. Nothing is fetched until the stage is close to the viewport,
// and nothing is drawn while it is off screen.
const stage = document.getElementById('stage3d');

if (stage) {
    const io = new IntersectionObserver((entries) => {
        if (!entries[0].isIntersecting) return;
        io.disconnect();
        start().catch((error) => console.error('The 3D model could not be shown:', error));
    }, { rootMargin: '600px 0px' });
    io.observe(stage);
}

async function start() {
    const [THREE, { FBXLoader }, { RoomEnvironment }] = await Promise.all([
        import('three'),
        import('three/addons/loaders/FBXLoader.js'),
        import('three/addons/environments/RoomEnvironment.js')
    ]);

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    stage.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    camera.position.set(0, 1.2, 9);
    camera.lookAt(0, 0, 0);

    // The iron is nearly black, so it is the reflections that give it shape:
    // a soft studio room all round, a key light, and a rim in the accent.
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    const css = () => getComputedStyle(document.documentElement);
    const read = (name, fallback) => new THREE.Color(css().getPropertyValue(name).trim() || fallback);

    const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-4, 6, 5); scene.add(key);
    const rim = new THREE.DirectionalLight(read('--accent', '#b7d83a'), 2.4); rim.position.set(4, -1, -5); scene.add(rim);

    const bell = new THREE.Group();
    bell.rotation.set(0.35, 0, -0.28);
    scene.add(bell);

    const texture = new THREE.TextureLoader().load('models/dumbbell.jpg');
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const iron = new THREE.MeshStandardMaterial({ map: texture, metalness: 0.75, roughness: 0.5 });

    const model = await new FBXLoader().loadAsync('models/dumbbell.fbx');
    model.traverse((part) => { if (part.isMesh) part.material = iron; });

    // Whatever units and direction it was saved in: centre it and lay its long
    // side along x.
    const fit = new THREE.Group();
    fit.add(model);
    let box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    if (size.y >= size.x && size.y >= size.z) fit.rotation.z = Math.PI / 2;
    else if (size.z >= size.x && size.z >= size.y) fit.rotation.y = Math.PI / 2;
    fit.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(fit);
    const holder = new THREE.Group();
    holder.add(fit);
    fit.position.sub(box.getCenter(new THREE.Vector3()));

    // How far its furthest point is from its centre. It turns on that centre,
    // so a sphere of this radius is everywhere it can ever reach; sizing that
    // sphere to the view is what keeps an end from swinging out of frame.
    holder.updateMatrixWorld(true);
    let reach = 0;
    const point = new THREE.Vector3();
    model.traverse((part) => {
        if (!part.isMesh) return;
        const at = part.geometry.attributes.position;
        for (let i = 0; i < at.count; i++) {
            reach = Math.max(reach, point.fromBufferAttribute(at, i).applyMatrix4(part.matrixWorld).length());
        }
    });
    bell.add(holder);

    function resize() {
        const w = stage.clientWidth, h = stage.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        // The largest sphere the camera sees whole, in the narrower direction,
        // with a little air round it.
        const up = THREE.MathUtils.degToRad(camera.fov / 2);
        const across = Math.atan(Math.tan(up) * camera.aspect);
        const room = camera.position.length() * Math.sin(Math.min(up, across));
        holder.scale.setScalar((room * 0.95) / (reach || 1));
        renderer.render(scene, camera);
    }
    new ResizeObserver(resize).observe(stage);

    // The page theme and accent can change under us.
    function recolor() {
        rim.color.copy(read('--accent', '#b7d83a'));
        const dark = css().getPropertyValue('--bg').trim().startsWith('#1');
        renderer.toneMappingExposure = dark ? 1.5 : 1.05;
        renderer.render(scene, camera);
    }
    document.addEventListener('themechange', recolor);
    recolor();
    resize();

    // Pointer lean, eased; idle turn. Only while the stage is on screen.
    let tx = 0, ty = 0, cx = 0, cy = 0, visible = true, running = false, last = performance.now();
    stage.addEventListener('pointermove', (e) => {
        const r = stage.getBoundingClientRect();
        tx = ((e.clientX - r.left) / r.width - 0.5) * 0.9;
        ty = ((e.clientY - r.top) / r.height - 0.5) * 0.6;
        wake();
    });
    stage.addEventListener('pointerleave', () => { tx = 0; ty = 0; wake(); });

    function frame(now) {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        cx += (tx - cx) * 0.08;
        cy += (ty - cy) * 0.08;
        if (!reduced) bell.rotation.y += dt * 0.35;
        bell.rotation.x = 0.35 + cy;
        bell.rotation.z = -0.28 + cx * 0.4;
        renderer.render(scene, camera);
        // With reduced motion it only moves while settling toward the pointer.
        const settling = Math.abs(tx - cx) > 0.001 || Math.abs(ty - cy) > 0.001;
        if (visible && (!reduced || settling)) requestAnimationFrame(frame);
        else running = false;
    }

    function wake() {
        if (running || !visible) return;
        running = true;
        last = performance.now();
        requestAnimationFrame(frame);
    }

    new IntersectionObserver((entries) => {
        visible = entries[0].isIntersecting;
        wake();
    }).observe(stage);
    wake();
}
