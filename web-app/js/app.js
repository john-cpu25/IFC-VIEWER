/**
 * app.js — Main Application Entry Point
 * Orchestrates the IFC Viewer: viewer, loader, tree, properties, and UI events.
 */
import { Viewer } from './viewer.js';
import { IFCLoader } from './ifc-loader.js';
import { ElementTree } from './element-tree.js';
import { PropertyPanel } from './property-panel.js';

// ============================================================
// Initialize Modules
// ============================================================
const canvas = document.getElementById('three-canvas');
const viewer = new Viewer(canvas);
const loader = new IFCLoader();
const tree = new ElementTree('element-tree');
const propPanel = new PropertyPanel('property-panel');

// DOM elements
const fileInput = document.getElementById('file-input');
const btnUpload = document.getElementById('btn-upload');
const btnWelcomeUpload = document.getElementById('btn-welcome-upload');
const btnFit = document.getElementById('btn-fit');
const btnOrtho = document.getElementById('btn-ortho');
const btnWireframe = document.getElementById('btn-wireframe');
const btnEdges = document.getElementById('btn-edges');
const btnSection = document.getElementById('btn-section');
const btnExport = document.getElementById('btn-export');
const btnExpandAll = document.getElementById('btn-expand-all');
const btnCollapseAll = document.getElementById('btn-collapse-all');
const searchInput = document.getElementById('search-elements');

const welcomeScreen = document.getElementById('welcome-screen');
const loadingOverlay = document.getElementById('loading-overlay');
const loadingText = document.getElementById('loading-text');
const progressFill = document.getElementById('progress-fill');
const dropZone = document.getElementById('drop-zone');
const viewportHud = document.getElementById('viewport-hud');
const modelInfo = document.getElementById('model-info');
const modelNameEl = document.getElementById('model-name');
const modelSizeEl = document.getElementById('model-size');
const statusText = document.getElementById('status-text');

let currentElements = null;
let currentCategories = null;

// ============================================================
// File Upload
// ============================================================
function triggerUpload() {
  fileInput.click();
}

btnUpload.addEventListener('click', triggerUpload);
btnWelcomeUpload?.addEventListener('click', triggerUpload);

fileInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (file) loadFile(file);
});

// ============================================================
// Drag & Drop
// ============================================================
let dragCounter = 0;

document.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragCounter++;
  dropZone.classList.remove('hidden');
});

document.addEventListener('dragleave', (e) => {
  e.preventDefault();
  dragCounter--;
  if (dragCounter <= 0) {
    dragCounter = 0;
    dropZone.classList.add('hidden');
  }
});

document.addEventListener('dragover', (e) => {
  e.preventDefault();
});

document.addEventListener('drop', (e) => {
  e.preventDefault();
  dragCounter = 0;
  dropZone.classList.add('hidden');

  const file = e.dataTransfer.files[0];
  if (file && file.name.toLowerCase().endsWith('.ifc')) {
    loadFile(file);
  } else {
    setStatus('⚠️ Please drop an .ifc file');
  }
});

// ============================================================
// Load IFC File
// ============================================================
async function loadFile(file) {
  // Show loading
  welcomeScreen.classList.add('hidden');
  loadingOverlay.classList.remove('hidden');
  progressFill.style.width = '0%';

  // Clear previous model
  viewer.clearModel();
  loader.dispose();
  propPanel.clear();

  setStatus(`Loading ${file.name}...`);

  try {
    // Read file
    setProgress(10, 'Reading file...');
    const buffer = await file.arrayBuffer();

    setProgress(20, 'Initializing IFC engine...');

    // Load IFC
    const result = await loader.load(buffer, viewer, (msg) => {
      const currentWidth = parseFloat(progressFill.style.width) || 20;
      setProgress(Math.min(currentWidth + 10, 80), msg);
    });

    setProgress(85, 'Building element tree...');

    currentElements = result.elements;
    currentCategories = result.categories;

    // Build tree
    tree.render(result.categories, result.elements, (type) => loader.getIcon(type));

    setProgress(95, 'Fitting camera...');

    // Fit camera
    viewer.fitToModel();

    // Update HUD
    const triCount = viewer.getTriangleCount();
    document.getElementById('hud-tri-count').textContent = formatNumber(triCount);
    document.getElementById('hud-elem-count').textContent = formatNumber(result.elements.size);
    viewportHud.classList.remove('hidden');

    // Update model info
    modelNameEl.textContent = file.name;
    modelSizeEl.textContent = formatFileSize(file.size);
    modelInfo.classList.remove('hidden');

    // Enable export
    btnExport.disabled = false;

    setProgress(100, 'Done!');
    setStatus(`✅ Loaded ${file.name} — ${result.elements.size} elements`);

    // Hide loading after a brief delay
    setTimeout(() => {
      loadingOverlay.classList.add('hidden');
    }, 400);

  } catch (error) {
    console.error('Failed to load IFC file:', error);
    loadingOverlay.classList.add('hidden');
    welcomeScreen.classList.remove('hidden');
    setStatus(`❌ Error loading file: ${error.message || error}`);
    alert(`Failed to load IFC file:\n${error.stack || error.message || JSON.stringify(error)}\n\nPlease make sure the file is a valid IFC file.`);
  }
}

