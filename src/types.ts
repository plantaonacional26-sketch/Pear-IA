export type UserRole = 'MASTER' | 'ADMIN' | 'USER';

export interface AdminPermissions {
  manageKnowledge: boolean;
  manageUsers: boolean;
  configureAI: boolean;
  viewMetrics: boolean;
  customizeUI: boolean;
}

export interface UserPreferences {
  memoryEnabled: boolean;
  voiceAutoSpeak: boolean;
  preferredTone: string;
  customNotes: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  permissions: AdminPermissions;
  preferences: UserPreferences;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SourceCitation {
  url: string;
  title?: string;
}

export interface ChatMessage {
  id: string;
  ownerId: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: SourceCitation[];
  knowledgeRefs?: string[];
  createdAt?: unknown;
  createdAtMs?: number;
}

export interface Conversation {
  id: string;
  ownerId: string;
  title: string;
  messageCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedAtMs?: number;
}

export type KnowledgeSourceType = 'note' | 'document' | 'faq' | 'policy';

export interface KnowledgeDoc {
  id: string;
  title: string;
  category: string;
  content: string;
  tags: string[];
  sourceType: KnowledgeSourceType;
  fileName?: string;
  active: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  updatedAtMs?: number;
}

export type PersonalityPreset = 'executivo' | 'tecnico' | 'criativo' | 'conciso' | 'didatico';
export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';
export type SphereStyle = 'liquid-glass' | 'silver-orb' | 'pulse-ring' | 'reference-image';
export type ChatBubbleStyle = 'glass' | 'minimal' | 'bordered';

export interface PlatformFeatures {
  webSearchEnabled: boolean;
  voiceEnabled: boolean;
  memoryEnabled: boolean;
  knowledgeBaseEnabled: boolean;
  fileUploadEnabled: boolean;
}

export interface PlatformTheme {
  primaryColor: string;
  backgroundColor: string;
  surfaceColor: string;
  logoUrl: string;
  sphereStyle: SphereStyle;
  sphereScale: number;
  animationSpeed: number;
  animationsEnabled: boolean;
  chatBubbleStyle: ChatBubbleStyle;
  showSphereInChat: boolean;
  compactMode: boolean;
}

export interface PlatformSettings {
  aiName: string;
  tagline: string;
  welcomeTitle: string;
  welcomeMessage: string;
  systemInstruction: string;
  personalityPreset: PersonalityPreset;
  thinkingLevel: ThinkingLevel;
  quickPrompts: string[];
  features: PlatformFeatures;
  theme: PlatformTheme;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface UsageMetric {
  id: string;
  userId: string;
  dateKey: string;
  usedWebSearch: boolean;
  usedVoice: boolean;
  usedKnowledge: boolean;
  promptChars: number;
  responseChars: number;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: 'MASTER' | 'ADMIN';
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt?: unknown;
  createdAtMs?: number;
}

export type SphereState = 'idle' | 'listening' | 'thinking' | 'speaking';

export const BOOTSTRAPPED_MASTER_EMAIL = 'plantaonacional26@gmail.com';

export const EMPTY_PERMISSIONS: AdminPermissions = {
  manageKnowledge: false,
  manageUsers: false,
  configureAI: false,
  viewMetrics: false,
  customizeUI: false,
};

export const FULL_PERMISSIONS: AdminPermissions = {
  manageKnowledge: true,
  manageUsers: true,
  configureAI: true,
  viewMetrics: true,
  customizeUI: true,
};

export const DEFAULT_PREFERENCES: UserPreferences = {
  memoryEnabled: true,
  voiceAutoSpeak: false,
  preferredTone: 'equilibrado',
  customNotes: '',
};

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  aiName: 'PEAR AI',
  tagline: 'PEAR BRASIL',
  welcomeTitle: 'Como posso ajudar você hoje?',
  welcomeMessage:
    'Sou a inteligência artificial oficial do ecossistema PEAR BRASIL. Pergunte sobre qualquer assunto, peça análises, redija textos ou consulte os conhecimentos cadastrados.',
  systemInstruction:
    'Você é a PEAR AI, a assistente oficial de inteligência artificial do ecossistema PEAR BRASIL. Responda sempre em português claro, profissional, preciso e objetivo, salvo quando o usuário pedir outro idioma. Nunca invente fatos internos, produtos, preços ou políticas da PEAR BRASIL que não estejam explicitamente fornecidos na Base de Conhecimento da empresa.',
  personalityPreset: 'executivo',
  thinkingLevel: 'medium',
  quickPrompts: [
    'Resuma os pontos principais de um documento',
    'Redija um comunicado profissional',
    'Explique um conceito técnico com clareza',
    'Organize um plano de ação em etapas',
  ],
  features: {
    webSearchEnabled: true,
    voiceEnabled: true,
    memoryEnabled: true,
    knowledgeBaseEnabled: true,
    fileUploadEnabled: true,
  },
  theme: {
    primaryColor: '#10b981',
    backgroundColor: '#030504',
    surfaceColor: '#0a0f0d',
    logoUrl: '',
    sphereStyle: 'liquid-glass',
    sphereScale: 1.0,
    animationSpeed: 1.0,
    animationsEnabled: true,
    chatBubbleStyle: 'glass',
    showSphereInChat: true,
    compactMode: false,
  },
  updatedBy: 'system',
};

export const SPHERE_REFERENCE_URL = '/assets/aistudio/image_96376def_82b3ec91.jpg';

export function hasAnyAdminPermission(profile: UserProfile | null): boolean {
  if (!profile) return false;
  if (profile.role === 'MASTER') return true;
  if (profile.role !== 'ADMIN') return false;
  const p = profile.permissions;
  return Boolean(
    p.manageKnowledge || p.manageUsers || p.configureAI || p.viewMetrics || p.customizeUI
  );
}

export function canPerform(
  profile: UserProfile | null,
  perm: keyof AdminPermissions
): boolean {
  if (!profile) return false;
  if (profile.role === 'MASTER') return true;
  if (profile.role !== 'ADMIN') return false;
  return Boolean(profile.permissions?.[perm]);
}
