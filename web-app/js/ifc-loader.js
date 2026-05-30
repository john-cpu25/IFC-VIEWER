/**
 * ifc-loader.js — IFC File Loading via web-ifc
 * Parses IFC files using WebAssembly and converts geometry to Three.js objects.
 */
import * as THREE from 'three';
import * as WebIFC from 'web-ifc';

// IFC type icons for element tree
const IFC_TYPE_ICONS = {
  IFCWALL: '🧱',
  IFCWALLSTANDARDCASE: '🧱',
  IFCSLAB: '⬜',
  IFCCOLUMN: '🏛️',
  IFCBEAM: '📏',
  IFCDOOR: '🚪',
  IFCWINDOW: '🪟',
  IFCROOF: '🏠',
  IFCSTAIR: '🪜',
  IFCSTAIRFLIGHT: '🪜',
  IFCRAILING: '🏗️',
  IFCFURNISHINGELEMENT: '🪑',
  IFCBUILDINGSTOREY: '🏢',
  IFCBUILDING: '🏢',
  IFCSITE: '📍',
  IFCPROJECT: '📋',
  IFCPLATE: '📐',
  IFCMEMBER: '📏',
  IFCCOVERING: '🔲',
  IFCFOOTING: '⬛',
  IFCPILE: '⬛',
  IFCCURTAINWALL: '🪟',
  IFCSPACE: '🔳',
  IFCOPENINGELEMENT: '⭕',
  IFCFLOWSEGMENT: '🔧',
  IFCFLOWTERMINAL: '🔧',
  IFCFLOWFITTING: '🔧',
  IFCDISTRIBUTIONELEMENT: '🔧',
  IFCPROXY: '📦',
};

const DEFAULT_ICON = '📦';

// IFC element type categories we want to extract, with human-readable names
const IFC_ELEMENT_TYPES = [
  { id: WebIFC.IFCWALL, name: 'IFCWALL' },
  { id: WebIFC.IFCWALLSTANDARDCASE, name: 'IFCWALLSTANDARDCASE' },
  { id: WebIFC.IFCSLAB, name: 'IFCSLAB' },
  { id: WebIFC.IFCCOLUMN, name: 'IFCCOLUMN' },
  { id: WebIFC.IFCBEAM, name: 'IFCBEAM' },
  { id: WebIFC.IFCDOOR, name: 'IFCDOOR' },
  { id: WebIFC.IFCWINDOW, name: 'IFCWINDOW' },
  { id: WebIFC.IFCROOF, name: 'IFCROOF' },
  { id: WebIFC.IFCSTAIR, name: 'IFCSTAIR' },
  { id: WebIFC.IFCSTAIRFLIGHT, name: 'IFCSTAIRFLIGHT' },
  { id: WebIFC.IFCRAILING, name: 'IFCRAILING' },
  { id: WebIFC.IFCFURNISHINGELEMENT, name: 'IFCFURNISHINGELEMENT' },
  { id: WebIFC.IFCPLATE, name: 'IFCPLATE' },
  { id: WebIFC.IFCMEMBER, name: 'IFCMEMBER' },
  { id: WebIFC.IFCCOVERING, name: 'IFCCOVERING' },
  { id: WebIFC.IFCFOOTING, name: 'IFCFOOTING' },
  { id: WebIFC.IFCPILE, name: 'IFCPILE' },
  { id: WebIFC.IFCCURTAINWALL, name: 'IFCCURTAINWALL' },
  { id: WebIFC.IFCSPACE, name: 'IFCSPACE' },
  { id: WebIFC.IFCFLOWSEGMENT, name: 'IFCFLOWSEGMENT' },
  { id: WebIFC.IFCFLOWTERMINAL, name: 'IFCFLOWTERMINAL' },
  { id: WebIFC.IFCFLOWFITTING, name: 'IFCFLOWFITTING' },
  { id: WebIFC.IFCPROXY, name: 'IFCPROXY' },
  { id: WebIFC.IFCBUILDINGELEMENTPROXY, name: 'IFCBUILDINGELEMENTPROXY' },
];

