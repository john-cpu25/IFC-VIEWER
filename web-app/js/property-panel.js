/**
 * property-panel.js — Property Inspector Panel (right sidebar)
 * Displays IFC property sets for the selected element.
 */

export class PropertyPanel {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
  }

  /**
   * Show properties for a selected element
   * @param {Object} element — { expressID, name, type, globalId }
   * @param {Array} propertySets — [{ name, properties: { key: val } }]
   */
  show(element, propertySets) {
    if (!element) {
      this.clear();
      return;
    }

    let html = '';

    // Element header
    const readableType = this._formatTypeName(element.type);
    html += `
      <div class="prop-element-header">
        <div class="prop-element-type">${readableType}</div>
        <div class="prop-element-name">${element.name}</div>
        <div class="prop-element-id">
          Express ID: #${element.expressID}
          ${element.globalId ? `<br/>GUID: ${element.globalId}` : ''}
        </div>
      </div>
    `;

    // Basic info section
    html += `
      <div class="prop-section">
        <div class="prop-section-header" data-section="basic">
          <svg class="chevron open" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
          Basic Information
        </div>
        <div class="prop-section-body open">
          <div class="prop-row">
            <span class="prop-key">Type</span>
            <span class="prop-value">${readableType}</span>
          </div>
          <div class="prop-row">
            <span class="prop-key">Express ID</span>
            <span class="prop-value">${element.expressID}</span>
          </div>
          ${element.globalId ? `
          <div class="prop-row">
            <span class="prop-key">Global ID</span>
            <span class="prop-value">${element.globalId}</span>
          </div>` : ''}
        </div>
      </div>
    `;

    // Property sets
    if (propertySets && propertySets.length > 0) {
      for (const pset of propertySets) {
        const entries = Object.entries(pset.properties);
        if (entries.length === 0) continue;

        html += `
          <div class="prop-section">
            <div class="prop-section-header" data-section="${pset.name}">
              <svg class="chevron open" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
              ${this._escapeHtml(pset.name)}
            </div>
            <div class="prop-section-body open">
              ${entries.map(([key, val]) => `
                <div class="prop-row">
                  <span class="prop-key" title="${this._escapeHtml(key)}">${this._escapeHtml(key)}</span>
                  <span class="prop-value">${this._formatValue(val)}</span>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      }
    } else {
      html += `
        <div class="prop-section">
          <div class="prop-section-header">
            <svg class="chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
            Property Sets
          </div>
          <div class="prop-section-body open">
            <div class="empty-state" style="padding: 20px 10px;">
              <p class="subtext">No property sets available</p>
            </div>
          </div>
        </div>
      `;
    }

    this.container.innerHTML = html;

    // Attach section toggle events
    this.container.querySelectorAll('.prop-section-header').forEach(header => {
      header.addEventListener('click', () => {
        const chevron = header.querySelector('.chevron');
        const body = header.nextElementSibling;
        if (body) {
          chevron?.classList.toggle('open');
          body.classList.toggle('open');
        }
      });
    });
  }

  /**
   * Clear the panel
   */
  clear() {
    this.container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🔍</div>
        <p>No element selected</p>
        <p class="subtext">Click an element in the 3D view</p>
      </div>
    `;
  }

  _formatTypeName(type) {
    let name = type.replace(/^IFC/, '');
    name = name.replace(/([A-Z])/g, ' $1').trim();
    return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
  }

  _formatValue(val) {
    if (val === null || val === undefined) return '—';
    if (typeof val === 'number') {
      return Number.isInteger(val) ? val.toString() : val.toFixed(4);
    }
    if (typeof val === 'boolean') {
      return val ? '✓ Yes' : '✗ No';
    }
    return this._escapeHtml(String(val));
  }

  _escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
}
