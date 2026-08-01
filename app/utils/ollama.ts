import { createOllama } from "ai-sdk-ollama";

export const ollamaCloud = createOllama({
    apiKey: process.env.OLLAMA_API_KEY,
    baseURL: 'https://ollama.com', // Points directly to the Ollama Cloud service
});