export class IFCLoader {
  constructor() {
    this.ifcAPI = null;
    this.modelID = null;
    this.elements = new Map();         // expressID -> element info
    this.categories = new Map();       // typeName -> [expressIDs]
    this.propertySets = new Map();     // expressID -> [{name, props}]
    this.totalTriangles = 0;
    this._initialized = false;
  }

  /**
   * Initialize web-ifc API (loads WASM)
   */
  async init(onProgress) {
    if (this._initialized) return;
    if (onProgress) onProgress('Initializing IFC engine...');

    this.ifcAPI = new WebIFC.IfcAPI();
    this.ifcAPI.SetWasmPath('/');
    await this.ifcAPI.Init();
    this._initialized = true;
  }

  /**
   * Load an IFC file from an ArrayBuffer
   * @returns {{ geometries: Array, elements: Map, categories: Map }}
   */
  async load(buffer, viewer, onProgress) {
    if (!this._initialized) await this.init(onProgress);

    // Clear previous
    this.elements.clear();
    this.categories.clear();
    this.propertySets.clear();
    this.totalTriangles = 0;

    if (onProgress) onProgress('Parsing IFC file...');

    const data = new Uint8Array(buffer);
    this.modelID = this.ifcAPI.OpenModel(data);

    if (onProgress) onProgress('Extracting geometry...');

    // Load all geometry
    this.ifcAPI.StreamAllMeshes(this.modelID, (mesh) => {
      this._processMesh(mesh, viewer);
    });

    if (onProgress) onProgress('Building element tree...');

    // Extract element info for tree
    await this._extractElements(onProgress);

    return {
      elements: this.elements,
      categories: this.categories,
      totalTriangles: this.totalTriangles,
    };
  }

  /**
   * Process a single mesh from web-ifc
   */
  _processMesh(mesh, viewer) {
    const expressID = mesh.expressID;
    const placedGeometries = mesh.geometries;

    for (let i = 0; i < placedGeometries.size(); i++) {
      const placedGeo = placedGeometries.get(i);
      const geoData = this.ifcAPI.GetGeometry(this.modelID, placedGeo.geometryExpressID);

      // Get vertex data
      const verts = this.ifcAPI.GetVertexArray(
        geoData.GetVertexData(),
        geoData.GetVertexDataSize()
      );
      const indices = this.ifcAPI.GetIndexArray(
        geoData.GetIndexData(),
        geoData.GetIndexDataSize()
      );

      if (!verts || verts.length === 0 || !indices || indices.length === 0) continue;

      // Build Three.js geometry
      const geometry = new THREE.BufferGeometry();

      // web-ifc vertex format: [x, y, z, nx, ny, nz] per vertex
      const positions = new Float32Array(verts.length / 2);
      const normals = new Float32Array(verts.length / 2);
      for (let j = 0; j < verts.length; j += 6) {
        const idx = j / 2;
        positions[idx] = verts[j];
        positions[idx + 1] = verts[j + 1];
        positions[idx + 2] = verts[j + 2];
        normals[idx] = verts[j + 3];
        normals[idx + 1] = verts[j + 4];
        normals[idx + 2] = verts[j + 5];
      }

      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(indices), 1));

      // Color from IFC
      const color = placedGeo.color;
      const material = new THREE.MeshStandardMaterial({
        color: new THREE.Color(color.x, color.y, color.z),
        transparent: color.w < 1,
        opacity: color.w,
        side: THREE.DoubleSide,
        roughness: 0.6,
        metalness: 0.1,
      });

      // Transform matrix
      const matrix = new THREE.Matrix4();
      matrix.fromArray(placedGeo.flatTransformation);

      viewer.addMesh(geometry, material, expressID, matrix);
      this.totalTriangles += indices.length / 3;

