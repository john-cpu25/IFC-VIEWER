/**
 * viewer.js — Three.js 3D Viewer Setup
 * Manages scene, camera, renderer, controls, lighting, and grid.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';

export class Viewer {
  constructor(canvas) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.modelGroup = new THREE.Group();
    this.modelGroup.name = 'model';
    this.scene.add(this.modelGroup);

    this.edgesGroup = new THREE.Group();
    this.edgesGroup.name = 'edges';
    this.scene.add(this.edgesGroup);

    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    this.selectedMesh = null;
    this.highlightedMesh = null;
    this.meshToExpressID = new Map();
    this.expressIDToMesh = new Map();
    this.hiddenExpressIDs = new Set();
    this.showEdges = true;
    this.wireframe = false;
    this.isOrtho = false;

    // Section planes
    this.sectionActive = false;
    this.clippingPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
    this.sectionHelper = null;
    this.transformControl = null;

    // Materials
    this.highlightMaterial = new THREE.MeshStandardMaterial({
      color: 0x58a6ff,
      emissive: 0x58a6ff,
      emissiveIntensity: 0.3,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    this.selectMaterial = new THREE.MeshStandardMaterial({
      color: 0x3fb8af,
      emissive: 0x3fb8af,
      emissiveIntensity: 0.4,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });

    this._originalMaterials = new Map();
    this._fpsFrames = 0;
    this._fpsTime = performance.now();
    this.fps = 60;
    this.onSelect = null; // callback(expressID) or null

    this._init();
  }

  _init() {
    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x0d1117, 1);
    this.renderer.shadowMap.enabled = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    this.renderer.localClippingEnabled = true;

    // Camera
    const aspect = this.canvas.clientWidth / this.canvas.clientHeight;
    this.perspCamera = new THREE.PerspectiveCamera(45, aspect, 0.1, 10000);
    this.perspCamera.position.set(30, 20, 30);

    this.orthoCamera = new THREE.OrthographicCamera(-50, 50, 50, -50, 0.1, 10000);
    this.orthoCamera.position.copy(this.perspCamera.position);

    this.camera = this.perspCamera;

    // Controls
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = true;
    this.controls.maxPolarAngle = Math.PI;
    this.controls.minDistance = 1;
    this.controls.maxDistance = 5000;

    // Lights
    this._setupLights();

    // Grid + axes
    this._setupGrid();

    // Section plane
    this._setupSection();

    // Events
    this._setupEvents();

    // Start render loop
    this._animate();
  }

  _setupLights() {
    const ambient = new THREE.AmbientLight(0xffffff, 0.6);
    this.scene.add(ambient);

    const hemi = new THREE.HemisphereLight(0xb1e1ff, 0x886633, 0.5);
    this.scene.add(hemi);

    const dir1 = new THREE.DirectionalLight(0xffffff, 1.0);
    dir1.position.set(50, 80, 50);
    this.scene.add(dir1);

    const dir2 = new THREE.DirectionalLight(0xffffff, 0.4);
    dir2.position.set(-30, 40, -30);
    this.scene.add(dir2);
  }

  _setupGrid() {
    const grid = new THREE.GridHelper(200, 40, 0x30363d, 0x21262d);
    grid.material.transparent = true;
    grid.material.opacity = 0.5;
    this.scene.add(grid);
    this.grid = grid;
  }

  _setupSection() {
    // Helper mesh to drag the plane
    const planeGeom = new THREE.PlaneGeometry(1, 1);
    const planeMat = new THREE.MeshBasicMaterial({
      color: 0x58a6ff,
      transparent: true,
      opacity: 0.15,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.sectionHelper = new THREE.Mesh(planeGeom, planeMat);
    this.sectionHelper.rotation.x = Math.PI / 2;
    this.sectionHelper.visible = false;
    this.scene.add(this.sectionHelper);

    // TransformControls
    this.transformControl = new TransformControls(this.camera, this.renderer.domElement);
    this.transformControl.attach(this.sectionHelper);
    this.transformControl.showX = false;
    this.transformControl.showZ = false;
    this.transformControl.visible = false;
    this.transformControl.enabled = false;
    this.scene.add(this.transformControl);

    this.transformControl.addEventListener('change', () => {
      this.clippingPlane.constant = this.sectionHelper.position.y;
    });

    this.transformControl.addEventListener('dragging-changed', (event) => {
      this.controls.enabled = !event.value;
    });
  }

  _setupEvents() {
    window.addEventListener('resize', () => this._resize());
    this._resize();

    // Mouse picking
    this.canvas.addEventListener('click', (e) => this._onClick(e));
    this.canvas.addEventListener('mousemove', (e) => this._onMouseMove(e));
  }

  _resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const w = parent.clientWidth;
    const h = parent.clientHeight;

    this.renderer.setSize(w, h);

    this.perspCamera.aspect = w / h;
    this.perspCamera.updateProjectionMatrix();

    const frustumSize = 50;
    const aspect = w / h;
    this.orthoCamera.left = -frustumSize * aspect;
    this.orthoCamera.right = frustumSize * aspect;
    this.orthoCamera.top = frustumSize;
    this.orthoCamera.bottom = -frustumSize;
    this.orthoCamera.updateProjectionMatrix();
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    // FPS counter
    this._fpsFrames++;
    const now = performance.now();
    if (now - this._fpsTime >= 1000) {
      this.fps = Math.round(this._fpsFrames * 1000 / (now - this._fpsTime));
      this._fpsFrames = 0;
      this._fpsTime = now;
      const el = document.getElementById('hud-fps-value');
      if (el) el.textContent = this.fps;
    }
  }

  _getIntersections(event) {
    const rect = this.canvas.getBoundingClientRect();
    this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.mouse, this.camera);
    return this.raycaster.intersectObjects(this.modelGroup.children, true);
  }

  _onClick(event) {
    const intersections = this._getIntersections(event);
    // Restore previous selection
    if (this.selectedMesh && this._originalMaterials.has(this.selectedMesh.uuid)) {
      this.selectedMesh.material = this._originalMaterials.get(this.selectedMesh.uuid);
    }

    if (intersections.length > 0) {
      const mesh = intersections[0].object;
      this.selectedMesh = mesh;
      this._originalMaterials.set(mesh.uuid, mesh.material);
      mesh.material = this.selectMaterial;

      const expressID = this.meshToExpressID.get(mesh.uuid);
      if (this.onSelect) this.onSelect(expressID, mesh);
    } else {
      this.selectedMesh = null;
      if (this.onSelect) this.onSelect(null, null);
    }
  }

  _onMouseMove(event) {
    const intersections = this._getIntersections(event);
    // Restore previous highlight
    if (this.highlightedMesh && this.highlightedMesh !== this.selectedMesh) {
      if (this._originalMaterials.has(this.highlightedMesh.uuid)) {
        this.highlightedMesh.material = this._originalMaterials.get(this.highlightedMesh.uuid);
      }
    }

    if (intersections.length > 0) {
      const mesh = intersections[0].object;
      if (mesh !== this.selectedMesh) {
        this.highlightedMesh = mesh;
        if (!this._originalMaterials.has(mesh.uuid)) {
          this._originalMaterials.set(mesh.uuid, mesh.material);
        }
        mesh.material = this.highlightMaterial;
        this.canvas.style.cursor = 'pointer';
      }
    } else {
      this.highlightedMesh = null;
      this.canvas.style.cursor = 'default';
    }
  }

  /**
   * Add a mesh to the scene, associating it with an expressID
   */
  addMesh(geometry, material, expressID, matrix) {
    if (this.sectionActive) {
      const planes = [this.clippingPlane];
      if (Array.isArray(material)) {
        material.forEach(m => m.clippingPlanes = planes);
      } else {
        material.clippingPlanes = planes;
      }
    }

    const mesh = new THREE.Mesh(geometry, material);
    if (matrix) {
      mesh.applyMatrix4(matrix);
    }
    mesh.frustumCulled = true;
    this.modelGroup.add(mesh);

    if (expressID !== undefined) {
      this.meshToExpressID.set(mesh.uuid, expressID);
      if (!this.expressIDToMesh.has(expressID)) {
        this.expressIDToMesh.set(expressID, []);
      }
      this.expressIDToMesh.get(expressID).push(mesh);
    }

    // Edges
    if (this.showEdges) {
      const edgesGeo = new THREE.EdgesGeometry(geometry, 30);
      const edgesMat = new THREE.LineBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.15,
      });
      if (this.sectionActive) edgesMat.clippingPlanes = [this.clippingPlane];
      const lines = new THREE.LineSegments(edgesGeo, edgesMat);
      if (matrix) lines.applyMatrix4(matrix);
      this.edgesGroup.add(lines);
    }

    return mesh;
  }

  /**
   * Fit camera to the model bounding box
   */
  fitToModel() {
    const box = new THREE.Box3().setFromObject(this.modelGroup);
    if (box.isEmpty()) return;

    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);
    const distance = maxDim * 1.8;

    this.controls.target.copy(center);
    this.camera.position.set(
      center.x + distance * 0.6,
      center.y + distance * 0.5,
      center.z + distance * 0.6
    );
    this.camera.lookAt(center);
    this.controls.update();

    // Adjust grid
    this.grid.position.y = box.min.y;
    const gridScale = Math.max(maxDim * 2, 200);
    this.grid.scale.set(gridScale / 200, 1, gridScale / 200);

    // Update camera near/far
    this.perspCamera.near = maxDim * 0.001;
    this.perspCamera.far = maxDim * 100;
    this.perspCamera.updateProjectionMatrix();
  }

  /**
   * Clear all model meshes
   */
  clearModel() {
    while (this.modelGroup.children.length > 0) {
      const child = this.modelGroup.children[0];
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
        else child.material.dispose();
      }
      this.modelGroup.remove(child);
    }
    while (this.edgesGroup.children.length > 0) {
      const child = this.edgesGroup.children[0];
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
      this.edgesGroup.remove(child);
    }
    this.meshToExpressID.clear();
    this.expressIDToMesh.clear();
    this._originalMaterials.clear();
    this.selectedMesh = null;
    this.highlightedMesh = null;
  }

  /**
   * Toggle ortho/perspective camera
   */
  toggleProjection() {
    this.isOrtho = !this.isOrtho;
    if (this.isOrtho) {
      this.orthoCamera.position.copy(this.perspCamera.position);
      this.orthoCamera.rotation.copy(this.perspCamera.rotation);
      this.camera = this.orthoCamera;
    } else {
      this.perspCamera.position.copy(this.orthoCamera.position);
      this.perspCamera.rotation.copy(this.orthoCamera.rotation);
      this.camera = this.perspCamera;
    }
    this.controls.object = this.camera;
    this.controls.update();
    if (this.transformControl) {
      this.transformControl.camera = this.camera;
    }
    return this.isOrtho;
  }

  /**
   * Toggle wireframe mode
   */
  toggleWireframe() {
    this.wireframe = !this.wireframe;
    this.modelGroup.traverse((child) => {
      if (child.isMesh && child.material) {
        child.material.wireframe = this.wireframe;
      }
    });
    return this.wireframe;
  }

  /**
   * Toggle edge visibility
   */
  toggleEdges() {
    this.showEdges = !this.showEdges;
    this.edgesGroup.visible = this.showEdges;
    return this.showEdges;
  }

  /**
   * Toggle section plane
   */
  toggleSection() {
    this.sectionActive = !this.sectionActive;
    this.sectionHelper.visible = this.sectionActive;
    this.transformControl.visible = this.sectionActive;
    this.transformControl.enabled = this.sectionActive;

    if (this.sectionActive) {
      // Set the helper to the top of the bounding box
      const box = new THREE.Box3().setFromObject(this.modelGroup);
      if (!box.isEmpty()) {
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        this.sectionHelper.position.copy(center);
        this.sectionHelper.position.y += size.y / 2; // Start at the top
        this.clippingPlane.constant = this.sectionHelper.position.y;
        
        // Scale helper to fit model
        const maxDim = Math.max(size.x, size.z);
        this.sectionHelper.scale.set(maxDim * 1.5, maxDim * 1.5, 1);
      }
    }

    const planes = this.sectionActive ? [this.clippingPlane] : null;

    this.modelGroup.traverse((child) => {
      if (child.isMesh && child.material) {
        if (Array.isArray(child.material)) {
          child.material.forEach(m => m.clippingPlanes = planes);
        } else {
          child.material.clippingPlanes = planes;
        }
      }
    });

    this.edgesGroup.traverse((child) => {
      if (child.isLineSegments && child.material) {
        child.material.clippingPlanes = planes;
      }
    });

    this.highlightMaterial.clippingPlanes = planes;
    this.selectMaterial.clippingPlanes = planes;

    return this.sectionActive;
  }

  /**
   * Select a mesh by expressID (from the tree)
   */
  selectByExpressID(expressID) {
    // Restore previous selection
    if (this.selectedMesh && this._originalMaterials.has(this.selectedMesh.uuid)) {
      this.selectedMesh.material = this._originalMaterials.get(this.selectedMesh.uuid);
    }

    const meshes = this.expressIDToMesh.get(expressID);
    if (meshes && meshes.length > 0) {
      const mesh = meshes[0];
      this.selectedMesh = mesh;
      if (!this._originalMaterials.has(mesh.uuid)) {
        this._originalMaterials.set(mesh.uuid, mesh.material);
      }
      mesh.material = this.selectMaterial;

      // Focus camera on the selected mesh
      const box = new THREE.Box3().setFromObject(mesh);
      const center = box.getCenter(new THREE.Vector3());
      this.controls.target.copy(center);
      this.controls.update();
    }
  }

  /**
   * Toggle visibility of meshes by expressID
   */
  setVisibility(expressID, visible) {
    const meshes = this.expressIDToMesh.get(expressID);
    if (meshes) {
      meshes.forEach(m => { m.visible = visible; });
    }
    if (visible) {
      this.hiddenExpressIDs.delete(expressID);
    } else {
      this.hiddenExpressIDs.add(expressID);
    }
  }

  /**
   * Set visibility for a whole category of expressIDs
   */
  setCategoryVisibility(expressIDs, visible) {
    expressIDs.forEach(id => this.setVisibility(id, visible));
  }

  /**
   * Get triangle count from the model
   */
  getTriangleCount() {
    let count = 0;
    this.modelGroup.traverse((child) => {
      if (child.isMesh && child.geometry) {
        const idx = child.geometry.index;
        if (idx) count += idx.count / 3;
        else {
          const pos = child.geometry.getAttribute('position');
          if (pos) count += pos.count / 3;
        }
      }
    });
    return Math.round(count);
  }
}
