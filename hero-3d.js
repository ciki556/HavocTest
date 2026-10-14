// The fitness models turn slowly, lean toward the pointer, and hold still for
// visitors who prefer reduced motion.
//
// Model: "Dumbbell" by tadeus, CC BY 4.0
// https://sketchfab.com/3d-models/dumbbell-2835f3bdc79a4e46aaf309cde977861c
// (credited on contact.html). The texture was converted from PNG to JPEG.
//
// three.js and its FBX loader come from jsDelivr through the import map in
// index.html. Nothing is fetched until the stage is close to the viewport,
// and nothing is drawn while it is off screen.
//
// Load on demand near the viewport so phones only fetch the scene when it can
// be seen.
const compact = window.matchMedia('(max-width: 1080px)').matches;
const stage = document.getElementById('stage3d');
let stageVisible = false;
let modelStarting = false;

if (stage) {
    stage.addEventListener('modelready', startSelectedModel);
    if (compact) {
        const checkPosition = () => {
            const bounds = stage.getBoundingClientRect();
            if (bounds.top > window.innerHeight + 600 || bounds.bottom < -600) return;
            stageVisible = true;
            window.removeEventListener('scroll', checkPosition);
            window.removeEventListener('resize', checkPosition);
            startSelectedModel();
        };
        window.addEventListener('scroll', checkPosition, { passive: true });
        window.addEventListener('resize', checkPosition, { passive: true });
        checkPosition();
    } else if (typeof window.IntersectionObserver === 'function') {
        const io = new IntersectionObserver((entries) => {
            if (!entries[0].isIntersecting) return;
            io.disconnect();
            stageVisible = true;
            startSelectedModel();
        }, { rootMargin: '600px 0px' });
        io.observe(stage);
    } else {
        stageVisible = true;
        startSelectedModel();
    }
}

function startSelectedModel() {
    // On phones the signed-out home page shows the deck and this stage is
    // display:none: nothing to draw, so the model is never downloaded.
    if (!stage || !stage.offsetParent) return;
    if (!stage || !stageVisible || modelStarting || stage.dataset.model === 'pending') return;
    modelStarting = true;
    const run = () => {
        // Not while the app is in the background; start when it comes back.
        if (document.hidden) { document.addEventListener('visibilitychange', run, { once: true }); return; }
        start(stage.dataset.model || 'dumbbell').catch((error) => console.error('The 3D model could not be shown:', error));
    };
    if (!compact) { run(); return; }
    // On phones Home is the tab people pass through most. Building the scene
    // takes a few long tasks, so it waits until the page has settled: a quick
    // visit never builds it, and a tap on another tab never waits for it.
    // (iOS has no requestIdleCallback, hence the timer.)
    const later = () => setTimeout(run, 1500);
    if (document.readyState === 'complete') later(); else window.addEventListener('load', later, { once: true });
}

