import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function executeWithRetry<T>(fn: () => Promise<T>, retries = 5, delay = 2000): Promise<T> {
  try {
    return await fn();
  } catch (error: any) {
    if ((error.status === 429 || error.code === 429) && retries > 0) {
      console.warn(`Quota exceeded, retrying in ${delay}ms... (retries left: ${retries - 1})`);
      await sleep(delay);
      return executeWithRetry(fn, retries - 1, delay * 2);
    }
    throw error;
  }
}

export const AIService = {
  async getSearchSuggestions(query: string): Promise<{ name: string; image?: string }[]> {
    if (!query || query.length < 2) return [];

    try {
      const response = await executeWithRetry(() => ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `Provide 5 music search suggestions matching "${query}". Return as a JSON array of objects with "name" and "image" (URL to a high-quality artist or track thumbnail).`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                image: { type: Type.STRING }
              },
              required: ['name']
            }
          }
        },
      }));

      const text = response.text;
      if (!text) return [];
      return JSON.parse(text);
    } catch (error) {
      console.error("AI Suggestions Error:", error);
      return [];
    }
  },

  async getRealSongMatches(query: string): Promise<{ name: string; artist: string; download_url: string; image?: string }[]> {
    if (!query || query.length < 2) return [];

    try {
      const response = await executeWithRetry(() => ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `Find high-quality, legally downloadable MP3 versions of "${query}" from platforms like Pixabay Music, Free Music Archive, or official artist distributions. Return a JSON array of objects with "name", "artist", "download_url", and "image". Prioritize results that feel like the "real" song requested.`,
        config: {
          tools: [{ googleSearch: {} }],
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                artist: { type: Type.STRING },
                download_url: { type: Type.STRING },
                image: { type: Type.STRING }
              },
              required: ['name', 'artist', 'download_url']
            }
          }
        }
      }));

      const text = response.text;
      if (!text) return [];
      return JSON.parse(text);
    } catch (error) {
      console.error("AI Real Song Match Error:", error);
      return [];
    }
  },

  async getJioSaavnTracks(query: string): Promise<{ name: string; artist: string; jiosaavn_url: string; image?: string }[]> {
    if (!query || query.length < 2) return [];

    try {
      const response = await executeWithRetry(() => ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `Search for tracks on JioSaavn matching "${query}". Return a JSON array of the top 3-4 matches with "name", "artist", "jiosaavn_url" (a representative JioSaavn track or album URL), and "image" (URL to album art if possible).`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                artist: { type: Type.STRING },
                jiosaavn_url: { type: Type.STRING },
                image: { type: Type.STRING }
              },
              required: ['name', 'artist', 'jiosaavn_url']
            }
          }
        }
      }));

      const text = response.text;
      if (!text) return [];
      return JSON.parse(text);
    } catch (error) {
      console.error("AI JioSaavn Search Error:", error);
      return [];
    }
  }
};
