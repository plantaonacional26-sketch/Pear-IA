import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express, { type Request, type Response, type NextFunction } from 'express';
import { GoogleGenAI } from '@google/genai';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load Firebase projectId (read from config file without ESM json assertion issues)
function getFirebaseProjectId(): string {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { projectId?: string };
      if (raw.projectId && raw.projectId !== 'remixed-project-id') {
        return raw.projectId;
      }
    }
  } catch (err) {
    console.warn('Could not read firebase-applet-config.json:', err);
  }
  return process.env.GOOGLE_CLOUD_PROJECT || '';
}

const projectId = getFirebaseProjectId();
const adminApp =
  getApps().length > 0
    ? getApp()
    : projectId
    ? initializeApp({ projectId })
    : initializeApp();
const adminAuth = getAuth(adminApp);

// Shared server-side Gemini client (API key stays strictly on the server)
function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw Object.assign(
      new Error('A chave de API da inteligência artificial não está configurada no servidor (Settings > Secrets).'),
      { status: 503 }
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

interface AuthedRequest extends Request {
  user?: DecodedIdToken;
}

async function requireFirebaseAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autenticação necessária. Faça login para continuar.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || token.length > 4096) {
    res.status(401).json({ error: 'Token de autenticação inválido.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Seu e-mail precisa estar verificado para usar a plataforma.' });
      return;
    }
    req.user = decoded;
    next();
  } catch (err) {
    console.error('Auth token verification failed:', err instanceof Error ? err.message : String(err));
    res.status(401).json({ error: 'Sessão expirada ou inválida. Entre novamente.' });
  }
}

interface IncomingMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface IncomingKnowledgeItem {
  title: string;
  category?: string;
  content: string;
}

interface ChatRequestBody {
  messages?: IncomingMessage[];
  aiName?: string;
  systemInstruction?: string;
  personalityPreset?: string;
  thinkingLevel?: string;
  enableWebSearch?: boolean;
  knowledgeContext?: IncomingKnowledgeItem[];
  attachment?: { fileName: string; content: string };
  userPreferences?: {
    memoryEnabled?: boolean;
    preferredTone?: string;
    customNotes?: string;
  };
  stream?: boolean;
}

