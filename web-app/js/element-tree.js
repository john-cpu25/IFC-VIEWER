/**
 * element-tree.js — Element Hierarchy Sidebar
 * Renders the IFC element categories and individual elements in a collapsible tree.
 */

export class ElementTree {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    this.onSelectElement = null;    // callback(expressID)
    this.onToggleCategory = null;   // callback(typeName, visible)
    this.categoryVisibility = new Map();
    this.searchQuery = '';
  }

  /**
   * Render the element tree from loader data
   * @param {Map} categories — typeName -> [expressIDs]
   * @param {Map} elements — expressID -> { name, type, ... }
   * @param {Function} getIcon — (typeName) => icon string
   */
  render(categories, elements, getIcon) {
    this.container.innerHTML = '';
    this.categoryVisibility.clear();

    if (categories.size === 0) {
      this.container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">📁</div>
          <p>No elements found</p>
          <p class="subtext">The IFC file may not contain renderable geometry</p>
        </div>
      `;
      return;
    }

    // Sort categories by name
    const sorted = [...categories.entries()].sort((a, b) => a[0].localeCompare(b[0]));

    for (const [typeName, expressIDs] of sorted) {
      this.categoryVisibility.set(typeName, true);
      const icon = getIcon(typeName);
      const categoryEl = this._createCategory(typeName, expressIDs, elements, icon);
      this.container.appendChild(categoryEl);
    }
  }

  _createCategory(typeName, expressIDs, elements, icon) {
    const div = document.createElement('div');
    div.className = 'tree-category';
    div.dataset.type = typeName;

    // Readable name: "IFCWALL" -> "Wall"
    const readableName = this._formatTypeName(typeName);

    // Header
    const header = document.createElement('div');
    header.className = 'tree-category-header';
    header.innerHTML = `
      <svg class="chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
      <span class="category-icon">${icon}</span>
      <span class="category-name">${readableName}</span>
      <span class="category-count">${expressIDs.length}</span>
      <button class="visibility-toggle" title="Toggle visibility">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
          <circle cx="12" cy="12" r="3"/>
        </svg>
      </button>
    `;

    // Children container
    const children = document.createElement('div');
    children.className = 'tree-children';

    for (const eid of expressIDs) {
      const elem = elements.get(eid);
      if (!elem) continue;
      const item = this._createItem(elem);
      children.appendChild(item);
    }

    // Toggle expand/collapse
    header.addEventListener('click', (e) => {
      if (e.target.closest('.visibility-toggle')) return;
      const chevron = header.querySelector('.chevron');
      chevron.classList.toggle('open');
      children.classList.toggle('open');
    });

    // Visibility toggle
    const visBtn = header.querySelector('.visibility-toggle');
    visBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isVisible = this.categoryVisibility.get(typeName);
      this.categoryVisibility.set(typeName, !isVisible);

      if (!isVisible) {
        visBtn.classList.remove('hidden-elements');
        visBtn.innerHTML = `
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
            <circle cx="12" cy="12" r="3"/>
          </svg>
        `;
      } else {
        visBtn.classList.add('hidden-elements');
        visBtn.innerHTML = `
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24"/>
            <line x1="1" y1="1" x2="23" y2="23"/>
          </svg>
        `;
      }

      if (this.onToggleCategory) {
        this.onToggleCategory(typeName, !isVisible, expressIDs);
      }
    });

    div.appendChild(header);
    div.appendChild(children);
    return div;
  }

  _createItem(elem) {
    const div = document.createElement('div');
    div.className = 'tree-item';
    div.dataset.expressId = elem.expressID;

    // Generate a color from the element type
    const hue = this._hashColor(elem.type);

    div.innerHTML = `
      <span class="item-color" style="background: hsl(${hue}, 60%, 50%)"></span>
      <span class="item-name" title="${elem.name}">${elem.name}</span>
      <span class="item-id">#${elem.expressID}</span>
    `;

    div.addEventListener('click', () => {
      // Deselect previous
      this.container.querySelectorAll('.tree-item.selected').forEach(el => {
        el.classList.remove('selected');
      });
      div.classList.add('selected');

      if (this.onSelectElement) {
        this.onSelectElement(elem.expressID);
      }
    });

    return div;
  }

  /**
   * Highlight the tree item for a given expressID (from viewport click)
   */
  highlightElement(expressID) {
    this.container.querySelectorAll('.tree-item.selected').forEach(el => {
      el.classList.remove('selected');
    });

    if (expressID === null || expressID === undefined) return;

    const item = this.container.querySelector(`[data-express-id="${expressID}"]`);
    if (item) {
      item.classList.add('selected');
      // Ensure parent category is expanded
      const category = item.closest('.tree-category');
      if (category) {
        const children = category.querySelector('.tree-children');
        const chevron = category.querySelector('.chevron');
        if (children && !children.classList.contains('open')) {
          children.classList.add('open');
          chevron?.classList.add('open');
        }
      }
      // Scroll into view
      item.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  /**
   * Filter elements by search query
   */
  filter(query) {
    this.searchQuery = query.toLowerCase();
    const items = this.container.querySelectorAll('.tree-item');
    const categories = this.container.querySelectorAll('.tree-category');

    if (!this.searchQuery) {
      items.forEach(item => item.style.display = '');
      categories.forEach(cat => cat.style.display = '');
      return;
    }

    categories.forEach(cat => {
      const catItems = cat.querySelectorAll('.tree-item');
      let hasVisible = false;
      catItems.forEach(item => {
        const name = item.querySelector('.item-name')?.textContent.toLowerCase() || '';
        const id = item.querySelector('.item-id')?.textContent.toLowerCase() || '';
        if (name.includes(this.searchQuery) || id.includes(this.searchQuery)) {
          item.style.display = '';
          hasVisible = true;
        } else {
          item.style.display = 'none';
        }
      });
      cat.style.display = hasVisible ? '' : 'none';
      // Auto-expand matching categories
      if (hasVisible) {
        const children = cat.querySelector('.tree-children');
        const chevron = cat.querySelector('.chevron');
        children?.classList.add('open');
        chevron?.classList.add('open');
      }
    });
  }

  /**
   * Expand all categories
   */
  expandAll() {
    this.container.querySelectorAll('.tree-children').forEach(el => el.classList.add('open'));
    this.container.querySelectorAll('.chevron').forEach(el => el.classList.add('open'));
  }

  /**
   * Collapse all categories
   */
  collapseAll() {
    this.container.querySelectorAll('.tree-children').forEach(el => el.classList.remove('open'));
    this.container.querySelectorAll('.chevron').forEach(el => el.classList.remove('open'));
  }

  _formatTypeName(type) {
    // "IFCWALLSTANDARDCASE" -> "Wall Standard Case"
    let name = type.replace(/^IFC/, '');
    name = name.replace(/([A-Z])/g, ' $1').trim();
    // Title case
    return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
  }

  _hashColor(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }
    return Math.abs(hash % 360);
  }
}
