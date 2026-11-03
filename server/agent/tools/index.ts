import type { AgentTool, ToolRegistry } from '../types';
import { createNoteTool, createPresentationTool } from './client';
import { generateImageTool } from './image';
import { writeTextTool } from './text';
import { getTimeTool } from './time';
import { readUrlTool, webSearchTool } from './web';
import { GITHUB_AGENT_TOOLS } from './github';
import { PUBLIC_API_TOOLS } from './publicApis';

export const DEFAULT_TOOLS: AgentTool[] = [getTimeTool, webSearchTool, readUrlTool, generateImageTool, writeTextTool, createNoteTool, createPresentationTool, ...PUBLIC_API_TOOLS, ...GITHUB_AGENT_TOOLS];

export function buildRegistry(tools: AgentTool[] = DEFAULT_TOOLS): ToolRegistry {
  return Object.fromEntries(tools.map((t) => [t.name, t]));
}

/** Liste blanche : uniquement des outils connus, sans doublon ; vide => tous. */
export function selectEnabled(registry: ToolRegistry, requested?: unknown): string[] {
  const all = Object.keys(registry);
  if (!Array.isArray(requested) || requested.length === 0) return all;
  const picked = requested.filter((n): n is string => typeof n === 'string' && !!registry[n]);
  return [...new Set(picked)];
}
