import { GoogleGenAI, Modality, Type } from "@google/genai";
import { TaskType, DailyTask } from "../types";

// Helper to get today's date string
const getToday = () => new Date().toISOString().split('T')[0];

const getAI = () => {
    // API key is injected from environment
    return new GoogleGenAI({ apiKey: process.env.API_KEY });
};

// --- Content Generation ---

export const generateTaskContent = async (day: number, taskType: TaskType): Promise<DailyTask['content']> => {
  const ai = getAI();
  const model = "gemini-3-flash-preview";

  let prompt = "";
  let responseSchema: any = undefined;

  switch (taskType) {
    case TaskType.READING:
      prompt = `Generate a reading comprehension exercise for a 6th grade student preparing for the ELPAC. 
      Topic: General Science or Social Studies suitable for 12 year olds.
      Include a passage (approx 200 words) and 3 multiple choice questions with 4 options each.
      Return JSON.`;
      responseSchema = {
        type: Type.OBJECT,
        properties: {
          passage: { type: Type.STRING },
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                text: { type: Type.STRING },
                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                correctOption: { type: Type.INTEGER, description: "Index 0-3" },
              },
              required: ["id", "text", "options", "correctOption"]
            }
          }
        },
        required: ["passage", "questions"]
      };
      break;

    case TaskType.WRITING:
      prompt = `Generate a writing prompt for a 6th grade ELPAC practice (Write About an Experience or Academic Writing).
      The prompt should be specific. Return JSON.`;
      responseSchema = {
        type: Type.OBJECT,
        properties: {
          prompt: { type: Type.STRING },
          imageUrl: { type: Type.STRING, description: "A keyword to search for an image, e.g., 'school', 'library', 'soccer'." }
        },
        required: ["prompt", "imageUrl"]
      };
      break;

    case TaskType.SPEAKING:
      prompt = `Generate a speaking prompt for a 6th grade ELPAC practice (Opinion or Narrative).
      Return JSON.`;
      responseSchema = {
        type: Type.OBJECT,
        properties: {
          prompt: { type: Type.STRING },
        },
        required: ["prompt"]
      };
      break;

    case TaskType.LISTENING:
      prompt = `Generate a listening transcript for a conversation between a teacher and a student (approx 150 words).
      Also include 3 multiple choice questions.
      Topic: School assignment or logistics.
      Return JSON.`;
      responseSchema = {
        type: Type.OBJECT,
        properties: {
          passage: { type: Type.STRING, description: "The transcript text." },
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                text: { type: Type.STRING },
                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                correctOption: { type: Type.INTEGER },
              },
              required: ["id", "text", "options", "correctOption"]
            }
          }
        },
        required: ["passage", "questions"]
      };
      break;
  }

  try {
    const result = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: responseSchema,
      }
    });

    const data = JSON.parse(result.text || "{}");
    
    // For Listening, we need to generate Audio from the passage
    if (taskType === TaskType.LISTENING && data.passage) {
        const audioBase64 = await generateSpeech(data.passage);
        return { ...data, audioBase64 };
    }

    return data;
  } catch (error) {
    console.error("Content generation failed:", error);
    throw new Error("Failed to generate content. Please try again.");
  }
};

// --- TTS Service ---

export const generateSpeech = async (text: string): Promise<string> => {
    const ai = getAI();
    try {
        const response = await ai.models.generateContent({
            model: "gemini-2.5-flash-preview-tts",
            contents: [{ parts: [{ text }] }],
            config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: {
                    voiceConfig: {
                        prebuiltVoiceConfig: { voiceName: 'Puck' }, // Friendly voice
                    },
                },
            },
        });
        
        const audioData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (!audioData) throw new Error("No audio data received");
        return audioData;
    } catch (e) {
        console.error("TTS generation failed", e);
        return ""; // Fallback to reading text if TTS fails
    }
};

// --- Grading Service ---

export const gradeSubmission = async (
    taskType: TaskType, 
    questionContext: any, 
    userSubmission: string | Blob
): Promise<{ score: number; feedback: string }> => {
    const ai = getAI();
    
    // Audio grading for Speaking
    if (taskType === TaskType.SPEAKING && userSubmission instanceof Blob) {
        // Convert Blob to Base64
        const base64Audio = await blobToBase64(userSubmission);
        
        const prompt = `You are an ELPAC examiner.
        Task: 6th Grade Speaking.
        Prompt: "${questionContext.prompt}".
        Evaluate the student's audio response. 
        Give a score out of 100 based on clarity, vocabulary, grammar, and relevance.
        Provide encouraging feedback in 2-3 sentences max.
        Return JSON.`;

        const response = await ai.models.generateContent({
            model: "gemini-2.5-flash-native-audio-preview-12-2025",
            contents: {
                parts: [
                    { inlineData: { mimeType: userSubmission.type || "audio/webm", data: base64Audio } },
                    { text: prompt }
                ]
            },
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        score: { type: Type.INTEGER },
                        feedback: { type: Type.STRING }
                    }
                }
            }
        });
        return JSON.parse(response.text || '{"score": 0, "feedback": "Error analyzing audio."}');
    } 
    
    // Text grading for Writing
    if (taskType === TaskType.WRITING && typeof userSubmission === 'string') {
        const prompt = `You are an ELPAC examiner.
        Task: 6th Grade Writing.
        Prompt: "${questionContext.prompt}".
        Student Response: "${userSubmission}".
        Evaluate the writing. 
        Give a score out of 100 based on grammar, vocabulary, sentence structure, and coherence.
        Provide helpful, specific feedback for a 6th grader.
        Return JSON.`;

        const response = await ai.models.generateContent({
            model: "gemini-3-flash-preview",
            contents: prompt,
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        score: { type: Type.INTEGER },
                        feedback: { type: Type.STRING }
                    }
                }
            }
        });
        return JSON.parse(response.text || '{"score": 0, "feedback": "Error analyzing text."}');
    }

    return { score: 0, feedback: "Unable to grade." };
};

// Helper for Blob to Base64
const blobToBase64 = (blob: Blob): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      const base64 = result.split(',')[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
};
