import { ApiKeyRecord } from '../../types';

export interface WebProjectFile {
  path: string;
  content: string;
  size?: number;
  language?: string;
  isModified?: boolean;
}

export interface WebProjectRevision {
  id: string;
  timestamp: number;
  prompt: string;
  model: string;
  files: WebProjectFile[];
  summary: string;
  tokensUsed?: number;
}

export type SpecializedAgentRole =
  | 'moa_architect'
  | 'ui_designer'
  | 'frontend_dev'
  | 'backend_security'
  | 'qa_auditor';

export interface AgentTaskStep {
  id: string;
  agentRole: SpecializedAgentRole;
  agentName: string;
  agentEmoji: string;
  status: 'pending' | 'active' | 'completed' | 'failed';
  taskTitle: string;
  taskDescription: string;
  startTime?: number;
  endTime?: number;
  logs?: string[];
}

export interface WebChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
  modelUsed?: string;
  providerUsed?: string;
  modifiedFiles?: string[];
  tokens?: number;
  isThinking?: boolean;
  agentSteps?: AgentTaskStep[];
  moaPlan?: {
    goal: string;
    architectureNotes: string;
    tasks: { agent: string; action: string }[];
  };
}

export type WebFactoryMode = 'chat_sandbox' | 'auditor';

export type ExportFormatId =
  | 'hostinger_next_php'
  | 'zip_production'
  | 'wordpress_theme'
  | 'hostinger_cpanel'
  | 'nodejs_express'
  | 'single_html'
  | 'github_repo'
  | 'react_vite'
  | 'pwa_bundle'
  | 'docker_cloud'
  | 'vercel_netlify'
  | 'markdown_doc';

export interface ExportFormatDef {
  id: ExportFormatId;
  title: string;
  subtitle: string;
  badge: string;
  icon: string;
  description: string;
  tags: string[];
}

export interface ConsoleLogEntry {
  id: string;
  type: 'log' | 'info' | 'warn' | 'error';
  message: string;
  timestamp: number;
}

export interface SiteTemplatePreset {
  id: string;
  title: string;
  category: 'saas' | 'agency' | 'ecommerce' | 'portfolio' | 'restaurant' | 'landing' | 'blog' | 'dashboard' | 'mobile_app';
  description: string;
  badge: string;
  gradient: string;
  icon: string;
  tags: string[];
  theme: 'dark' | 'light' | 'cyber' | 'glass';
  prompt: string;
  defaultFiles: WebProjectFile[];
}

export interface WebAuditIssue {
  id: string;
  filePath: string;
  type: 'security' | 'seo' | 'syntax' | 'broken_link' | 'a11y' | 'performance';
  severity: 'critical' | 'warning' | 'info';
  message: string;
  suggestion: string;
  autoFixable: boolean;
}

export interface WebAuditReport {
  timestamp: string;
  totalFiles: number;
  criticalIssues: number;
  warningIssues: number;
  score: number; // 0 - 100
  issues: WebAuditIssue[];
}
