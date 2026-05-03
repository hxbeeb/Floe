import OpenAI from "openai";
import { ensurePaid } from "./payment.js";

type LogFn = (message: string) => void;

const openai = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  : null;

function randomCost() {
  return Math.floor(Math.random() * 5) + 1;
}

async function callActualAPI(input: string, log: LogFn) {
  if (!openai) {
    log("No OpenAI key found; using dummy paid API response");
    return `Dummy paid API response for: ${input}`;
  }

  log("Calling OpenAI API");
  const completion = await openai.chat.completions.create({
    model: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
    messages: [
      {
        role: "system",
        content:
          "You are a concise API that completes agent subtasks in one sentence."
      },
      {
        role: "user",
        content: input
      }
    ]
  });

  return completion.choices[0]?.message.content ?? "OpenAI returned no content.";
}

export async function callPaidAPI(input: string, log: LogFn) {
  const cost = randomCost();

  log(`Calling API with estimated cost: ${cost}`);
  ensurePaid(cost, log);

  const response = await callActualAPI(input, log);
  return {
    cost,
    response
  };
}
