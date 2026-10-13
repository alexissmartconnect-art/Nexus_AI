/**
 * NEXUS / KAI OS — VISUAL INSPECTOR & TARGETED EDITING TYPES
 * 
 * Typed contracts for preview inspection, source mapping, and targeted visual edits.
 */

export interface VisualSelectionSource {
  file: string;
  line?: number;
  column?: number;
  component?: string;
}

export interface VisualSelection {
  projectId: string;
  revisionId: string;
  previewSessionId: string;

  sourceId?: string; // Stable instrumented ID (e.g., 'nx_8472')

  selector: string;
  tagName: string;
  id?: string;
  classNames?: string[];

  text?: string;

  viewport: {
    width: number;
    height: number;
  };

  rect: {
    x: number;
    y: number;
    width: number;
    height: number;
  };

  computedStyle?: Record<string, string>;

  source?: VisualSelectionSource;
}

export interface SourceMappingEntry {
  sourceId: string;
  file: string;
  line: number;
  column?: number;
  component?: string;
  tagName: string;
  textSnippet?: string;
}

export type RevisionSourceManifest = Record<string, SourceMappingEntry>;

/**
 * Parent -> Preview PostMessage Protocol
 */
export type ParentToPreviewMessage =
  | {
      type: 'NEXUS_SET_INSPECTOR_MODE';
      enabled: boolean;
      previewSessionId: string;
    }
  | {
      type: 'NEXUS_CLEAR_SELECTION';
      previewSessionId: string;
    }
  | {
      type: 'NEXUS_PING_INSPECTOR';
      previewSessionId: string;
    };

/**
 * Preview -> Parent PostMessage Protocol
 */
export type PreviewToParentMessage =
  | {
      type: 'NEXUS_INSPECTOR_READY';
      previewSessionId: string;
    }
  | {
      type: 'NEXUS_ELEMENT_HOVERED';
      previewSessionId: string;
      info: {
        tagName: string;
        selector: string;
        rect: { x: number; y: number; width: number; height: number };
        sourceId?: string;
      };
    }
  | {
      type: 'NEXUS_ELEMENT_SELECTED';
      previewSessionId: string;
      selection: Omit<VisualSelection, 'source'> & {
        rawSourceId?: string;
      };
    }
  | {
      type: 'NEXUS_INSPECTOR_ERROR';
      previewSessionId: string;
      error: string;
    };
