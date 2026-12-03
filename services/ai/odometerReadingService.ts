import { GoogleGenerativeAI, SchemaType } from '@google/generative-ai';
import { compressForUpload } from '../media/imageCompressionService';
import { parseOdometerReading } from './odometerParser';

const geminiApiKey = import.meta.env.VITE_GEMINI_API_KEY || '';
const MODEL = 'gemini-flash-latest';

const RESPONSE_SCHEMA = {
    type: SchemaType.OBJECT,
    properties: {
        odometer: {
            type: SchemaType.NUMBER,
            nullable: true,
            description: 'Quilometragem TOTAL mostrada no hodômetro. null se não for legível com certeza.'
        }
    },
    required: ['odometer']
};

const PROMPT = [
    'Você lê a foto do PAINEL de um veículo e extrai a quilometragem TOTAL do hodômetro.',
    'Regras:',
    '- Use o hodômetro total (ODO). NUNCA use o parcial (TRIP A/B), autonomia, velocidade, rotação, hora ou temperatura.',
    '- Retorne apenas o número inteiro em Km, sem separador de milhar; ignore a casa decimal.',
    '- Se algum dígito estiver ilegível, encoberto ou houver dúvida entre total e parcial, retorne null.',
    '- NUNCA invente ou estime valores. Se a imagem não mostrar um hodômetro, retorne null.'
].join('\n');

const toBase64 = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || '').replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(new Error('Falha ao ler a foto do odômetro.'));
    reader.readAsDataURL(blob);
});

export const odometerReadingService = {
    /** Km lido na foto, ou `null` quando não há leitura confiável (ou a IA não está configurada). */
    async readOdometer(file: File | Blob): Promise<number | null> {
        if (!geminiApiKey) return null;
        const image = await compressForUpload(file, { maxDimension: 1600, quality: 0.8, format: 'jpeg' });
        const model = new GoogleGenerativeAI(geminiApiKey).getGenerativeModel({ model: MODEL });
        const response = await model.generateContent({
            contents: [{
                role: 'user',
                parts: [
                    { text: PROMPT },
                    { inlineData: { mimeType: image.type || 'image/jpeg', data: await toBase64(image) } }
                ]
            }],
            generationConfig: {
                responseMimeType: 'application/json',
                responseSchema: RESPONSE_SCHEMA as any,
                temperature: 0
            }
        });
        return parseOdometerReading(response.response.text());
    }
};