// ============================================================
// Selection — Viewport → Tree & Properties
// ============================================================
viewer.onSelect = (expressID, mesh) => {
  if (expressID !== null && expressID !== undefined) {
    tree.highlightElement(expressID);
    const element = loader.elements.get(expressID);
    if (element) {
      const psets = loader.getPropertySets(expressID);
      propPanel.show(element, psets);
      setStatus(`Selected: ${element.name} (#${expressID})`);
    }
  } else {
    tree.highlightElement(null);
    propPanel.clear();
    setStatus('Ready');
  }
};

// ============================================================
// Selection — Tree → Viewport & Properties
// ============================================================
tree.onSelectElement = (expressID) => {
  viewer.selectByExpressID(expressID);
  const element = loader.elements.get(expressID);
  if (element) {
    const psets = loader.getPropertySets(expressID);
    propPanel.show(element, psets);
    setStatus(`Selected: ${element.name} (#${expressID})`);
  }
};

// ============================================================
// Visibility — Category toggle
// ============================================================
tree.onToggleCategory = (typeName, visible, expressIDs) => {
  viewer.setCategoryVisibility(expressIDs, visible);
  setStatus(`${visible ? '👁️ Showing' : '🚫 Hiding'} ${typeName.replace('IFC', '')}`);
};

// ============================================================
// Toolbar Buttons
// ============================================================
btnFit.addEventListener('click', () => {
  viewer.fitToModel();
  setStatus('📐 Camera fit to model');
});

btnOrtho.addEventListener('click', () => {
  const isOrtho = viewer.toggleProjection();
  btnOrtho.classList.toggle('active', isOrtho);
  setStatus(isOrtho ? '📐 Orthographic projection' : '🔭 Perspective projection');
});

btnWireframe.addEventListener('click', () => {
  const isWire = viewer.toggleWireframe();
  btnWireframe.classList.toggle('active', isWire);
  setStatus(isWire ? '🔲 Wireframe ON' : '🔲 Wireframe OFF');
});

btnEdges.addEventListener('click', () => {
  const showEdges = viewer.toggleEdges();
  btnEdges.classList.toggle('active', showEdges);
  setStatus(showEdges ? '✏️ Edges ON' : '✏️ Edges OFF');
});

btnSection.addEventListener('click', () => {
  const sectionActive = viewer.toggleSection();
  btnSection.classList.toggle('active', sectionActive);
  setStatus(sectionActive ? '✂️ Section Plane ON' : '✂️ Section Plane OFF');
});

// ============================================================
// Sidebar Controls
// ============================================================
btnExpandAll.addEventListener('click', () => tree.expandAll());
btnCollapseAll.addEventListener('click', () => tree.collapseAll());

searchInput.addEventListener('input', (e) => {
  tree.filter(e.target.value);
});

// ============================================================
// Export
// ============================================================
btnExport.addEventListener('click', () => {
  // Re-read the file input to get the original file for download
  setStatus('💾 Export feature — use the original IFC file');
  alert('Export feature: In a full implementation, this would export the currently visible elements as a new IFC file. For now, you can use your original IFC file.');
});

// ============================================================
// Helpers
// ============================================================
function setProgress(percent, message) {
  progressFill.style.width = `${percent}%`;
  if (message) loadingText.textContent = message;
}

function setStatus(text) {
  statusText.textContent = text;
}

function formatNumber(n) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K';
  return n.toString();
}

function formatFileSize(bytes) {
  if (bytes >= 1_048_576) return (bytes / 1_048_576).toFixed(1) + ' MB';
  if (bytes >= 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return bytes + ' B';
}

// ============================================================
// Init
// ============================================================
setStatus('Ready — Upload an IFC file to begin');
console.log(
  '%c🏗️ IFC Viewer v1.0%c\nPremium 3D BIM Model Viewer\nPowered by Three.js + web-ifc',
  'font-size: 20px; font-weight: bold; color: #58a6ff;',
  'font-size: 12px; color: #8b949e;'
);