const PERSONALITY_GUIDES: Record<string, string> = {
  executivo:
    'Adote tom executivo, claro, objetivo e estratégico. Estruture respostas com tópicos diretos quando útil.',
  tecnico:
    'Adote tom técnico, rigoroso e preciso, detalhando conceitos, arquiteturas e passos práticos.',
  criativo:
    'Adote tom criativo, inspirador e articulado, propondo ângulos originais e texto refinado.',
  conciso:
    'Seja extremamente direto e conciso, priorizando respostas curtas e imediatamente acionáveis.',
  didatico:
    'Adote tom didático, acessível e paciente, explicando conceitos passo a passo com exemplos claros.',
};

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function buildSystemInstruction(body: ChatRequestBody): {
  instruction: string;
  knowledgeRefs: string[];
} {
  const aiName = sanitizeString(body.aiName, 60) || 'PEAR AI';
  const baseInstruction =
    sanitizeString(body.systemInstruction, 6000) ||
    `Você é a ${aiName}, assistente oficial de inteligência artificial do ecossistema PEAR BRASIL.`;
  const presetKey = sanitizeString(body.personalityPreset, 40) || 'executivo';
  const presetGuide = PERSONALITY_GUIDES[presetKey] || PERSONALITY_GUIDES.executivo;

  const sections: string[] = [
    baseInstruction,
    `Diretriz de estilo (${presetKey}): ${presetGuide}`,
    'Regra de veracidade empresarial: nunca invente fatos internos, produtos, preços, políticas, contratos ou números sobre a PEAR BRASIL que não estejam explicitamente presentes na Base de Conhecimento fornecida abaixo. Caso uma pergunta específica sobre a empresa não tenha resposta na base cadastrada, informe com transparência que essa informação ainda não está cadastrada pelos administradores.',
  ];

  if (body.userPreferences?.memoryEnabled) {
    const tone = sanitizeString(body.userPreferences.preferredTone, 40);
    const notes = sanitizeString(body.userPreferences.customNotes, 1500);
    if (tone || notes) {
      sections.push(
        [
          'Preferências autorizadas do usuário atual:',
          tone ? `- Tom preferido: ${tone}` : '',
          notes ? `- Contexto/Notas do usuário: ${notes}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      );
    }
  }

  const knowledgeRefs: string[] = [];
  if (Array.isArray(body.knowledgeContext) && body.knowledgeContext.length > 0) {
    const blocks: string[] = [];
    let totalChars = 0;
    for (const item of body.knowledgeContext.slice(0, 8)) {
      const title = sanitizeString(item?.title, 180);
      const category = sanitizeString(item?.category, 80) || 'Geral';
      const content = sanitizeString(item?.content, 4000);
      if (!title || !content) continue;
      if (totalChars + content.length > 14000) break;
      totalChars += content.length;
      knowledgeRefs.push(title);
      blocks.push(`[Documento: ${title} | Categoria: ${category}]\n${content}`);
    }
    if (blocks.length > 0) {
      sections.push(
        `Base de Conhecimento Oficial da PEAR BRASIL (priorize estas informações ao responder perguntas sobre a empresa):\n\n${blocks.join('\n\n---\n\n')}`
      );
    }
  }

  return { instruction: sections.join('\n\n'), knowledgeRefs };
}

function buildConversationInput(body: ChatRequestBody): Array<Record<string, unknown>> {
  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  const valid = rawMessages
    .filter(
      (m) =>
        m &&
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string' &&
        m.content.trim().length > 0
    )
    .slice(-24);

  const steps: Array<Record<string, unknown>> = [];
  for (let i = 0; i < valid.length; i++) {
    const msg = valid[i];
    let text = msg.content.trim().slice(0, 12000);
    // Append attached document text to the final user turn
    if (i === valid.length - 1 && msg.role === 'user' && body.attachment?.content) {
      const fname = sanitizeString(body.attachment.fileName, 160) || 'anexo';
      const aContent = sanitizeString(body.attachment.content, 12000);
      if (aContent) {
        text = `${text}\n\n[Arquivo anexado pelo usuário: ${fname}]\n${aContent}`;
      }
    }
    if (msg.role === 'user') {
      steps.push({
        type: 'user_input',
        content: [{ type: 'text', text }],
      });
    } else {
      steps.push({
        type: 'model_output',
        content: [{ type: 'text', text }],
      });
    }
  }
  return steps;
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function extractCitations(steps: unknown): Array<{ url: string; title?: string }> {
  const found = new Map<string, { url: string; title?: string }>();
  if (!Array.isArray(steps)) return [];
  for (const step of steps) {
    if (step && typeof step === 'object' && (step as { type?: string }).type === 'model_output') {
      const content = (step as { content?: unknown[] }).content;
      if (!Array.isArray(content)) continue;
      for (const block of content) {
        if (block && typeof block === 'object' && (block as { type?: string }).type === 'text') {
          const anns = (block as { annotations?: unknown[] }).annotations;
          if (!Array.isArray(anns)) continue;
          for (const ann of anns) {
            if (
              ann &&
              typeof ann === 'object' &&
              (ann as { type?: string }).type === 'url_citation'
            ) {
              const url = String((ann as { url?: string }).url || '').trim();
              const title = String((ann as { title?: string }).title || '').trim();
              if (url && isSafeHttpUrl(url) && !found.has(url)) {
                found.set(url, {
                  url: url.slice(0, 500),
                  title: (title || url).slice(0, 160),
                });
              }
            }
          }
        }
      }
    }
  }
  return Array.from(found.values()).slice(0, 12);
}

function mapGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const statusHint = (err as { status?: number })?.status;
  if (statusHint === 503 || raw.includes('GEMINI_API_KEY')) {
    return { status: 503, message: raw };
  }
  if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(raw)) {
    return {
      status: 403,
      message:
        'Não foi possível autenticar com a API de IA. Verifique a chave configurada em Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(raw)) {
    return {
      status: 429,
      message:
        'Limite de requisições da API de IA atingido no momento. Aguarde alguns instantes e tente novamente.',
    };
  }
  return {
    status: 502,
    message: `Erro ao consultar o modelo de inteligência artificial: ${raw.slice(0, 260)}`,
  };
}

async function runWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const retryable = /429|503|500|UNAVAILABLE|timeout/i.test(msg);
      if (!retryable || attempt === maxRetries) throw err;
      await new Promise((r) => setTimeout(r, 450 * Math.pow(2, attempt)));
    }
  }
  throw lastErr;
}

const VALID_THINKING = new Set(['minimal', 'low', 'medium', 'high']);

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'pear-ai-backend' });
  });

  // Main real AI chat endpoint (supports SSE streaming & standard JSON)
  app.post('/api/chat', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const body = (req.body || {}) as ChatRequestBody;
    const input = buildConversationInput(body);
    if (input.length === 0) {
      res.status(400).json({ error: 'Envie pelo menos uma mensagem válida.' });
      return;
    }

    const { instruction, knowledgeRefs } = buildSystemInstruction(body);
    const thinking = VALID_THINKING.has(String(body.thinkingLevel))
      ? (String(body.thinkingLevel) as 'minimal' | 'low' | 'medium' | 'high')
      : 'medium';
    const enableWebSearch = Boolean(body.enableWebSearch);
    const tools = enableWebSearch ? [{ type: 'google_search' as const }] : undefined;

    try {
      const ai = createGeminiClient();

      if (body.stream) {
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders?.();

        const sendEvent = (event: string, data: unknown) => {
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        };

        try {
          const stream = await ai.interactions.create({
            model: 'gemini-helium',
            input: input as never,
            system_instruction: instruction,
            tools,
            generation_config: { thinking_level: thinking },
            stream: true,
            store: false,
          });

          let fullText = '';
          let sources: Array<{ url: string; title?: string }> = [];

          for await (const event of stream) {
            const ev = event as unknown as {
              event_type?: string;
              delta?: { type?: string; text?: string };
              interaction?: { steps?: unknown };
            };
            if (ev.event_type === 'step.delta' && ev.delta?.type === 'text' && ev.delta.text) {
              fullText += ev.delta.text;
              sendEvent('delta', { text: ev.delta.text });
            } else if (ev.event_type === 'interaction.completed' && ev.interaction?.steps) {
              sources = extractCitations(ev.interaction.steps);
            }
          }

          sendEvent('done', { text: fullText, sources, knowledgeRefs });
        } catch (streamErr) {
          const mapped = mapGeminiError(streamErr);
          sendEvent('error', { error: mapped.message });
        } finally {
          res.end();
        }
        return;
      }

      const interaction = await runWithRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          input: input as never,
          system_instruction: instruction,
          tools,
          generation_config: { thinking_level: thinking },
          store: false,
        })
      );

      const text = (interaction.output_text || '').trim();
      const sources = extractCitations(interaction.steps);

      if (!text) {
        res.status(502).json({
          error: 'O modelo retornou uma resposta vazia. Tente reformular sua pergunta.',
        });
        return;
      }

      res.json({
        text,
        sources,
        knowledgeRefs,
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // Document analyzer for Admin Knowledge Base curation
  app.post(
    '/api/analyze-document',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      const rawContent = sanitizeString((req.body || {}).content, 20000);
      const fileName = sanitizeString((req.body || {}).fileName, 160);
      if (!rawContent || rawContent.length < 20) {
        res.status(400).json({ error: 'Forneça um texto com pelo menos 20 caracteres.' });
        return;
      }
      try {
        const ai = createGeminiClient();
        const interaction = await runWithRetry(() =>
          ai.interactions.create({
            model: 'gemini-helium',
            system_instruction:
              'Você é um especialista em organização de base de conhecimento corporativa. Analise o texto recebido e extraia metadados úteis em português, sem inventar informações que não estejam no texto.',
            input: `Arquivo: ${fileName || 'texto colado'}\n\nConteúdo:\n${rawContent}`,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  title: { type: 'string', description: 'Título objetivo para o documento' },
                  category: { type: 'string', description: 'Categoria curta (ex: Produtos, Políticas, Suporte, Operações)' },
                  tags: {
                    type: 'array',
                    items: { type: 'string' },
                    description: 'Até 5 palavras-chave curtas',
                  },
                  summary: { type: 'string', description: 'Resumo fiel de 2 a 3 frases' },
                },
                required: ['title', 'category', 'tags', 'summary'],
              },
            },
            generation_config: { thinking_level: 'low' },
            store: false,
          })
        );

        const parsed = JSON.parse((interaction.output_text || '{}').trim());
        res.json({
          title: sanitizeString(parsed.title, 140),
          category: sanitizeString(parsed.category, 60) || 'Geral',
          tags: Array.isArray(parsed.tags)
            ? parsed.tags.map((t: unknown) => sanitizeString(t, 32)).filter(Boolean).slice(0, 5)
            : [],
          summary: sanitizeString(parsed.summary, 600),
        });
      } catch (err) {
        const mapped = mapGeminiError(err);
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );

  // Serve Vite in dev or built SPA in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, '.');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`PEAR AI server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start PEAR AI server:', err);
  process.exit(1);
});
