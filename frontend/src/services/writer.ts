export function writeOnDevice(
  prompt: string,
  tokens: number,
  progress: (n: number) => void,
  signal: AbortSignal,
) {
  return new Promise<string>((resolve, reject) => {
    const worker = new Worker(new URL("../writer.worker.ts", import.meta.url), {
      type: "module",
    });
    const close = () => {
      worker.terminate();
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
    };
    const fail = () => {
      close();
      reject(
        new Error(
          "The browser model could not load or run. Check your connection and available memory, or turn off Free device AI.",
        ),
      );
    };
    const cancel = () => {
      close();
      reject(new Error("Generation cancelled."));
    };
    const timer = setTimeout(fail, 300000);
    signal.addEventListener("abort", cancel);
    worker.onerror = fail;
    worker.onmessage = ({ data }) => {
      if (data.error) return fail();
      if (data.text) {
        close();
        resolve(data.text);
        return;
      }
      progress(data.progress);
    };
    worker.postMessage({ prompt, tokens });
  });
}