async function start(modelName) {
    const [THREE, { FBXLoader }, environment] = await Promise.all([
        import('three'),
        import('three/addons/loaders/FBXLoader.js'),
        compact ? Promise.resolve(null) : import('three/addons/environments/RoomEnvironment.js')
    ]);
    const assetUrl = (path) => new URL(path, import.meta.url).href;
    const modelConfig = modelName === 'beach-chair'
        ? {
            file: assetUrl('models/source/beach%20chair.fbx?v=1'),
            texturePath: assetUrl('models/textures/'),
            textureFiles: {
                'roblox wood texture.png': assetUrl('models/textures/roblox_wood_texture.png?v=1'),
                'towel texture.jpg': assetUrl('models/textures/towel_texture.jpg?v=1')
            },
            orientLongAxis: false,
            baseRotation: { x: 0.08, y: 1.8, z: 0 },
            rotationSpeed: 0.35
        }
        : {
            file: assetUrl('models/dumbbell.fbx?v=1'),
            texture: assetUrl('models/dumbbell.jpg?v=1'),
            orientLongAxis: true,
            baseRotation: { x: 0.35, y: 0, z: -0.28 },
            rotationSpeed: 0.35
        };

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
    const renderer = new THREE.WebGLRenderer({
        antialias: !compact && window.devicePixelRatio <= 1,
        alpha: true,
        powerPreference: 'low-power'
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, compact ? 1.25 : 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    stage.appendChild(renderer.domElement);
    renderer.domElement.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        stage.classList.remove('is-webgl-ready');
        console.error('The 3D model graphics context was lost.');
    });

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    camera.position.set(0, 1.2, 9);
    camera.lookAt(0, 0, 0);

    // The iron is nearly black, so it is the reflections that give it shape:
    // a soft studio room all round, a key light, and a rim in the accent.
    if (environment) {
        const pmrem = new THREE.PMREMGenerator(renderer);
        scene.environment = pmrem.fromScene(new environment.RoomEnvironment(), 0.04).texture;
        pmrem.dispose();
    }

    const css = () => getComputedStyle(document.documentElement);
    const read = (name, fallback) => new THREE.Color(css().getPropertyValue(name).trim() || fallback);

    const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-4, 6, 5); scene.add(key);
    const rim = new THREE.DirectionalLight(read('--accent', '#b7d83a'), 2.4); rim.position.set(4, -1, -5); scene.add(rim);

    const bell = new THREE.Group();
    bell.rotation.set(modelConfig.baseRotation.x, modelConfig.baseRotation.y, modelConfig.baseRotation.z);
    scene.add(bell);

    let model;
    if (modelConfig.texture) {
        const texture = new THREE.TextureLoader().load(modelConfig.texture);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
        const iron = new THREE.MeshStandardMaterial({
            map: texture,
            metalness: compact ? 0.2 : 0.75,
            roughness: compact ? 0.7 : 0.5
        });

        model = await new FBXLoader().loadAsync(modelConfig.file);
        model.traverse((part) => { if (part.isMesh) part.material = iron; });
    } else {
        const manager = new THREE.LoadingManager();
        manager.setURLModifier((url) => {
            const filename = decodeURIComponent(url.replace(/\\/g, '/').split('/').pop() || '').toLowerCase();
            return modelConfig.textureFiles[filename] || url;
        });
        const loader = new FBXLoader(manager);
        loader.setResourcePath(modelConfig.texturePath);
        model = await loader.loadAsync(modelConfig.file);
        model.traverse((part) => {
            if (!part.isMesh) return;
            const original = Array.isArray(part.material) ? part.material : [part.material];
            const uv = part.geometry.attributes.uv;
            if (uv && !uv.array.every(Number.isFinite)) {
                const position = part.geometry.attributes.position;
                const min = [Infinity, Infinity, Infinity];
                const max = [-Infinity, -Infinity, -Infinity];
                for (let i = 0; i < position.count; i++) {
                    const point = [position.getX(i), position.getY(i), position.getZ(i)];
                    for (let axis = 0; axis < 3; axis++) {
                        min[axis] = Math.min(min[axis], point[axis]);
                        max[axis] = Math.max(max[axis], point[axis]);
                    }
                }
                const ranges = max.map((value, axis) => value - min[axis]);
                const axes = [0, 1, 2].sort((a, b) => ranges[b] - ranges[a]).slice(0, 2);
                const uvValues = new Float32Array(position.count * 2);
                for (let i = 0; i < position.count; i++) {
                    const point = [position.getX(i), position.getY(i), position.getZ(i)];
                    uvValues[i * 2] = (point[axes[0]] - min[axes[0]]) / (ranges[axes[0]] || 1);
                    uvValues[i * 2 + 1] = (point[axes[1]] - min[axes[1]]) / (ranges[axes[1]] || 1);
                }
                part.geometry.setAttribute('uv', new THREE.BufferAttribute(uvValues, 2));
            }
            const materials = original.map((material) => new THREE.MeshBasicMaterial({
                map: material.map,
                color: material.map ? 0xffffff : material.color,
                side: THREE.DoubleSide
            }));
            part.material = Array.isArray(part.material) ? materials : materials[0];
        });
    }

    // Whatever units and direction it was saved in: centre it and lay its long
    // side along x for the dumbbell; preserve the chair's upright orientation.
    const fit = new THREE.Group();
    fit.add(model);
    let box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    if (modelConfig.orientLongAxis) {
        if (size.y >= size.x && size.y >= size.z) fit.rotation.z = Math.PI / 2;
        else if (size.z >= size.x && size.z >= size.y) fit.rotation.y = Math.PI / 2;
    }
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
        stage.classList.add('is-webgl-ready');
    }
    if (typeof window.ResizeObserver === 'function') new ResizeObserver(resize).observe(stage);
    else window.addEventListener('resize', resize, { passive: true });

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
        if (!reduced) bell.rotation.y += dt * modelConfig.rotationSpeed;
        bell.rotation.x = modelConfig.baseRotation.x + cy;
        bell.rotation.z = modelConfig.baseRotation.z + cx * 0.4;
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

    if (typeof window.IntersectionObserver === 'function') {
        new IntersectionObserver((entries) => {
            visible = entries[0].isIntersecting;
            wake();
        }).observe(stage);
    }
    wake();
}
