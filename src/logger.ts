import type { StepLog } from "./types.js";

export function createStepLogger() {
  const steps: StepLog[] = [];

  return {
    steps,
    log(message: string) {
      steps.push(message);
      console.log(message);
    }
  };
}
