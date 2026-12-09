import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '15mb' }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'StatusPilot' });
});

app.post('/api/ai/analyze-media', async (req, res) => {
  try {
    const { imageBase64, mimeType, fileName, availableFolders, businessName, businessCategory } =
      req.body as {
        imageBase64?: string;
        mimeType?: string;
        fileName?: string;
        availableFolders?: string[];
        businessName?: string;
        businessCategory?: string;
      };

    if (!imageBase64) {
      return res.status(400).json({ error: 'Missing imageBase64 payload.' });
    }

    const ai = getGeminiClient();
    const cleanedBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');

    const folderList =
      availableFolders && availableFolders.length > 0
        ? availableFolders.join(', ')
        : 'Priority Products, New Arrivals, Trousers, Dresses, Shoes, Electronics, Cosmetics, Furniture, General Products';

    const promptText = `You are a retail merchandising assistant for "${businessName || 'a retail business'}" (category: ${businessCategory || 'General Retail'}).
Analyze this product image (original filename: ${fileName || 'product.jpg'}).
1. Suggest the single best folder name from this list: [${folderList}], or propose a concise category name if none fits.
2. Create a concise commercial product name.
3. Write a 1-sentence factual product description.
4. Write a short, high-converting WhatsApp Status caption (under 180 characters, clear call-to-action, no excessive hashtags).
5. Return 2-4 lowercase search tags.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mimeType || 'image/jpeg',
              data: cleanedBase64,
            },
          },
          { text: promptText },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            suggestedFolder: { type: Type.STRING },
            productName: { type: Type.STRING },
            description: { type: Type.STRING },
            suggestedCaption: { type: Type.STRING },
            tags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['suggestedFolder', 'productName', 'description', 'suggestedCaption', 'tags'],
        },
      },
    });

    const jsonText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(jsonText);
    return res.json(parsed);
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : 'Failed to analyze media with Gemini.';
    const status = errMsg.includes('GEMINI_API_KEY') ? 503 : 500;
    return res.status(status).json({ error: errMsg });
  }
});

app.post('/api/ai/suggest-campaign', async (req, res) => {
  try {
    const { businessName, businessCategory, products } = req.body as {
      businessName?: string;
      businessCategory?: string;
      products?: Array<{
        id: string;
        name: string;
        price?: string;
        publicationCount: number;
        lastPublishedAt: number | null;
        availabilityStatus: string;
      }>;
    };

    if (!products || products.length === 0) {
      return res.status(400).json({ error: 'Add products to your library before requesting a campaign suggestion.' });
    }

    const ai = getGeminiClient();

    const summaryLines = products.slice(0, 40).map((p) => {
      const daysAgo = p.lastPublishedAt
        ? `${Math.floor((Date.now() - p.lastPublishedAt) / 86400000)}d ago`
        : 'never published';
      return `- id=${p.id} | ${p.name} | price=${p.price || 'N/A'} | pubs=${p.publicationCount} | last=${daysAgo} | stock=${p.availabilityStatus}`;
    });

    const promptText = `You are a WhatsApp Status campaign strategist for "${businessName || 'a retail business'}" (${businessCategory || 'Retail'}).
Review these inventory items and propose ONE focused promotional campaign targeting under-advertised or available products:
${summaryLines.join('\n')}

Return a campaign name, a short WhatsApp Status promotional caption template, a brief 1-2 sentence rationale explaining which under-advertised items should be pushed, and up to 5 recommended product IDs from the list.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: promptText,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            campaignName: { type: Type.STRING },
            promotionalCaption: { type: Type.STRING },
            rationale: { type: Type.STRING },
            recommendedProductIds: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['campaignName', 'promotionalCaption', 'rationale', 'recommendedProductIds'],
        },
      },
    });

    const jsonText = (response.text ?? '{}').trim();
    return res.json(JSON.parse(jsonText));
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : 'Failed to generate campaign suggestion.';
    const status = errMsg.includes('GEMINI_API_KEY') ? 503 : 500;
    return res.status(status).json({ error: errMsg });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    // Serve a clean no-WS /@vite/client shim so CSS/module helpers work with HMR disabled
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StatusPilot server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
