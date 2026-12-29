import { env, pipeline } from "@huggingface/transformers";

env.allowLocalModels = false;
env.backends.onnx.wasm!.numThreads = 1;
self.onmessage = async ({ data }) => {
  try {
    const writer = await pipeline(
      "text-generation",
      "HuggingFaceTB/SmolLM2-135M-Instruct",
      {
        device: "wasm",
        dtype: "q8",
        progress_callback: (ev) => {
          if (ev.status === "progress" && ev.file.endsWith(".onnx"))
            self.postMessage({ progress: Math.round(ev.progress) });
        },
      },
    );
    self.postMessage({ progress: 100 });
    const result = await writer(
      [
        {
          role: "system",
          content:
            "You are a social media writer. Write only the caption, without commentary. Use the supplied facts.",
        },
        { role: "user", content: data.prompt },
      ],
      {
        max_new_tokens: data.tokens,
        do_sample: false,
        repetition_penalty: 1.16,
        no_repeat_ngram_size: 4,
      },
    );
    const entry = result[0];
    if (
      !entry ||
      !("generated_text" in entry) ||
      !Array.isArray(entry.generated_text)
    )
      throw new Error();
    const text = entry.generated_text.at(-1)?.content?.trim();
    if (!text) throw new Error();
    self.postMessage({ text });
  } catch {
    self.postMessage({ error: true });
  }
};
