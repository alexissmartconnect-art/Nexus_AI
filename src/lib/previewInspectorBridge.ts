/**
 * NEXUS PREVIEW INSPECTOR BRIDGE
 * 
 * Injected into the live preview iframe.
 * Handles hover highlighting, interaction interception, DOM context extraction,
 * and secure bidirectional postMessage communication with the NEXUS Workspace.
 */

export function generatePreviewInspectorBridgeScript(previewSessionId: string): string {
  return `
<script id="nexus-inspector-bridge">
(function() {
  'use strict';

  const SESSION_ID = ${JSON.stringify(previewSessionId)};
  let isInspectorEnabled = false;
  let hoveredElement = null;
  let selectedElement = null;

  // DOM Overlay Elements
  let hoverOverlay = null;
  let selectOverlay = null;
  let hoverBadge = null;
  let selectBadge = null;

  function createOverlayElements() {
    if (document.getElementById('nx-inspector-root')) return;

    const root = document.createElement('div');
    root.id = 'nx-inspector-root';
    root.style.position = 'fixed';
    root.style.top = '0';
    root.style.left = '0';
    root.style.width = '100%';
    root.style.height = '100%';
    root.style.pointerEvents = 'none';
    root.style.zIndex = '2147483640';
    root.style.fontFamily = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

    // 1. Hover Box
    hoverOverlay = document.createElement('div');
    hoverOverlay.id = 'nx-hover-box';
    hoverOverlay.style.position = 'fixed';
    hoverOverlay.style.display = 'none';
    hoverOverlay.style.pointerEvents = 'none';
    hoverOverlay.style.border = '2px dashed #06b6d4'; // Cyan 500
    hoverOverlay.style.backgroundColor = 'rgba(6, 182, 212, 0.08)';
    hoverOverlay.style.borderRadius = '4px';
    hoverOverlay.style.transition = 'top 0.06s ease, left 0.06s ease, width 0.06s ease, height 0.06s ease';
    hoverOverlay.style.boxSizing = 'border-box';

    // Hover Tag Badge
    hoverBadge = document.createElement('div');
    hoverBadge.id = 'nx-hover-badge';
    hoverBadge.style.position = 'absolute';
    hoverBadge.style.top = '-24px';
    hoverBadge.style.left = '0';
    hoverBadge.style.backgroundColor = '#0891b2';
    hoverBadge.style.color = '#ffffff';
    hoverBadge.style.fontSize = '11px';
    hoverBadge.style.fontWeight = '700';
    hoverBadge.style.padding = '2px 6px';
    hoverBadge.style.borderRadius = '4px';
    hoverBadge.style.whiteSpace = 'nowrap';
    hoverBadge.style.boxShadow = '0 2px 6px rgba(0,0,0,0.4)';
    hoverOverlay.appendChild(hoverBadge);

    // 2. Select Box
    selectOverlay = document.createElement('div');
    selectOverlay.id = 'nx-select-box';
    selectOverlay.style.position = 'fixed';
    selectOverlay.style.display = 'none';
    selectOverlay.style.pointerEvents = 'none';
    selectOverlay.style.border = '2.5px solid #f59e0b'; // Amber 500
    selectOverlay.style.backgroundColor = 'rgba(245, 158, 11, 0.12)';
    selectOverlay.style.borderRadius = '5px';
    selectOverlay.style.boxShadow = '0 0 0 2px rgba(245, 158, 11, 0.3), 0 8px 24px rgba(245, 158, 11, 0.2)';
    selectOverlay.style.boxSizing = 'border-box';

    // Select Badge with Targeting Crosshair
    selectBadge = document.createElement('div');
    selectBadge.id = 'nx-select-badge';
    selectBadge.style.position = 'absolute';
    selectBadge.style.top = '-26px';
    selectBadge.style.left = '0';
    selectBadge.style.backgroundColor = '#f59e0b';
    selectBadge.style.color = '#000000';
    selectBadge.style.fontSize = '11px';
    selectBadge.style.fontWeight = '800';
    selectBadge.style.padding = '3px 8px';
    selectBadge.style.borderRadius = '4px';
    selectBadge.style.whiteSpace = 'nowrap';
    selectBadge.style.display = 'flex';
    selectBadge.style.alignItems = 'center';
    selectBadge.style.gap = '4px';
    selectBadge.style.boxShadow = '0 2px 8px rgba(0,0,0,0.5)';
    selectOverlay.appendChild(selectBadge);

    root.appendChild(hoverOverlay);
    root.appendChild(selectOverlay);

    if (document.body) {
      document.body.appendChild(root);
    } else {
      document.addEventListener('DOMContentLoaded', () => document.body && document.body.appendChild(root));
    }
  }

  // Calculate robust CSS selector
  function computeElementSelector(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return '';
    if (el === document.body) return 'body';

    const path = [];
    let current = el;

    while (current && current.nodeType === Node.ELEMENT_NODE && current !== document.body && current !== document.documentElement) {
      const tag = current.tagName.toLowerCase();
      let selector = tag;

      if (current.id) {
        selector += '#' + current.id;
        path.unshift(selector);
        break; // ID is usually specific enough
      }

      // Add meaningful class if available (ignore nexus overlay classes)
      const classes = Array.from(current.classList || []).filter(c => !c.startsWith('nx-'));
      if (classes.length > 0) {
        selector += '.' + classes[0];
      }

      // Compute nth-of-type for repeated tags
      const parent = current.parentElement;
      if (parent) {
        const siblings = Array.from(parent.children).filter(c => c.tagName === current.tagName);
        if (siblings.length > 1) {
          const index = siblings.indexOf(current) + 1;
          selector += ':nth-of-type(' + index + ')';
        }
      }

      path.unshift(selector);
      current = current.parentElement;
    }

    return path.join(' > ');
  }

  // Extract key computed styles
  function extractComputedStyles(el) {
    try {
      const cs = window.getComputedStyle(el);
      return {
        display: cs.display,
        position: cs.position,
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        color: cs.color,
        backgroundColor: cs.backgroundColor,
        padding: cs.padding,
        margin: cs.margin,
        textAlign: cs.textAlign,
      };
    } catch (e) {
      return {};
    }
  }

  // Update box position
  function updateBoxPosition(overlay, badge, el, labelPrefix) {
    if (!overlay || !el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      overlay.style.display = 'none';
      return;
    }

    overlay.style.display = 'block';
    overlay.style.top = Math.max(0, rect.top) + 'px';
    overlay.style.left = Math.max(0, rect.left) + 'px';
    overlay.style.width = rect.width + 'px';
    overlay.style.height = rect.height + 'px';

    if (badge) {
      const tag = el.tagName.toLowerCase();
      const idStr = el.id ? '#' + el.id : '';
      const classStr = el.classList.length > 0 ? '.' + el.classList[0] : '';
      const textPreview = (el.innerText || el.textContent || '').trim().slice(0, 24);
      const textSnippet = textPreview ? ' "' + textPreview + '"' : '';

      badge.textContent = (labelPrefix || '') + tag + idStr + classStr + (textSnippet ? ' — ' + textSnippet : '');

      // Adjust badge position if element is at top of screen
      if (rect.top < 30) {
        badge.style.top = '4px';
        badge.style.bottom = 'auto';
      } else {
        badge.style.top = '-26px';
        badge.style.bottom = 'auto';
      }
    }
  }

  // Update positions on scroll/resize
  function syncOverlays() {
    if (hoveredElement && isInspectorEnabled) {
      updateBoxPosition(hoverOverlay, hoverBadge, hoveredElement, '');
    }
    if (selectedElement) {
      updateBoxPosition(selectOverlay, selectBadge, selectedElement, '🎯 ');
    }
  }

  window.addEventListener('scroll', syncOverlays, { passive: true });
  window.addEventListener('resize', syncOverlays, { passive: true });

  // Inspection Mouse Hover
  document.addEventListener('mouseover', function(e) {
    if (!isInspectorEnabled) return;
    const target = e.target;
    if (!target || target.id?.startsWith('nx-') || target.closest('#nx-inspector-root')) return;

    hoveredElement = target;
    createOverlayElements();
    updateBoxPosition(hoverOverlay, hoverBadge, target, '');

    // Notify parent of hover
    try {
      const rect = target.getBoundingClientRect();
      const selector = computeElementSelector(target);
      window.parent.postMessage({
        type: 'NEXUS_ELEMENT_HOVERED',
        previewSessionId: SESSION_ID,
        info: {
          tagName: target.tagName,
          selector,
          rect: {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
          },
          sourceId: target.getAttribute('data-nexus-source-id') || target.closest('[data-nexus-source-id]')?.getAttribute('data-nexus-source-id') || undefined,
        },
      }, '*');
    } catch (err) {}
  }, true);

  // Clear hover on leave
  document.addEventListener('mouseout', function(e) {
    if (!isInspectorEnabled) return;
    if (hoverOverlay) hoverOverlay.style.display = 'none';
    hoveredElement = null;
  }, true);

  // Inspection Click Interception
  document.addEventListener('click', function(e) {
    if (!isInspectorEnabled) return;

    const target = e.target;
    if (!target || target.id?.startsWith('nx-') || target.closest('#nx-inspector-root')) return;

    // INTERCEPT INTERACTION SAFELY: Links, buttons, forms must NOT trigger
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    selectedElement = target;
    createOverlayElements();
    updateBoxPosition(selectOverlay, selectBadge, target, '🎯 ');

    // Hide hover overlay once selected
    if (hoverOverlay) hoverOverlay.style.display = 'none';

    // Collect DOM Context
    const rect = target.getBoundingClientRect();
    const selector = computeElementSelector(target);
    const classes = Array.from(target.classList || []).filter(c => !c.startsWith('nx-'));
    const text = (target.innerText || target.textContent || '').trim().slice(0, 160);
    const computedStyles = extractComputedStyles(target);

    // Look for data-nexus-source-id on element or closest parent
    const rawSourceId = target.getAttribute('data-nexus-source-id') ||
      target.closest('[data-nexus-source-id]')?.getAttribute('data-nexus-source-id') ||
      undefined;

    const selectionPayload = {
      projectId: 'current',
      revisionId: 'current',
      previewSessionId: SESSION_ID,
      rawSourceId,
      selector,
      tagName: target.tagName.toUpperCase(),
      id: target.id || undefined,
      classNames: classes,
      text: text || undefined,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
      },
      rect: {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      },
      computedStyle: computedStyles,
    };

    try {
      window.parent.postMessage({
        type: 'NEXUS_ELEMENT_SELECTED',
        previewSessionId: SESSION_ID,
        selection: selectionPayload,
      }, '*');
    } catch (err) {
      console.error('[NEXUS Inspector] Failed to send selection:', err);
    }
  }, true); // Use capture phase to intercept before any page scripts

  // Handle messages from Parent
  window.addEventListener('message', function(event) {
    if (event.source !== window.parent) return;
    const data = event.data;
    if (!data || typeof data !== 'object') return;

    if (data.type === 'NEXUS_SET_INSPECTOR_MODE') {
      isInspectorEnabled = Boolean(data.enabled);
      createOverlayElements();

      if (!isInspectorEnabled) {
        if (hoverOverlay) hoverOverlay.style.display = 'none';
        hoveredElement = null;
      } else {
        document.body.style.cursor = 'crosshair';
      }

      if (!isInspectorEnabled && !selectedElement) {
        document.body.style.cursor = '';
      }
    } else if (data.type === 'NEXUS_CLEAR_SELECTION') {
      selectedElement = null;
      if (selectOverlay) selectOverlay.style.display = 'none';
      if (!isInspectorEnabled) {
        document.body.style.cursor = '';
      }
    } else if (data.type === 'NEXUS_PING_INSPECTOR') {
      try {
        window.parent.postMessage({
          type: 'NEXUS_INSPECTOR_READY',
          previewSessionId: SESSION_ID,
        }, '*');
      } catch (e) {}
    }
  });

  // Report Ready
  try {
    createOverlayElements();
    window.parent.postMessage({
      type: 'NEXUS_INSPECTOR_READY',
      previewSessionId: SESSION_ID,
    }, '*');
  } catch (err) {}
})();
</script>
`;
}

export function generateInspectorBridgeScript(opts?: { previewSessionId?: string; projectId?: string; revisionId?: string }): string {
  return generatePreviewInspectorBridgeScript(opts?.previewSessionId || 'default-live-session');
}