      // Clean up
      geoData.delete();
    }
  }

  /**
   * Extract element info for the tree panel
   */
  async _extractElements(onProgress) {
    for (const { id: typeID, name: typeName } of IFC_ELEMENT_TYPES) {
      let lines;
      try {
        lines = this.ifcAPI.GetLineIDsWithType(this.modelID, typeID);
      } catch {
        continue;
      }
      if (!lines || lines.size() === 0) continue;

      for (let i = 0; i < lines.size(); i++) {
        const expressID = lines.get(i);
        try {
          const props = this.ifcAPI.GetLine(this.modelID, expressID);
          const name = props.Name?.value || props.LongName?.value || `Element #${expressID}`;

          const element = {
            expressID,
            type: typeName,
            name,
            globalId: props.GlobalId?.value || '',
          };

          this.elements.set(expressID, element);

          if (!this.categories.has(typeName)) {
            this.categories.set(typeName, []);
          }
          this.categories.get(typeName).push(expressID);
        } catch {
          // skip elements we can't read
        }
      }
    }
  }

  /**
   * Get property sets for a given element
   */
  getPropertySets(expressID) {
    if (this.propertySets.has(expressID)) {
      return this.propertySets.get(expressID);
    }

    const psets = [];
    try {
      const props = this.ifcAPI.GetLine(this.modelID, expressID, true);

      // Check IsDefinedBy relationships
      if (props.IsDefinedBy) {
        for (let i = 0; i < props.IsDefinedBy.length; i++) {
          const rel = props.IsDefinedBy[i];
          if (!rel) continue;

          const relDef = rel.value !== undefined ? 
            this.ifcAPI.GetLine(this.modelID, rel.value, true) : rel;

          if (!relDef) continue;

          const propDefRef = relDef.RelatingPropertyDefinition;
          if (!propDefRef) continue;

          const propDef = propDefRef.value !== undefined ?
            this.ifcAPI.GetLine(this.modelID, propDefRef.value, true) : propDefRef;

          if (!propDef) continue;

          const psetName = propDef.Name?.value || 'Properties';
          const properties = {};

          // IfcPropertySet
          if (propDef.HasProperties) {
            for (let j = 0; j < propDef.HasProperties.length; j++) {
              const propRef = propDef.HasProperties[j];
              const prop = propRef?.value !== undefined ?
                this.ifcAPI.GetLine(this.modelID, propRef.value) : propRef;
              if (!prop) continue;

              const key = prop.Name?.value || `Property ${j}`;
              let val = prop.NominalValue?.value;
              if (val === undefined || val === null) val = '—';
              properties[key] = val;
            }
          }

          // IfcElementQuantity
          if (propDef.Quantities) {
            for (let j = 0; j < propDef.Quantities.length; j++) {
              const qRef = propDef.Quantities[j];
              const q = qRef?.value !== undefined ?
                this.ifcAPI.GetLine(this.modelID, qRef.value) : qRef;
              if (!q) continue;

              const key = q.Name?.value || `Quantity ${j}`;
              const val = q.LengthValue?.value ?? q.AreaValue?.value ??
                q.VolumeValue?.value ?? q.CountValue?.value ??
                q.WeightValue?.value ?? q.TimeValue?.value ?? '—';
              properties[key] = val;
            }
          }

          if (Object.keys(properties).length > 0) {
            psets.push({ name: psetName, properties });
          }
        }
      }
    } catch (e) {
      console.warn('Could not get property sets for', expressID, e);
    }

    this.propertySets.set(expressID, psets);
    return psets;
  }


  getIcon(typeName) {
    return IFC_TYPE_ICONS[typeName] || DEFAULT_ICON;
  }

  /**
   * Clean up
   */
  dispose() {
    if (this.ifcAPI && this.modelID !== null) {
      try {
        this.ifcAPI.CloseModel(this.modelID);
      } catch { /* ignore */ }
    }
    this.modelID = null;
    this.elements.clear();
    this.categories.clear();
    this.propertySets.clear();
    // Keep _initialized = true so we reuse the WASM instance
  }
}
