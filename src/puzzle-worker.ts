import { solveMutagen } from "./puzzles";
self.onmessage = (event) => {
  try {
    const { target, reagents } = event.data;
    self.postMessage({ result: solveMutagen(target, reagents) });
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
