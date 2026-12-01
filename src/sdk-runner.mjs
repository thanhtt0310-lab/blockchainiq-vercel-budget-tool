import { generateText } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
/**
 * Deterministic SDK invocation, not a hosted model.
 * Exercises AI SDK's validation and tool execution without sending purchased data to an LLM.
 */
export async function runThroughSdk(evidenceBrief, input = {}) {
  const model = new MockLanguageModelV4({
    provider: 'local-deterministic-demo', modelId: 'single-tool-call-no-hosted-model',
    doGenerate: async () => ({
      content: [{ type: 'tool-call', toolCallId: 'brief-once', toolName: 'evidenceBrief', input: JSON.stringify(input) }],
      finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
      usage: { inputTokens: { total: 0 }, outputTokens: { total: 0 } }, warnings: [],
    }),
  });
  const result = await generateText({
    model, prompt: 'Invoke evidenceBrief once and return the local application result.',
    tools: { evidenceBrief }, maxRetries: 0,
  });
  if (model.doGenerateCalls.length !== 1 || result.toolResults.length !== 1) throw new Error('SDK_SINGLE_TOOL_EXECUTION_NOT_CONFIRMED');
  const card = result.toolResults[0].output;
  if (!card?.evidence) throw new Error('SDK_TOOL_RESULT_MISSING');
  return card;
}
