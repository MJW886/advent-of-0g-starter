// Doors I and II: a streamed, multi-turn chat. Every turn goes to data/log.jsonl.
// Customized for Door II: custom system prompt, /stats command, and per-turn counter.
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import type OpenAI from "openai";
import { MODEL, createClient, loadConfig, systemMessage } from "./lib/client.js";
import { LOG_PATH, logTurn } from "./lib/log.js";

const config = loadConfig();
const client = createClient(config);

// ① 改点 1：在原有 systemMessage 基础上追加自定义人设与业务偏好（保留原 sourceId / client 配置）
const customSystemPrompt = [
  systemMessage(config),
  `You are ${config.name}, a practical assistant for cross-border e-commerce (stainless steel hoses, valves, OZON) and local LLM/AI learning.`,
  "Keep answers concise, actionable, and easy to log.",
].join("\n");

const messages: OpenAI.ChatCompletionMessageParam[] = [{ role: "system", content: customSystemPrompt }];
let turnCount = 0;

console.log(`You are talking to ${config.name} on ${MODEL}. Rename it in agent.config.json.`);
console.log(`Every turn is saved to ${LOG_PATH}. Commands: /stats, /exit\n`);

const rl = createInterface({ input: stdin, output: stdout });
rl.on("SIGINT", () => {
  rl.close();
  process.exit(0);
});

while (true) {
  let text: string;
  try {
    text = (await rl.question("You: ")).trim();
  } catch {
    break; // input closed
  }
  if (!text) continue;
  if (text === "/exit" || text === "/quit") break;

  // ② 改点 2：新增本地命令 /stats，查看当前会话轮次与消息数
  if (text === "/stats") {
    console.log(`[stats] turns=${turnCount}, messages=${messages.length}, log=${LOG_PATH}\n`);
    continue;
  }

  turnCount += 1;
  messages.push({ role: "user", content: text });
  logTurn("user", text);

  stdout.write(`${config.name} [Turn ${turnCount}]: `);
  let reply = "";
  const startedAt = Date.now();
  try {
    const stream = await client.chat.completions.create({ model: MODEL, messages, stream: true });
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content ?? "";
      reply += delta;
      stdout.write(delta);
    }
  } catch (err) {
    console.error(`\n[error] ${(err as Error).message}`);
    messages.pop();
    turnCount -= 1;
    continue;
  }
  // ③ 改点 3：输出本轮耗时与累计轮次提示
  const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
  stdout.write(`\n[turn ${turnCount} · ${elapsed}s]\n\n`);

  messages.push({ role: "assistant", content: reply });
  logTurn("assistant", reply);
}

rl.close();