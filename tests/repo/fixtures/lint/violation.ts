// Deliberate lint violations: no-console and @typescript-eslint/no-floating-promises.
export async function loadValue(): Promise<string> {
  await Promise.resolve();
  return 'value';
}

console.log('debug output');
loadValue();
